
import uuid

from fastapi import APIRouter, Depends, Response, status

from app.modules.auth.dependencies import get_current_user
from app.modules.auth.models import User
from app.modules.restaurants.dependencies import (
    RestaurantContext,
    get_restaurant_ctx,
    get_restaurant_service,
    require_owner,
)
from app.modules.restaurants.schemas import (
    JoinCodeCreate,
    JoinCodeOut,
    JoinRequestCreate,
    JoinRequestDecision,
    OwnershipTransfer,
    RestaurantCreate,
    RestaurantLogoUpdate,
    RestaurantOut,
    RestaurantTeamOut,
    RestaurantUpdate,
    TeamJoinRequestOut,
)
from app.modules.restaurants.service import RestaurantService

router = APIRouter(prefix="/restaurants", tags=["restaurants"])
team_router = APIRouter(prefix="/team", tags=["team"])


@router.get("/", response_model=list[RestaurantOut])
async def list_restaurants(
    user: User = Depends(get_current_user),
    service: RestaurantService = Depends(get_restaurant_service),
):
    rows = await service.list_for_user(user.id)
    return [RestaurantOut.from_row(restaurant, role) for restaurant, role in rows]


@router.post("/", response_model=RestaurantOut, status_code=status.HTTP_201_CREATED)
async def create_restaurant(
    body: RestaurantCreate,
    user: User = Depends(get_current_user),
    service: RestaurantService = Depends(get_restaurant_service),
):
    restaurant = await service.create(user, body)
    return RestaurantOut.from_row(restaurant, "owner")


@router.get("/{restaurant_id}", response_model=RestaurantOut)
async def get_restaurant(ctx: RestaurantContext = Depends(get_restaurant_ctx)):
    return RestaurantOut.from_row(ctx.restaurant, ctx.role)


@router.patch("/{restaurant_id}", response_model=RestaurantOut)
async def update_restaurant(
    body: RestaurantUpdate,
    ctx: RestaurantContext = Depends(get_restaurant_ctx),
    user: User = Depends(get_current_user),
    service: RestaurantService = Depends(get_restaurant_service),
):
    restaurant = await service.update(ctx, body, user)
    return RestaurantOut.from_row(restaurant, ctx.role)


@router.post("/{restaurant_id}/logo", response_model=RestaurantOut)
async def set_restaurant_logo(
    body: RestaurantLogoUpdate,
    ctx: RestaurantContext = Depends(get_restaurant_ctx),
    user: User = Depends(get_current_user),
    service: RestaurantService = Depends(get_restaurant_service),
):
    restaurant = await service.set_logo(ctx, body.asset_id, user)
    return RestaurantOut.from_row(restaurant, ctx.role)


@router.delete("/{restaurant_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_restaurant(
    ctx: RestaurantContext = Depends(get_restaurant_ctx),
    user: User = Depends(get_current_user),
    service: RestaurantService = Depends(get_restaurant_service),
):
    await service.soft_delete(ctx, user)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/{restaurant_id}/team", response_model=RestaurantTeamOut)
async def get_team(
    ctx: RestaurantContext = Depends(get_restaurant_ctx),
    service: RestaurantService = Depends(get_restaurant_service),
):
    return await service.get_team(ctx)


@router.post(
    "/{restaurant_id}/team/join-codes",
    response_model=JoinCodeOut,
    status_code=status.HTTP_201_CREATED,
)
async def create_join_code(
    body: JoinCodeCreate,
    ctx: RestaurantContext = Depends(require_owner),
    user: User = Depends(get_current_user),
    service: RestaurantService = Depends(get_restaurant_service),
):
    return await service.create_join_code(ctx, user, body.expires_in_minutes)


@router.delete(
    "/{restaurant_id}/team/join-codes",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def revoke_join_code(
    ctx: RestaurantContext = Depends(require_owner),
    user: User = Depends(get_current_user),
    service: RestaurantService = Depends(get_restaurant_service),
):
    await service.revoke_join_code(ctx, user)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.patch(
    "/{restaurant_id}/team/join-requests/{request_id}",
    response_model=TeamJoinRequestOut,
)
async def review_join_request(
    request_id: uuid.UUID,
    body: JoinRequestDecision,
    ctx: RestaurantContext = Depends(require_owner),
    user: User = Depends(get_current_user),
    service: RestaurantService = Depends(get_restaurant_service),
):
    return await service.review_join_request(ctx, user, request_id, body.decision)


@router.delete(
    "/{restaurant_id}/team/members/{member_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def remove_team_member(
    member_id: uuid.UUID,
    ctx: RestaurantContext = Depends(require_owner),
    user: User = Depends(get_current_user),
    service: RestaurantService = Depends(get_restaurant_service),
):
    await service.remove_team_member(ctx, user, member_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.delete(
    "/{restaurant_id}/team/membership",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def leave_team(
    ctx: RestaurantContext = Depends(get_restaurant_ctx),
    user: User = Depends(get_current_user),
    service: RestaurantService = Depends(get_restaurant_service),
):
    await service.leave_team(ctx, user)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/{restaurant_id}/team/transfer-ownership",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def transfer_ownership(
    body: OwnershipTransfer,
    ctx: RestaurantContext = Depends(require_owner),
    user: User = Depends(get_current_user),
    service: RestaurantService = Depends(get_restaurant_service),
):
    await service.transfer_ownership(ctx, user, body.new_owner_user_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@team_router.post(
    "/join-requests",
    response_model=TeamJoinRequestOut,
    status_code=status.HTTP_202_ACCEPTED,
)
async def request_to_join(
    body: JoinRequestCreate,
    user: User = Depends(get_current_user),
    service: RestaurantService = Depends(get_restaurant_service),
):
    return await service.request_to_join(user, body.code)
