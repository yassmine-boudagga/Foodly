import uuid
from datetime import datetime

from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.auth.models import User
from app.modules.restaurants.models import (
    Membership,
    MembershipRole,
    Restaurant,
    RestaurantJoinCode,
    RestaurantJoinRequest,
)


class RestaurantRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def list_for_user(self, user_id: uuid.UUID) -> list[tuple[Restaurant, str]]:
        statement = (
            select(Restaurant, Membership.role)
            .join(Membership, Membership.restaurant_id == Restaurant.id)
            .where(
                Membership.user_id == user_id,
                Restaurant.deleted_at.is_(None),
            )
            .order_by(Restaurant.created_at)
        )
        return list((await self.session.execute(statement)).all())

    async def get_with_role(
        self, restaurant_id: uuid.UUID, user_id: uuid.UUID
    ) -> tuple[Restaurant, str] | None:
        statement = (
            select(Restaurant, Membership.role)
            .join(Membership, Membership.restaurant_id == Restaurant.id)
            .where(
                Restaurant.id == restaurant_id,
                Membership.user_id == user_id,
                Restaurant.deleted_at.is_(None),
            )
        )
        return (await self.session.execute(statement)).one_or_none()

    async def count_owned(self, user_id: uuid.UUID) -> int:
        statement = (
            select(func.count())
            .select_from(Membership)
            .join(Restaurant, Restaurant.id == Membership.restaurant_id)
            .where(
                Membership.user_id == user_id,
                Membership.role == MembershipRole.OWNER.value,
                Restaurant.deleted_at.is_(None),
            )
        )
        return int((await self.session.scalar(statement)) or 0)

    async def add(self, restaurant: Restaurant) -> Restaurant:
        self.session.add(restaurant)
        await self.session.flush()
        return restaurant

    async def add_membership(self, membership: Membership) -> Membership:
        self.session.add(membership)
        await self.session.flush()
        return membership

    async def get_membership(self, restaurant_id: uuid.UUID, user_id: uuid.UUID) -> Membership | None:
        statement = select(Membership).where(
            Membership.restaurant_id == restaurant_id,
            Membership.user_id == user_id,
        )
        return await self.session.scalar(statement)

    async def get_owner_user_id(self, restaurant_id: uuid.UUID) -> uuid.UUID | None:
        statement = select(Membership.user_id).where(
            Membership.restaurant_id == restaurant_id,
            Membership.role == MembershipRole.OWNER.value,
        )
        return await self.session.scalar(statement)

    async def list_team_members(
        self, restaurant_id: uuid.UUID
    ) -> list[tuple[User, Membership]]:
        statement = (
            select(User, Membership)
            .join(Membership, Membership.user_id == User.id)
            .where(Membership.restaurant_id == restaurant_id)
            .order_by(Membership.role, User.full_name, User.email)
        )
        return list((await self.session.execute(statement)).all())

    async def list_pending_join_requests(
        self, restaurant_id: uuid.UUID
    ) -> list[tuple[RestaurantJoinRequest, User]]:
        statement = (
            select(RestaurantJoinRequest, User)
            .join(User, User.id == RestaurantJoinRequest.user_id)
            .where(
                RestaurantJoinRequest.restaurant_id == restaurant_id,
                RestaurantJoinRequest.status == "pending",
            )
            .order_by(RestaurantJoinRequest.requested_at)
        )
        return list((await self.session.execute(statement)).all())

    async def get_join_request(
        self, restaurant_id: uuid.UUID, request_id: uuid.UUID
    ) -> RestaurantJoinRequest | None:
        statement = select(RestaurantJoinRequest).where(
            RestaurantJoinRequest.restaurant_id == restaurant_id,
            RestaurantJoinRequest.id == request_id,
        )
        return await self.session.scalar(statement)

    async def get_user_join_request(
        self, restaurant_id: uuid.UUID, user_id: uuid.UUID
    ) -> RestaurantJoinRequest | None:
        statement = select(RestaurantJoinRequest).where(
            RestaurantJoinRequest.restaurant_id == restaurant_id,
            RestaurantJoinRequest.user_id == user_id,
        )
        return await self.session.scalar(statement)

    async def get_active_join_code(
        self, code_hash: str, now: datetime
    ) -> tuple[RestaurantJoinCode, Restaurant] | None:
        statement = (
            select(RestaurantJoinCode, Restaurant)
            .join(Restaurant, Restaurant.id == RestaurantJoinCode.restaurant_id)
            .where(
                RestaurantJoinCode.code_hash == code_hash,
                RestaurantJoinCode.revoked_at.is_(None),
                RestaurantJoinCode.expires_at > now,
                Restaurant.deleted_at.is_(None),
            )
        )
        return (await self.session.execute(statement)).one_or_none()

    async def get_current_join_code(
        self, restaurant_id: uuid.UUID, now: datetime
    ) -> RestaurantJoinCode | None:
        statement = (
            select(RestaurantJoinCode)
            .where(
                RestaurantJoinCode.restaurant_id == restaurant_id,
                RestaurantJoinCode.revoked_at.is_(None),
                RestaurantJoinCode.expires_at > now,
            )
            .order_by(RestaurantJoinCode.created_at.desc())
            .limit(1)
        )
        return await self.session.scalar(statement)

    async def revoke_active_join_codes(self, restaurant_id: uuid.UUID, now: datetime) -> None:
        await self.session.execute(
            update(RestaurantJoinCode)
            .where(
                RestaurantJoinCode.restaurant_id == restaurant_id,
                RestaurantJoinCode.revoked_at.is_(None),
                RestaurantJoinCode.expires_at > now,
            )
            .values(revoked_at=now)
        )

    async def add_join_code(self, code: RestaurantJoinCode) -> RestaurantJoinCode:
        self.session.add(code)
        await self.session.flush()
        return code

    async def add_join_request(
        self, join_request: RestaurantJoinRequest
    ) -> RestaurantJoinRequest:
        self.session.add(join_request)
        await self.session.flush()
        return join_request

    async def delete_membership(self, membership: Membership) -> None:
        await self.session.delete(membership)

    async def demote_restaurant_owner(self, restaurant_id: uuid.UUID) -> None:
        await self.session.execute(
            update(Membership)
            .where(
                Membership.restaurant_id == restaurant_id,
                Membership.role == MembershipRole.OWNER.value,
            )
            .values(role=MembershipRole.MEMBER.value)
        )
        await self.session.flush()
