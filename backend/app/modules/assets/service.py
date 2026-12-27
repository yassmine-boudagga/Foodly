from __future__ import annotations

import asyncio
import io
import uuid
from collections.abc import Awaitable, Callable
from typing import TYPE_CHECKING

from PIL import Image, UnidentifiedImageError
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.errors import (
    AssetInUse,
    AssetNotFound,
    AssetTooLarge,
    Forbidden,
    InvalidImage,
    UnsupportedImageType,
)
from app.db.base import new_id
from app.modules.activity.service import record_activity
from app.modules.assets.models import Asset, AssetKind
from app.modules.assets.repository import AssetRepository
from app.modules.auth.models import User
from app.storage.port import StorageNotFound, StoragePort

if TYPE_CHECKING:
    from app.modules.restaurants.dependencies import RestaurantContext

# Pillow format -> (stored content type, file extension).
_FORMATS = {
    "JPEG": ("image/jpeg", "jpg"),
    "PNG": ("image/png", "png"),
    "WEBP": ("image/webp", "webp"),
}
_DECLARED_ALIASES = {
    "image/jpg": "image/jpeg",
    "image/pjpeg": "image/jpeg",
    "image/x-png": "image/png",
}
_ALLOWED_DECLARED = {content_type for content_type, _ in _FORMATS.values()}


def _declared_type(value: str | None) -> str | None:
    if not value:
        return None
    raw = value.split(";", 1)[0].strip().lower()
    normalized = _DECLARED_ALIASES.get(raw, raw)
    if normalized in {"", "application/octet-stream", "binary/octet-stream"}:
        return None
    return normalized


def _inspect(data: bytes, declared_type: str | None) -> tuple[str, str, int, int]:
    declared = _declared_type(declared_type)
    if declared is not None and declared not in _ALLOWED_DECLARED:
        raise UnsupportedImageType()
    try:
        with Image.open(io.BytesIO(data)) as image:
            image.load()
            image_format = image.format
            width, height = image.size
    except (UnidentifiedImageError, Image.DecompressionBombError, OSError) as exc:
        raise InvalidImage() from exc
    if image_format not in _FORMATS:
        raise UnsupportedImageType()
    content_type, extension = _FORMATS[image_format]
    if declared is not None and declared != content_type:
        raise UnsupportedImageType()
    if width < 1 or height < 1:
        raise InvalidImage()
    return content_type, extension, width, height


class AssetService:
    def __init__(self, session: AsyncSession, storage: StoragePort) -> None:
        self.session = session
        self.storage = storage
        self.assets = AssetRepository(session)

    def url_for(self, asset: Asset) -> str:
        signed = self.storage.signed_url(asset.storage_key)
        if signed:
            return signed
        return f"/v1/restaurants/{asset.restaurant_id}/assets/{asset.id}/content"

    async def list_for_restaurant(self, ctx: RestaurantContext) -> list[Asset]:
        return await self.assets.list_for_restaurant(ctx.restaurant.id)

    async def get(self, ctx: RestaurantContext, asset_id: uuid.UUID) -> Asset:
        asset = await self.assets.get(ctx.restaurant.id, asset_id)
        if asset is None:
            raise AssetNotFound()
        return asset

    async def read_bytes(self, ctx: RestaurantContext, asset_id: uuid.UUID) -> tuple[Asset, bytes]:
        asset = await self.get(ctx, asset_id)
        try:
            data = await self.storage.get(asset.storage_key)
        except StorageNotFound:
            raise AssetNotFound() from None
        return asset, data

    async def upload(
        self,
        ctx: RestaurantContext,
        user: User,
        *,
        read: Callable[[int], Awaitable[bytes]],
        declared_type: str | None,
        kind: str = AssetKind.ORIGINAL.value,
    ) -> Asset:
        self._ensure_mutable(ctx)
        if kind not in {AssetKind.ORIGINAL.value, AssetKind.REFERENCE.value}:
            raise UnsupportedImageType()
        limit = get_settings().max_upload_bytes
        data = await read(limit + 1)
        if len(data) > limit:
            raise AssetTooLarge()
        content_type, extension, width, height = await asyncio.to_thread(
            _inspect, data, declared_type
        )

        asset_id = new_id()
        key = f"restaurants/{ctx.restaurant.id}/assets/{asset_id}.{extension}"
        await self.storage.put(key, data, content_type=content_type)
        asset = Asset(
            id=asset_id,
            restaurant_id=ctx.restaurant.id,
            uploaded_by=user.id,
            kind=kind,
            storage_key=key,
            content_type=content_type,
            size_bytes=len(data),
            width=width,
            height=height,
        )
        try:
            await self.assets.add(asset)
            record_activity(
                self.session,
                actor_user_id=user.id,
                restaurant_id=ctx.restaurant.id,
                action="asset.upload",
                target_type="asset",
                target_id=asset.id,
                details={"kind": kind},
            )
            await self.session.commit()
        except Exception:
            await self.session.rollback()
            await self.storage.delete(key)
            raise
        return asset

    async def delete(self, ctx: RestaurantContext, user: User, asset_id: uuid.UUID) -> None:
        self._ensure_mutable(ctx)
        asset = await self.get(ctx, asset_id)
        key = asset.storage_key
        await self.assets.detach_logo(asset.id)
        await self.assets.delete(asset)
        record_activity(
            self.session,
            actor_user_id=user.id,
            restaurant_id=ctx.restaurant.id,
            action="asset.delete",
            target_type="asset",
            target_id=asset.id,
        )
        try:
            await self.session.commit()
        except IntegrityError:
            await self.session.rollback()
            raise AssetInUse() from None
        await self.storage.delete(key)

    def _ensure_mutable(self, ctx: RestaurantContext) -> None:
        if ctx.restaurant.status == "suspended":
            raise Forbidden("Suspended restaurants cannot be modified.")
