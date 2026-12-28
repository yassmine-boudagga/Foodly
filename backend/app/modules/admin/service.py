import uuid
from datetime import datetime, timedelta, timezone

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import Forbidden, RestaurantNotFound, UserNotFound
from app.modules.activity.service import record_activity
from app.modules.admin.repository import AdminRepository, generation_series
from app.modules.admin.schemas import (
    ActivityOut,
    ActivityPage,
    AdminRestaurantDetail,
    AdminRestaurantOut,
    AdminStats,
    AdminUserDetail,
    AdminUserOut,
    CreditTransactionOut,
    DayCount,
    GenerationSummary,
    MemberOut,
    RestaurantMembershipOut,
    RestaurantPage,
    UserPage,
)
from app.modules.auth.models import User
from app.modules.credits.repository import CreditRepository
from app.modules.generations.repository import GenerationRepository
from app.modules.restaurants.models import Restaurant


def _user_out(user: User) -> AdminUserOut:
    return AdminUserOut(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        status=user.status,
        is_platform_admin=user.is_platform_admin,
        created_at=user.created_at,
        last_login_at=user.last_login_at,
    )


class AdminService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        self.admin = AdminRepository(session)

    async def stats(self) -> AdminStats:
        now = datetime.now(timezone.utc)
        start_today = now.replace(hour=0, minute=0, second=0, microsecond=0)
        start_7 = start_today - timedelta(days=6)
        start_30 = start_today - timedelta(days=29)
        total = await self.admin.count_generations()
        succeeded = await self.admin.count_generations(status="succeeded")
        totals = await self.admin.credit_totals()
        series = generation_series(await self.admin.generation_days(start_30))
        return AdminStats(
            users=await self.admin.count_users(),
            restaurants=await self.admin.count_restaurants(),
            generations_total=total,
            generations_today=await self.admin.count_generations(since=start_today),
            generations_last_7_days=await self.admin.count_generations(since=start_7),
            success_rate=(succeeded / total) if total else 0.0,
            credits_granted=totals["granted"],
            credits_spent=totals["spent"],
            credits_refunded=totals["refunded"],
            generations_per_day=[DayCount.model_validate(item) for item in series],
        )

    async def list_users(self, q: str | None, limit: int, offset: int) -> UserPage:
        users, total = await self.admin.list_users(q, limit, offset)
        return UserPage(
            items=[_user_out(user) for user in users],
            total=total,
            limit=limit,
            offset=offset,
        )

    async def get_user(self, user_id: uuid.UUID) -> AdminUserDetail | None:
        user = await self.admin.get_user(user_id)
        if user is None:
            return None
        restaurants = [
            RestaurantMembershipOut(id=restaurant.id, name=restaurant.name, role=role, status=restaurant.status)
            for restaurant, role in await self.admin.restaurants_for_user(user_id)
        ]
        activity, _ = await self.admin.list_activity(
            action=None, restaurant_id=None, actor_user_id=user_id, limit=50, offset=0
        )
        return AdminUserDetail(
            user=_user_out(user),
            restaurants=restaurants,
            activity=[ActivityOut.from_row(row) for row in activity],
        )

    async def set_user_status(self, user_id: uuid.UUID, status: str, actor: User) -> AdminUserOut:
        user = await self.admin.get_user(user_id)
        if user is None:
            raise UserNotFound()
        # Also covers self-suspension, so the platform always keeps an admin.
        if status == "suspended" and user.is_platform_admin:
            raise Forbidden("Platform admins cannot be suspended.")
        if user.status != status:
            user.status = status
            record_activity(
                self.session,
                actor_user_id=actor.id,
                action="user.suspend" if status == "suspended" else "user.reactivate",
                target_type="user",
                target_id=user.id,
                details={"email": user.email},
            )
            await self.session.commit()
        return _user_out(user)

    async def set_restaurant_status(
        self, restaurant_id: uuid.UUID, status: str, actor: User
    ) -> AdminRestaurantOut:
        restaurant = await self.session.get(Restaurant, restaurant_id)
        if restaurant is None:
            raise RestaurantNotFound()
        if restaurant.status != status:
            restaurant.status = status
            record_activity(
                self.session,
                actor_user_id=actor.id,
                restaurant_id=restaurant.id,
                action=(
                    "restaurant.suspend" if status == "suspended" else "restaurant.reactivate"
                ),
                target_type="restaurant",
                target_id=restaurant.id,
            )
            await self.session.commit()
        balances = await self.admin.balances([restaurant.id])
        return _restaurant_out(restaurant, balances.get(restaurant.id, 0))

    async def list_restaurants(self, q: str | None, limit: int, offset: int) -> RestaurantPage:
        restaurants, total = await self.admin.list_restaurants(q, limit, offset)
        balances = await self.admin.balances([restaurant.id for restaurant in restaurants])
        items = [_restaurant_out(restaurant, balances.get(restaurant.id, 0)) for restaurant in restaurants]
        return RestaurantPage(items=items, total=total, limit=limit, offset=offset)

    async def get_restaurant(self, restaurant_id: uuid.UUID) -> AdminRestaurantDetail:
        restaurant = await self.session.get(Restaurant, restaurant_id)
        if restaurant is None:
            raise RestaurantNotFound()
        balances = await self.admin.balances([restaurant.id])
        members = [
            MemberOut(user_id=user.id, email=user.email, full_name=user.full_name, role=role)
            for user, role in await self.admin.members(restaurant.id)
        ]
        generations = await GenerationRepository(self.session).list_recent(restaurant.id)
        credits = await CreditRepository(self.session).list_recent(restaurant.id)
        activity, _ = await self.admin.list_activity(
            action=None, restaurant_id=restaurant.id, actor_user_id=None, limit=50, offset=0
        )
        return AdminRestaurantDetail(
            restaurant=_restaurant_out(restaurant, balances.get(restaurant.id, 0)),
            members=members,
            generations=[GenerationSummary.from_row(row) for row in generations],
            credits=[CreditTransactionOut.from_row(row) for row in credits],
            activity=[ActivityOut.from_row(row) for row in activity],
        )

    async def list_activity(
        self,
        *,
        action: str | None,
        restaurant_id: uuid.UUID | None,
        actor_user_id: uuid.UUID | None,
        limit: int,
        offset: int,
    ) -> ActivityPage:
        rows, total = await self.admin.list_activity(
            action=action,
            restaurant_id=restaurant_id,
            actor_user_id=actor_user_id,
            limit=limit,
            offset=offset,
        )
        return ActivityPage(
            items=[ActivityOut.from_row(row) for row in rows],
            total=total,
            limit=limit,
            offset=offset,
        )


def _restaurant_out(restaurant: Restaurant, balance: int) -> AdminRestaurantOut:
    return AdminRestaurantOut(
        id=restaurant.id,
        name=restaurant.name,
        address=restaurant.address,
        phone=restaurant.phone,
        status=restaurant.status,
        deleted_at=restaurant.deleted_at,
        created_at=restaurant.created_at,
        balance=balance,
    )
