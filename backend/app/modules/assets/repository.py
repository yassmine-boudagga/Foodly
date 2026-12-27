import uuid

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.assets.models import Asset
from app.modules.restaurants.models import Restaurant


class AssetRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def list_for_restaurant(self, restaurant_id: uuid.UUID) -> list[Asset]:
        statement = (
            select(Asset)
            .where(Asset.restaurant_id == restaurant_id)
            .order_by(Asset.created_at.desc(), Asset.id.desc())
        )
        return list((await self.session.scalars(statement)).all())

    async def get(self, restaurant_id: uuid.UUID, asset_id: uuid.UUID) -> Asset | None:
        statement = select(Asset).where(
            Asset.id == asset_id,
            Asset.restaurant_id == restaurant_id,
        )
        return await self.session.scalar(statement)

    async def add(self, asset: Asset) -> Asset:
        self.session.add(asset)
        await self.session.flush()
        return asset

    async def delete(self, asset: Asset) -> None:
        await self.session.delete(asset)

    async def detach_logo(self, asset_id: uuid.UUID) -> None:
        await self.session.execute(
            update(Restaurant)
            .where(Restaurant.logo_asset_id == asset_id)
            .values(logo_asset_id=None)
        )
