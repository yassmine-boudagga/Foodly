from __future__ import annotations

import asyncio
import io
import logging
import secrets
import uuid
from dataclasses import dataclass

from PIL import Image, UnidentifiedImageError
from sqlalchemy import inspect as sa_inspect
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.formats import FORMATS, default_format
from app.ai.images.decorators import AuditingGenerator, CreditChargingGenerator
from app.ai.images.openrouter import closest_aspect_ratio
from app.ai.images.port import ImageGenerator, ImageInput
from app.ai.presets.catalog import get_preset, preset_content_type, read_preset_bytes
from app.ai.prompts.sanitize import sanitize_user_text
from app.ai.strategies import PromptContext, build_prompt
from app.core.errors import (
    AppError,
    AssetNotFound,
    Forbidden,
    GenerationInProgress,
    GenerationNotFound,
    ImageProviderError,
    InsufficientCredits,
    InvalidReference,
    InvalidSourceAsset,
)
from app.db.base import new_id
from app.modules.activity.service import record_activity
from app.modules.assets.models import Asset, AssetKind
from app.modules.assets.repository import AssetRepository
from app.modules.auth.models import User
from app.modules.credits.service import CreditService
from app.modules.generations.models import Generation, GenerationStatus
from app.modules.generations.repository import GenerationRepository
from app.modules.generations.schemas import GenerationCreate, GenerationOut
from app.modules.notifications.service import NotificationService, publish_notification
from app.modules.pricing.service import PricingService
from app.modules.restaurants.dependencies import RestaurantContext
from app.modules.restaurants.models import MembershipRole
from app.storage.port import StorageNotFound, StoragePort

logger = logging.getLogger("foodly.generation")

_FORMATS = {
    "JPEG": ("image/jpeg", "jpg"),
    "PNG": ("image/png", "png"),
    "WEBP": ("image/webp", "webp"),
}
_CUSTOM_ROLES = ("background", "vessel", "table", "place")


@dataclass
class ResolvedReference:
    kind: str
    id: str
    label: str
    data: bytes
    content_type: str


def _normalize(data: bytes) -> tuple[bytes, str, str, int, int]:
    try:
        with Image.open(io.BytesIO(data)) as image:
            image.load()
            image_format = image.format
            width, height = image.size
            if image_format not in _FORMATS:
                converted = image.convert("RGB")
                buffer = io.BytesIO()
                converted.save(buffer, format="PNG")
                raw = buffer.getvalue()
                return raw, "image/png", "png", converted.width, converted.height
    except (UnidentifiedImageError, Image.DecompressionBombError, OSError) as exc:
        raise ImageProviderError("The image provider returned an unreadable image.") from exc
    if width < 1 or height < 1:
        raise ImageProviderError("The image provider returned an unreadable image.")
    content_type, extension = _FORMATS[image_format]
    return data, content_type, extension, width, height


class GenerationService:
    def __init__(
        self, session: AsyncSession, storage: StoragePort, images: ImageGenerator
    ) -> None:
        self.session = session
        self.storage = storage
        self.images = images
        self.generations = GenerationRepository(session)
        self.assets = AssetRepository(session)
        self.credits = CreditService(session)
        self.pricing = PricingService(session)
        self.notifications = NotificationService(session)

    def url_for(self, asset: Asset) -> str:
        signed = self.storage.signed_url(asset.storage_key)
        if signed:
            return signed
        return f"/v1/restaurants/{asset.restaurant_id}/assets/{asset.id}/content"

    async def list_for_restaurant(self, ctx: RestaurantContext) -> list[GenerationOut]:
        rows = await self.generations.list_for_restaurant(ctx.restaurant.id)
        return [await self.present(row) for row in rows]

    async def get(self, ctx: RestaurantContext, generation_id: uuid.UUID) -> GenerationOut:
        row = await self.generations.get(ctx.restaurant.id, generation_id)
        if row is None:
            raise GenerationNotFound()
        return await self.present(row)

    async def set_public(
        self,
        ctx: RestaurantContext,
        user: User,
        generation_id: uuid.UUID,
        is_public: bool,
    ) -> GenerationOut:
        self._ensure_mutable(ctx)
        generation = await self.generations.get(ctx.restaurant.id, generation_id)
        if (
            generation is None
            or generation.status != GenerationStatus.SUCCEEDED.value
            or generation.result_asset_id is None
        ):
            raise GenerationNotFound()
        generation.share_token = (
            generation.share_token or secrets.token_urlsafe(32)
        ) if is_public else None
        record_activity(
            self.session,
            actor_user_id=user.id,
            restaurant_id=ctx.restaurant.id,
            action="generation.share" if is_public else "generation.unshare",
            target_type="generation",
            target_id=generation.id,
        )
        await self.session.commit()
        return await self.present(generation)

    async def delete(
        self, ctx: RestaurantContext, user: User, generation_id: uuid.UUID
    ) -> None:
        """Remove a visual, its share link and its image. Owner or creator only.

        The source photo stays (other visuals may use it) and so does the credit ledger.
        """
        self._ensure_mutable(ctx)
        generation = await self.generations.get(ctx.restaurant.id, generation_id)
        if generation is None:
            raise GenerationNotFound()
        if ctx.role != MembershipRole.OWNER.value and generation.user_id != user.id:
            raise Forbidden()
        if generation.status == GenerationStatus.PENDING.value:
            raise GenerationInProgress()

        asset = None
        # A result now used as the restaurant's logo keeps its image.
        if generation.result_asset_id not in (None, ctx.restaurant.logo_asset_id):
            asset = await self.assets.get(ctx.restaurant.id, generation.result_asset_id)
        await self.generations.delete(generation)
        if asset is not None:
            await self.assets.delete(asset)
        record_activity(
            self.session,
            actor_user_id=user.id,
            restaurant_id=ctx.restaurant.id,
            action="generation.delete",
            target_type="generation",
            target_id=generation_id,
        )
        await self.session.commit()
        if asset is not None:
            try:
                await self.storage.delete(asset.storage_key)
            except Exception:
                # The visual is already gone for users; only an orphan file remains.
                logger.exception("generation_file_not_deleted key=%s", asset.storage_key)

    async def read_public_image(self, share_token: str) -> tuple[str, bytes]:
        generation = await self.generations.get_by_share_token(share_token)
        if (
            generation is None
            or generation.status != GenerationStatus.SUCCEEDED.value
            or generation.result_asset_id is None
        ):
            raise GenerationNotFound()
        asset = await self.assets.get(generation.restaurant_id, generation.result_asset_id)
        if asset is None:
            raise GenerationNotFound()
        try:
            data = await self.storage.get(asset.storage_key)
        except StorageNotFound:
            raise GenerationNotFound() from None
        return asset.content_type, data

    async def present(self, generation: Generation) -> GenerationOut:
        url = None
        if generation.result_asset_id is not None:
            asset = await self.assets.get(generation.restaurant_id, generation.result_asset_id)
            if asset is not None:
                url = self.url_for(asset)
        return GenerationOut.from_row(generation, url)

    async def create(
        self, ctx: RestaurantContext, user: User, body: GenerationCreate
    ) -> GenerationOut:
        self._ensure_mutable(ctx)
        source = await self._source(ctx, body.asset_id)
        resolved = await self._references(ctx, body)
        design = body.mode != "enhancer"
        # Text is written only when the owner asks for it. Enhancer without an overlay
        # stays a pure retouch; the design modes without one keep the older behaviour.
        with_text = design or body.overlay is not None
        if not with_text:
            name = address = phone = None
            include_logo = False
        elif body.overlay is None:
            # Older clients: the restaurant's own details and its logo.
            name, address, phone = ctx.restaurant.name, ctx.restaurant.address, ctx.restaurant.phone
            include_logo = True
        else:
            name = body.overlay.restaurant_name
            address = body.overlay.address
            phone = body.overlay.phone
            include_logo = body.overlay.include_logo
        logo = await self._logo(ctx) if include_logo else None
        user_prompt = sanitize_user_text(body.user_prompt)
        description = sanitize_user_text(body.premium_description) if body.mode == "premium" else None
        image_format = body.image_format or default_format(body.mode)
        context = PromptContext(
            restaurant_name=name,
            address=address,
            phone=phone,
            promo_message=body.promo_message if with_text else None,
            cta=body.cta if with_text else None,
            user_prompt=user_prompt,
            premium_description=description,
            has_logo=logo is not None,
            image_format=image_format,
            references={role: item.label for role, item in resolved.items()},
        )
        plan = build_prompt(body.mode, context)
        source_bytes = await self._load_source_bytes(source)
        images = self._images(plan.roles, source, source_bytes, logo, resolved)
        generation = Generation(
            restaurant_id=ctx.restaurant.id,
            user_id=user.id,
            source_asset_id=source.id,
            mode=body.mode,
            image_format=image_format,
            prompt=plan.text,
            user_prompt=user_prompt,
            premium_description=description,
            references={
                role: {"type": item.kind, "id": item.id, "label": item.label}
                for role, item in resolved.items()
            },
            status=GenerationStatus.PENDING.value,
            model="",
            cost_credits=0,
        )

        async def price() -> int:
            return await self.pricing.cost_for(body.mode)

        async def charge(cost: int) -> None:
            generation.cost_credits = cost
            self.session.add(generation)
            await self.session.flush()
            if cost > 0:
                await self.credits.charge(
                    restaurant_id=ctx.restaurant.id,
                    amount=cost,
                    actor_user_id=user.id,
                    generation_id=generation.id,
                )
            await self.session.commit()

        async def on_failure(exc: Exception) -> None:
            await self._fail(generation, exc, refund=generation.cost_credits > 0)

        wrapper = CreditChargingGenerator(
            AuditingGenerator(self.images),
            price=price,
            charge=charge,
            on_failure=on_failure,
        )
        try:
            # "original" follows the photo's own shape; the others are fixed social formats.
            aspect_ratio = FORMATS[image_format].aspect_ratio or closest_aspect_ratio(
                source.width, source.height
            )
            result = await wrapper.generate(
                prompt=plan.text, images=images, aspect_ratio=aspect_ratio
            )
            asset = await self._store(ctx, user, result.data, result.content_type)
        except InsufficientCredits:
            await self.session.rollback()
            raise
        except AppError as exc:
            if generation.status != GenerationStatus.FAILED.value:
                await self._fail(generation, exc, refund=generation.cost_credits > 0)
            raise
        except Exception as exc:
            logger.exception("generation_failed")
            await self._fail_after_unexpected_error(generation)
            raise ImageProviderError("Image generation failed. Please try again.") from exc

        generation.status = GenerationStatus.SUCCEEDED.value
        generation.result_asset_id = asset.id
        generation.model = result.model
        generation.error = None
        record_activity(
            self.session,
            actor_user_id=user.id,
            restaurant_id=ctx.restaurant.id,
            action="generation.succeeded",
            target_type="generation",
            target_id=generation.id,
            details={"mode": generation.mode, "cost_credits": generation.cost_credits},
        )
        event = await self.notifications.stage(
            recipient_id=user.id,
            type="generation.succeeded",
            restaurant_id=ctx.restaurant.id,
            data={
                "restaurant_name": ctx.restaurant.name,
                "generation_id": str(generation.id),
                "path": f"/app/publications?generation={generation.id}",
            },
        )
        await self.session.commit()
        publish_notification(event)
        return await self.present(generation)

    async def _fail_after_unexpected_error(self, generation: Generation) -> None:
        """Record the failure and refund, even when the session itself is broken.

        A database error (for example a missing migration) leaves the session in a
        failed transaction, so it is rolled back first. A generation that was never
        saved was never charged, so there is nothing to record or refund.
        """
        try:
            await self.session.rollback()
            if not sa_inspect(generation).persistent:
                return
            await self.session.refresh(generation)
            if generation.status != GenerationStatus.FAILED.value:
                await self._fail(
                    generation, ImageProviderError(), refund=generation.cost_credits > 0
                )
        except SQLAlchemyError:
            logger.exception("generation_failure_not_recorded id=%s", generation.id)
            await self.session.rollback()

    async def _fail(self, generation: Generation, exc: Exception, *, refund: bool) -> None:
        message = exc.message if isinstance(exc, AppError) else "Image generation failed."
        generation.status = GenerationStatus.FAILED.value
        generation.error = message[:2000]
        if refund and generation.cost_credits > 0:
            await self.credits.refund(
                restaurant_id=generation.restaurant_id,
                amount=generation.cost_credits,
                actor_user_id=generation.user_id,
                generation_id=generation.id,
            )
        record_activity(
            self.session,
            actor_user_id=generation.user_id,
            restaurant_id=generation.restaurant_id,
            action="generation.failed",
            target_type="generation",
            target_id=generation.id,
            details={"mode": generation.mode, "error": generation.error},
        )
        await self.session.commit()

    async def _source(self, ctx: RestaurantContext, asset_id: uuid.UUID) -> Asset:
        asset = await self.assets.get(ctx.restaurant.id, asset_id)
        if asset is None:
            raise AssetNotFound()
        if asset.kind != AssetKind.ORIGINAL.value:
            raise InvalidSourceAsset()
        return asset

    async def _logo(self, ctx: RestaurantContext) -> tuple[bytes, str] | None:
        logo_id = ctx.restaurant.logo_asset_id
        if logo_id is None:
            return None
        asset = await self.assets.get(ctx.restaurant.id, logo_id)
        if asset is None:
            return None
        try:
            data = await self.storage.get(asset.storage_key)
        except StorageNotFound:
            return None
        return data, asset.content_type

    async def _references(
        self, ctx: RestaurantContext, body: GenerationCreate
    ) -> dict[str, ResolvedReference]:
        if body.mode == "enhancer" or body.references is None:
            return {}
        roles = _CUSTOM_ROLES if body.mode == "custom" else ("premium_place",)
        resolved: dict[str, ResolvedReference] = {}
        for role in roles:
            value = getattr(body.references, role)
            if value:
                resolved[role] = await self._one_reference(ctx, role, value)
        return resolved

    async def _one_reference(
        self, ctx: RestaurantContext, role: str, value: str
    ) -> ResolvedReference:
        preset = get_preset(value)
        if preset is not None:
            if preset.category != role:
                raise InvalidReference(f"{value} is not a {role} preset.")
            return ResolvedReference(
                "preset",
                preset.id,
                preset.label,
                read_preset_bytes(preset),
                preset_content_type(preset),
            )
        try:
            asset_id = uuid.UUID(value)
        except ValueError:
            raise InvalidReference(f"Unknown reference {value}.") from None
        asset = await self.assets.get(ctx.restaurant.id, asset_id)
        if asset is None:
            raise InvalidReference("That reference does not belong to this restaurant.")
        if asset.kind != AssetKind.REFERENCE.value:
            raise InvalidReference("Upload the reference image before using it.")
        try:
            data = await self.storage.get(asset.storage_key)
        except StorageNotFound:
            raise InvalidReference("That reference image is missing.") from None
        return ResolvedReference("asset", str(asset.id), "Imported reference", data, asset.content_type)

    def _images(
        self,
        roles: tuple[str, ...],
        source: Asset,
        source_bytes: bytes,
        logo: tuple[bytes, str] | None,
        resolved: dict[str, ResolvedReference],
    ) -> list[ImageInput]:
        images: list[ImageInput] = []
        for role in roles:
            if role == "source":
                images.append(ImageInput(source_bytes, source.content_type, role))
            elif role == "logo" and logo is not None:
                images.append(ImageInput(logo[0], logo[1], role))
            elif role in resolved:
                item = resolved[role]
                images.append(ImageInput(item.data, item.content_type, role))
        return images

    async def _load_source_bytes(self, source: Asset) -> bytes:
        try:
            return await self.storage.get(source.storage_key)
        except StorageNotFound:
            raise AssetNotFound() from None

    async def _store(
        self, ctx: RestaurantContext, user: User, data: bytes, declared_type: str
    ) -> Asset:
        stored, content_type, extension, width, height = await asyncio.to_thread(_normalize, data)
        asset_id = new_id()
        key = f"restaurants/{ctx.restaurant.id}/assets/{asset_id}.{extension}"
        await self.storage.put(key, stored, content_type=content_type or declared_type)
        asset = Asset(
            id=asset_id,
            restaurant_id=ctx.restaurant.id,
            uploaded_by=user.id,
            kind=AssetKind.GENERATED.value,
            storage_key=key,
            content_type=content_type,
            size_bytes=len(stored),
            width=width,
            height=height,
        )
        try:
            await self.assets.add(asset)
        except Exception:
            await self.storage.delete(key)
            raise
        return asset

    def _ensure_mutable(self, ctx: RestaurantContext) -> None:
        if ctx.restaurant.status == "suspended":
            raise Forbidden("Suspended restaurants cannot be modified.")
