from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.pricing.models import ModePricing


class PricingRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def list_all(self) -> list[ModePricing]:
        statement = select(ModePricing).order_by(ModePricing.mode)
        return list((await self.session.scalars(statement)).all())

    async def get(self, mode: str) -> ModePricing | None:
        return await self.session.get(ModePricing, mode)
