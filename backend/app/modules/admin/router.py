import uuid

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.modes import MODE_LABELS
from app.core.db import get_session
from app.core.errors import UserNotFound
from app.modules.admin.schemas import (
    ActivityPage,
    AdminPricingOut,
    AdminRestaurantDetail,
    AdminRestaurantOut,
    AdminStats,
    AdminUserDetail,
    AdminUserOut,
    CreditAdjust,
    CreditAdjustResult,
    CreditTransactionOut,
    PricingUpdate,
    RestaurantPage,
    StatusUpdate,
    UserPage,
)
from app.modules.admin.service import AdminService
from app.modules.auth.dependencies import require_platform_admin
from app.modules.auth.models import User
from app.modules.credits.service import CreditService
from app.modules.pricing.service import PricingService

router = APIRouter(
    prefix="/admin",
    tags=["admin"],
    dependencies=[Depends(require_platform_admin)],
)


def get_admin_service(session: AsyncSession = Depends(get_session)) -> AdminService:
    return AdminService(session)


def get_credit_service(session: AsyncSession = Depends(get_session)) -> CreditService:
    return CreditService(session)


def get_pricing_service(session: AsyncSession = Depends(get_session)) -> PricingService:
    return PricingService(session)


@router.get("/stats", response_model=AdminStats)
async def stats(service: AdminService = Depends(get_admin_service)):
    return await service.stats()


@router.get("/users", response_model=UserPage)
async def list_users(
    q: str | None = None,
    limit: int = Query(20, ge=1, le=100),
    offset: int = Query(0, ge=0),
    service: AdminService = Depends(get_admin_service),
):
    return await service.list_users(q, limit, offset)


@router.get("/users/{user_id}", response_model=AdminUserDetail)
async def get_user(user_id: uuid.UUID, service: AdminService = Depends(get_admin_service)):
    detail = await service.get_user(user_id)
    if detail is None:
        raise UserNotFound()
    return detail


@router.put("/users/{user_id}/status", response_model=AdminUserOut)
async def update_user_status(
    user_id: uuid.UUID,
    body: StatusUpdate,
    actor: User = Depends(require_platform_admin),
    service: AdminService = Depends(get_admin_service),
):
    return await service.set_user_status(user_id, body.status, actor)


@router.get("/restaurants", response_model=RestaurantPage)
async def list_restaurants(
    q: str | None = None,
    limit: int = Query(20, ge=1, le=100),
    offset: int = Query(0, ge=0),
    service: AdminService = Depends(get_admin_service),
):
    return await service.list_restaurants(q, limit, offset)


@router.get("/restaurants/{restaurant_id}", response_model=AdminRestaurantDetail)
async def get_restaurant(
    restaurant_id: uuid.UUID, service: AdminService = Depends(get_admin_service)
):
    return await service.get_restaurant(restaurant_id)


@router.put("/restaurants/{restaurant_id}/status", response_model=AdminRestaurantOut)
async def update_restaurant_status(
    restaurant_id: uuid.UUID,
    body: StatusUpdate,
    actor: User = Depends(require_platform_admin),
    service: AdminService = Depends(get_admin_service),
):
    return await service.set_restaurant_status(restaurant_id, body.status, actor)


@router.post("/restaurants/{restaurant_id}/credits", response_model=CreditAdjustResult)
async def adjust_credits(
    restaurant_id: uuid.UUID,
    body: CreditAdjust,
    actor: User = Depends(require_platform_admin),
    service: CreditService = Depends(get_credit_service),
):
    row, balance = await service.adjust(
        restaurant_id=restaurant_id,
        amount=body.amount,
        actor_user_id=actor.id,
        note=body.note,
    )
    return CreditAdjustResult(balance=balance, transaction=CreditTransactionOut.from_row(row))


@router.get("/pricing", response_model=list[AdminPricingOut])
async def list_pricing(service: PricingService = Depends(get_pricing_service)):
    rows = await service.list_prices()
    return [
        AdminPricingOut(
            mode=row.mode,
            label=MODE_LABELS.get(row.mode, row.mode),
            credits=row.credits,
            updated_at=row.updated_at,
            updated_by=row.updated_by,
        )
        for row in rows
    ]


@router.put("/pricing/{mode}", response_model=AdminPricingOut)
async def update_pricing(
    mode: str,
    body: PricingUpdate,
    actor: User = Depends(require_platform_admin),
    service: PricingService = Depends(get_pricing_service),
):
    row = await service.set_credits(mode, body.credits, actor.id)
    return AdminPricingOut(
        mode=row.mode,
        label=MODE_LABELS.get(row.mode, row.mode),
        credits=row.credits,
        updated_at=row.updated_at,
        updated_by=row.updated_by,
    )


@router.get("/activity", response_model=ActivityPage)
async def activity(
    action: str | None = None,
    restaurant_id: uuid.UUID | None = None,
    actor_user_id: uuid.UUID | None = None,
    limit: int = Query(50, ge=1, le=100),
    offset: int = Query(0, ge=0),
    service: AdminService = Depends(get_admin_service),
):
    return await service.list_activity(
        action=action,
        restaurant_id=restaurant_id,
        actor_user_id=actor_user_id,
        limit=limit,
        offset=offset,
    )
