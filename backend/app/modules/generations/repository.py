import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.generations.models import Generation


class GenerationRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def list_for_restaurant(
        self, restaurant_id: uuid.UUID, limit: int = 100
    ) -> list[Generation]:
        statement = (
            select(Generation)
            .where(Generation.restaurant_id == restaurant_id)
            .order_by(Generation.created_at.desc(), Generation.id.desc())
            .limit(limit)
        )
        return list((await self.session.scalars(statement)).all())

    async def get(self, restaurant_id: uuid.UUID, generation_id: uuid.UUID) -> Generation | None:
        statement = select(Generation).where(
            Generation.id == generation_id,
            Generation.restaurant_id == restaurant_id,
        )
        return await self.session.scalar(statement)

    async def get_by_share_token(self, share_token: str) -> Generation | None:
        statement = select(Generation).where(Generation.share_token == share_token)
        return await self.session.scalar(statement)

    async def delete(self, generation: Generation) -> None:
        await self.session.delete(generation)
        await self.session.flush()

    async def list_recent(self, restaurant_id: uuid.UUID, limit: int = 20) -> list[Generation]:
        return await self.list_for_restaurant(restaurant_id, limit=limit)
