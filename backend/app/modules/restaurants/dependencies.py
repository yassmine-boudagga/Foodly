import uuid
from dataclasses import dataclass

from fastapi import Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.db import get_session
from app.core.errors import Forbidden, RestaurantNotFound
from app.modules.auth.dependencies import get_current_user
from app.modules.auth.models import User
from app.modules.restaurants.models import MembershipRole, Restaurant
from app.modules.restaurants.service import RestaurantService


@dataclass(frozen=True)
class RestaurantContext:
    restaurant: Restaurant
    role: str


def get_restaurant_service(
    session: AsyncSession = Depends(get_session),
) -> RestaurantService:
    return RestaurantService(session)


async def get_restaurant_ctx(
    restaurant_id: uuid.UUID,
    user: User = Depends(get_current_user),
    service: RestaurantService = Depends(get_restaurant_service),
) -> RestaurantContext:
    row = await service.get_for_member(restaurant_id, user.id)
    if row is None:
        raise RestaurantNotFound()
    restaurant, role = row
    return RestaurantContext(restaurant=restaurant, role=role)


async def require_owner(
    ctx: RestaurantContext = Depends(get_restaurant_ctx),
) -> RestaurantContext:
    if ctx.role != MembershipRole.OWNER.value:
        raise Forbidden()
    return ctx
