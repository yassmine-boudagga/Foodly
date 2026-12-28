from __future__ import annotations

import hashlib
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from typing import TYPE_CHECKING

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.errors import (
    AssetNotFound,
    Forbidden,
    InvalidJoinCode,
    JoinRequestNotFound,
    RestaurantLimitReached,
    RestaurantSuspended,
    TeamConflict,
    TeamMemberNotFound,
)
from app.modules.activity.service import record_activity
from app.modules.assets.repository import AssetRepository
from app.modules.auth.models import User
from app.modules.credits.service import CreditService
from app.modules.notifications.service import NotificationService, publish_notification
from app.modules.restaurants.models import (
    Membership,
    MembershipRole,
    Restaurant,
    RestaurantJoinCode,
    RestaurantJoinRequest,
)
from app.modules.restaurants.repository import RestaurantRepository
from app.modules.restaurants.schemas import (
    JoinCodeOut,
    RestaurantCreate,
    RestaurantTeamOut,
    RestaurantUpdate,
    TeamJoinRequestOut,
    TeamMemberOut,
)

if TYPE_CHECKING:
    from app.modules.restaurants.dependencies import RestaurantContext


class RestaurantService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        self.restaurants = RestaurantRepository(session)
        self.notifications = NotificationService(session)

    async def list_for_user(self, user_id: uuid.UUID) -> list[tuple[Restaurant, str]]:
        return await self.restaurants.list_for_user(user_id)

    async def get_for_member(
        self, restaurant_id: uuid.UUID, user_id: uuid.UUID
    ) -> tuple[Restaurant, str] | None:
        return await self.restaurants.get_with_role(restaurant_id, user_id)

    async def create(self, user: User, data: RestaurantCreate) -> Restaurant:
        settings = get_settings()
        if await self.restaurants.count_owned(user.id) >= settings.max_owned_restaurants:
            raise RestaurantLimitReached()

        restaurant = Restaurant(
            name=data.name,
            address=data.address,
            phone=data.phone,
        )
        await self.restaurants.add(restaurant)
        await self.restaurants.add_membership(
            Membership(
                restaurant_id=restaurant.id,
                user_id=user.id,
                role=MembershipRole.OWNER.value,
            )
        )
        await CreditService(self.session).grant_signup(
            restaurant_id=restaurant.id,
            actor_user_id=user.id,
            amount=settings.signup_free_credits,
        )
        record_activity(
            self.session,
            actor_user_id=user.id,
            restaurant_id=restaurant.id,
            action="restaurant.create",
            target_type="restaurant",
            target_id=restaurant.id,
        )
        await self.session.commit()
        return restaurant

    async def update(self, ctx: RestaurantContext, data: RestaurantUpdate, user: User) -> Restaurant:
        self._require_owner(ctx)
        self._ensure_mutable(ctx)
        changes = data.model_dump(exclude_unset=True)
        for field, value in changes.items():
            setattr(ctx.restaurant, field, value)
        record_activity(
            self.session,
            actor_user_id=user.id,
            restaurant_id=ctx.restaurant.id,
            action="restaurant.update",
            target_type="restaurant",
            target_id=ctx.restaurant.id,
            details={"fields": sorted(changes)},
        )
        await self.session.commit()
        return ctx.restaurant

    async def soft_delete(self, ctx: RestaurantContext, user: User) -> None:
        ctx.restaurant.deleted_at = datetime.now(timezone.utc)
        record_activity(
            self.session,
            actor_user_id=user.id,
            restaurant_id=ctx.restaurant.id,
            action="restaurant.delete",
            target_type="restaurant",
            target_id=ctx.restaurant.id,
        )
        await self.session.commit()

    async def set_logo(
        self, ctx: RestaurantContext, asset_id: uuid.UUID | None, user: User
    ) -> Restaurant:
        self._require_owner(ctx)
        self._ensure_mutable(ctx)
        if asset_id is not None:
            asset = await AssetRepository(self.session).get(ctx.restaurant.id, asset_id)
            if asset is None:
                raise AssetNotFound()
        ctx.restaurant.logo_asset_id = asset_id
        record_activity(
            self.session,
            actor_user_id=user.id,
            restaurant_id=ctx.restaurant.id,
            action="restaurant.update",
            target_type="restaurant",
            target_id=ctx.restaurant.id,
            details={"logo_asset_id": None if asset_id is None else str(asset_id)},
        )
        await self.session.commit()
        return ctx.restaurant

    async def get_team(self, ctx: RestaurantContext) -> RestaurantTeamOut:
        member_rows = await self.restaurants.list_team_members(ctx.restaurant.id)
        members = [
            TeamMemberOut(
                user_id=user.id,
                full_name=user.full_name,
                email=user.email,
                role=membership.role,
                joined_at=membership.created_at,
            )
            for user, membership in member_rows
        ]
        requests = []
        if ctx.role == MembershipRole.OWNER.value:
            request_rows = await self.restaurants.list_pending_join_requests(ctx.restaurant.id)
            requests = [
                self._request_out(request, user, ctx.restaurant)
                for request, user in request_rows
            ]
            active_code = await self.restaurants.get_current_join_code(
                ctx.restaurant.id, datetime.now(timezone.utc)
            )
            code_expires_at = active_code.expires_at if active_code else None
        else:
            code_expires_at = None
        return RestaurantTeamOut(
            members=members,
            pending_requests=requests,
            join_code_expires_at=code_expires_at,
        )

    async def create_join_code(
        self,
        ctx: RestaurantContext,
        user: User,
        expires_in_minutes: int,
    ) -> JoinCodeOut:
        self._require_owner(ctx)
        self._ensure_mutable(ctx)
        now = datetime.now(timezone.utc)
        raw_code = "".join(
            secrets.choice("ABCDEFGHJKLMNPQRSTUVWXYZ23456789") for _ in range(6)
        )
        code = f"{raw_code[:3]}-{raw_code[3:]}"
        expires_at = now + timedelta(minutes=expires_in_minutes)
        await self.restaurants.revoke_active_join_codes(ctx.restaurant.id, now)
        await self.restaurants.add_join_code(
            RestaurantJoinCode(
                restaurant_id=ctx.restaurant.id,
                created_by_user_id=user.id,
                code_hash=self._hash_code(raw_code),
                expires_at=expires_at,
            )
        )
        record_activity(
            self.session,
            actor_user_id=user.id,
            restaurant_id=ctx.restaurant.id,
            action="team.join_code_created",
            target_type="restaurant",
            target_id=ctx.restaurant.id,
            details={"expires_at": expires_at.isoformat()},
        )
        await self.session.commit()
        return JoinCodeOut(code=code, expires_at=expires_at)

    async def revoke_join_code(self, ctx: RestaurantContext, user: User) -> None:
        self._require_owner(ctx)
        now = datetime.now(timezone.utc)
        await self.restaurants.revoke_active_join_codes(ctx.restaurant.id, now)
        record_activity(
            self.session,
            actor_user_id=user.id,
            restaurant_id=ctx.restaurant.id,
            action="team.join_code_revoked",
            target_type="restaurant",
            target_id=ctx.restaurant.id,
        )
        await self.session.commit()

    async def request_to_join(self, user: User, code: str) -> TeamJoinRequestOut:
        now = datetime.now(timezone.utc)
        code_hash = self._hash_code(code.replace("-", ""))
        match = await self.restaurants.get_active_join_code(code_hash, now)
        if match is None:
            raise InvalidJoinCode()
        _, restaurant = match
        if restaurant.status == "suspended":
            raise RestaurantSuspended()
        if await self.restaurants.get_membership(restaurant.id, user.id) is not None:
            raise TeamConflict("You are already a member of this restaurant.")
        owner_id = await self.restaurants.get_owner_user_id(restaurant.id)
        if owner_id is None:
            raise TeamConflict("This restaurant has no owner.")

        join_request = await self.restaurants.get_user_join_request(restaurant.id, user.id)
        if join_request is not None and join_request.status == "pending":
            return self._request_out(join_request, user, restaurant)
        if join_request is None:
            join_request = RestaurantJoinRequest(
                restaurant_id=restaurant.id,
                user_id=user.id,
                status="pending",
                requested_at=now,
            )
            await self.restaurants.add_join_request(join_request)
        else:
            join_request.status = "pending"
            join_request.requested_at = now
            join_request.reviewed_at = None
            join_request.reviewed_by_user_id = None

        record_activity(
            self.session,
            actor_user_id=user.id,
            restaurant_id=restaurant.id,
            action="team.join_requested",
            target_type="join_request",
            target_id=join_request.id,
        )
        event = await self.notifications.stage(
            recipient_id=owner_id,
            type="team.join_requested",
            restaurant_id=restaurant.id,
            data={
                "restaurant_name": restaurant.name,
                "requester_name": user.full_name or user.email,
                "request_id": str(join_request.id),
                "path": "/app/equipe",
            },
        )
        await self.session.commit()
        publish_notification(event)
        return self._request_out(join_request, user, restaurant)

    async def review_join_request(
        self,
        ctx: RestaurantContext,
        reviewer: User,
        request_id: uuid.UUID,
        decision: str,
    ) -> TeamJoinRequestOut:
        self._require_owner(ctx)
        self._ensure_mutable(ctx)
        join_request = await self.restaurants.get_join_request(ctx.restaurant.id, request_id)
        if join_request is None:
            raise JoinRequestNotFound()
        if join_request.status != "pending":
            raise TeamConflict("This join request has already been reviewed.")
        user = await self.session.get(User, join_request.user_id)
        if user is None:
            raise TeamMemberNotFound()

        now = datetime.now(timezone.utc)
        if decision == "approve":
            if await self.restaurants.get_membership(ctx.restaurant.id, user.id) is not None:
                raise TeamConflict("This user is already a member of the restaurant.")
            await self.restaurants.add_membership(
                Membership(
                    restaurant_id=ctx.restaurant.id,
                    user_id=user.id,
                    role=MembershipRole.MEMBER.value,
                )
            )
            join_request.status = "accepted"
            action = "team.member_approved"
        else:
            join_request.status = "rejected"
            action = "team.member_rejected"
        join_request.reviewed_at = now
        join_request.reviewed_by_user_id = reviewer.id
        record_activity(
            self.session,
            actor_user_id=reviewer.id,
            restaurant_id=ctx.restaurant.id,
            action=action,
            target_type="join_request",
            target_id=join_request.id,
        )
        event = await self.notifications.stage(
            recipient_id=user.id,
            type=(
                "team.join_request_accepted"
                if decision == "approve"
                else "team.join_request_rejected"
            ),
            restaurant_id=ctx.restaurant.id,
            data={
                "restaurant_name": ctx.restaurant.name,
                "path": "/app/equipe",
            },
        )
        await self.session.commit()
        publish_notification(event)
        return self._request_out(join_request, user, ctx.restaurant)

    async def remove_team_member(
        self, ctx: RestaurantContext, actor: User, member_id: uuid.UUID
    ) -> None:
        self._require_owner(ctx)
        self._ensure_mutable(ctx)
        membership = await self.restaurants.get_membership(ctx.restaurant.id, member_id)
        if membership is None or membership.role == MembershipRole.OWNER.value:
            raise TeamMemberNotFound()
        await self.restaurants.delete_membership(membership)
        record_activity(
            self.session,
            actor_user_id=actor.id,
            restaurant_id=ctx.restaurant.id,
            action="team.member_removed",
            target_type="user",
            target_id=member_id,
        )
        event = await self.notifications.stage(
            recipient_id=member_id,
            type="team.member_removed",
            restaurant_id=ctx.restaurant.id,
            data={
                "restaurant_name": ctx.restaurant.name,
                "path": "/app/restaurants",
            },
        )
        await self.session.commit()
        publish_notification(event)

    async def leave_team(self, ctx: RestaurantContext, user: User) -> None:
        membership = await self.restaurants.get_membership(ctx.restaurant.id, user.id)
        if membership is None:
            raise TeamMemberNotFound()
        if membership.role == MembershipRole.OWNER.value:
            raise Forbidden("Transfer restaurant ownership before leaving the team.")
        owner_id = await self.restaurants.get_owner_user_id(ctx.restaurant.id)
        if owner_id is None:
            raise TeamConflict("This restaurant has no owner.")
        await self.restaurants.delete_membership(membership)
        record_activity(
            self.session,
            actor_user_id=user.id,
            restaurant_id=ctx.restaurant.id,
            action="team.member_left",
            target_type="user",
            target_id=user.id,
        )
        event = await self.notifications.stage(
            recipient_id=owner_id,
            type="team.member_left",
            restaurant_id=ctx.restaurant.id,
            data={
                "restaurant_name": ctx.restaurant.name,
                "member_name": user.full_name or user.email,
                "path": "/app/equipe",
            },
        )
        await self.session.commit()
        publish_notification(event)

    async def transfer_ownership(
        self, ctx: RestaurantContext, owner: User, new_owner_id: uuid.UUID
    ) -> None:
        self._require_owner(ctx)
        self._ensure_mutable(ctx)
        membership = await self.restaurants.get_membership(ctx.restaurant.id, new_owner_id)
        if membership is None or membership.role == MembershipRole.OWNER.value:
            raise TeamMemberNotFound()
        await self.restaurants.demote_restaurant_owner(ctx.restaurant.id)
        membership.role = MembershipRole.OWNER.value
        await self.session.flush()
        record_activity(
            self.session,
            actor_user_id=owner.id,
            restaurant_id=ctx.restaurant.id,
            action="team.ownership_transferred",
            target_type="user",
            target_id=new_owner_id,
        )
        event = await self.notifications.stage(
            recipient_id=new_owner_id,
            type="team.ownership_transferred",
            restaurant_id=ctx.restaurant.id,
            data={
                "restaurant_name": ctx.restaurant.name,
                "path": "/app/equipe",
            },
        )
        await self.session.commit()
        publish_notification(event)

    @staticmethod
    def _hash_code(code: str) -> str:
        return hashlib.sha256(code.encode("ascii")).hexdigest()

    @staticmethod
    def _request_out(
        join_request: RestaurantJoinRequest, user: User, restaurant: Restaurant
    ) -> TeamJoinRequestOut:
        return TeamJoinRequestOut(
            id=join_request.id,
            restaurant_id=restaurant.id,
            restaurant_name=restaurant.name,
            user_id=user.id,
            full_name=user.full_name,
            email=user.email,
            status=join_request.status,
            requested_at=join_request.requested_at,
        )

    @staticmethod
    def _ensure_mutable(ctx: RestaurantContext) -> None:
        if ctx.restaurant.status == "suspended":
            raise RestaurantSuspended()

    @staticmethod
    def _require_owner(ctx: RestaurantContext) -> None:
        if ctx.role != MembershipRole.OWNER.value:
            raise Forbidden()
