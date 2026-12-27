import uuid
from datetime import datetime, timedelta, timezone

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.activity.models import ActivityLog
from app.modules.auth.models import User
from app.modules.credits.models import CreditTransaction
from app.modules.generations.models import Generation
from app.modules.restaurants.models import Membership, Restaurant


def _as_utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


class AdminRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    def _stored(self, value: datetime) -> datetime:
        bind = self.session.bind
        if bind is not None and bind.dialect.name == "sqlite":
            return value.astimezone(timezone.utc).replace(tzinfo=None)
        return value

    async def count_users(self) -> int:
        return int((await self.session.scalar(select(func.count()).select_from(User))) or 0)

    async def count_restaurants(self) -> int:
        statement = (
            select(func.count())
            .select_from(Restaurant)
            .where(Restaurant.deleted_at.is_(None))
        )
        return int((await self.session.scalar(statement)) or 0)

    async def count_generations(self, *, since: datetime | None = None, status: str | None = None) -> int:
        statement = select(func.count()).select_from(Generation)
        if since is not None:
            statement = statement.where(Generation.created_at >= self._stored(since))
        if status is not None:
            statement = statement.where(Generation.status == status)
        return int((await self.session.scalar(statement)) or 0)

    async def generation_days(self, since: datetime) -> list[datetime]:
        statement = select(Generation.created_at).where(Generation.created_at >= self._stored(since))
        return list((await self.session.scalars(statement)).all())

    async def credit_totals(self) -> dict[str, int]:
        statement = (
            select(CreditTransaction.reason, func.coalesce(func.sum(CreditTransaction.amount), 0))
            .group_by(CreditTransaction.reason)
        )
        totals = {reason: int(amount) for reason, amount in (await self.session.execute(statement)).all()}
        granted = totals.get("grant", 0)
        adjustment = totals.get("adjustment", 0)
        if adjustment > 0:
            granted += adjustment
        return {
            "granted": granted,
            "spent": -totals.get("generation", 0),
            "refunded": totals.get("refund", 0),
        }

    async def list_users(self, q: str | None, limit: int, offset: int) -> tuple[list[User], int]:
        statement = select(User)
        count_statement = select(func.count()).select_from(User)
        if q:
            pattern = f"%{q.strip()}%"
            clause = or_(User.email.ilike(pattern), User.full_name.ilike(pattern))
            statement = statement.where(clause)
            count_statement = count_statement.where(clause)
        total = int((await self.session.scalar(count_statement)) or 0)
        statement = statement.order_by(User.created_at.desc()).limit(limit).offset(offset)
        return list((await self.session.scalars(statement)).all()), total

    async def get_user(self, user_id: uuid.UUID) -> User | None:
        return await self.session.get(User, user_id)

    async def restaurants_for_user(self, user_id: uuid.UUID) -> list[tuple[Restaurant, str]]:
        statement = (
            select(Restaurant, Membership.role)
            .join(Membership, Membership.restaurant_id == Restaurant.id)
            .where(Membership.user_id == user_id)
            .order_by(Restaurant.created_at)
        )
        return list((await self.session.execute(statement)).all())

    async def list_restaurants(
        self, q: str | None, limit: int, offset: int
    ) -> tuple[list[Restaurant], int]:
        statement = select(Restaurant)
        count_statement = select(func.count()).select_from(Restaurant)
        if q:
            pattern = f"%{q.strip()}%"
            statement = statement.where(Restaurant.name.ilike(pattern))
            count_statement = count_statement.where(Restaurant.name.ilike(pattern))
        total = int((await self.session.scalar(count_statement)) or 0)
        statement = statement.order_by(Restaurant.created_at.desc()).limit(limit).offset(offset)
        return list((await self.session.scalars(statement)).all()), total

    async def balances(self, restaurant_ids: list[uuid.UUID]) -> dict[uuid.UUID, int]:
        if not restaurant_ids:
            return {}
        statement = (
            select(
                CreditTransaction.restaurant_id,
                func.coalesce(func.sum(CreditTransaction.amount), 0),
            )
            .where(CreditTransaction.restaurant_id.in_(restaurant_ids))
            .group_by(CreditTransaction.restaurant_id)
        )
        rows = (await self.session.execute(statement)).all()
        return {restaurant_id: int(total) for restaurant_id, total in rows}

    async def members(self, restaurant_id: uuid.UUID) -> list[tuple[User, str]]:
        statement = (
            select(User, Membership.role)
            .join(Membership, Membership.user_id == User.id)
            .where(Membership.restaurant_id == restaurant_id)
            .order_by(Membership.created_at)
        )
        return list((await self.session.execute(statement)).all())

    async def list_activity(
        self,
        *,
        action: str | None,
        restaurant_id: uuid.UUID | None,
        actor_user_id: uuid.UUID | None,
        limit: int,
        offset: int,
    ) -> tuple[list[ActivityLog], int]:
        statement = select(ActivityLog)
        count_statement = select(func.count()).select_from(ActivityLog)
        if action:
            statement = statement.where(ActivityLog.action == action)
            count_statement = count_statement.where(ActivityLog.action == action)
        if restaurant_id is not None:
            statement = statement.where(ActivityLog.restaurant_id == restaurant_id)
            count_statement = count_statement.where(ActivityLog.restaurant_id == restaurant_id)
        if actor_user_id is not None:
            statement = statement.where(ActivityLog.actor_user_id == actor_user_id)
            count_statement = count_statement.where(ActivityLog.actor_user_id == actor_user_id)
        total = int((await self.session.scalar(count_statement)) or 0)
        statement = (
            statement.order_by(ActivityLog.created_at.desc(), ActivityLog.id.desc())
            .limit(limit)
            .offset(offset)
        )
        return list((await self.session.scalars(statement)).all()), total


def generation_series(moments: list[datetime], days: int = 30) -> list[dict[str, int | str]]:
    today = datetime.now(timezone.utc).date()
    start = today - timedelta(days=days - 1)
    counts = {(start + timedelta(days=offset)).isoformat(): 0 for offset in range(days)}
    for moment in moments:
        key = _as_utc(moment).date().isoformat()
        if key in counts:
            counts[key] += 1
    return [{"date": day, "count": counts[day]} for day in sorted(counts)]
