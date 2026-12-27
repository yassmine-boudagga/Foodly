import uuid

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.credits.models import CreditTransaction
from app.modules.restaurants.models import Restaurant


class CreditRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def lock_restaurant(self, restaurant_id: uuid.UUID) -> None:
        connection = await self.session.connection()
        statement = select(Restaurant.id).where(Restaurant.id == restaurant_id)
        if connection.dialect.name == "postgresql":
            statement = statement.with_for_update()
        await self.session.execute(statement)

    async def balance(self, restaurant_id: uuid.UUID) -> int:
        statement = select(func.coalesce(func.sum(CreditTransaction.amount), 0)).where(
            CreditTransaction.restaurant_id == restaurant_id
        )
        return int((await self.session.scalar(statement)) or 0)

    async def list_recent(self, restaurant_id: uuid.UUID, limit: int = 20) -> list[CreditTransaction]:
        statement = (
            select(CreditTransaction)
            .where(CreditTransaction.restaurant_id == restaurant_id)
            .order_by(CreditTransaction.created_at.desc(), CreditTransaction.id.desc())
            .limit(limit)
        )
        return list((await self.session.scalars(statement)).all())

    def add(self, row: CreditTransaction) -> None:
        self.session.add(row)
