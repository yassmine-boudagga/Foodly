import uuid

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.db import get_session
from app.modules.credits.service import CreditService
from app.modules.restaurants.dependencies import RestaurantContext, get_restaurant_ctx

router = APIRouter(prefix="/restaurants/{restaurant_id}/credits", tags=["credits"])


class CreditBalance(BaseModel):
    restaurant_id: uuid.UUID
    balance: int


def get_credit_service(session: AsyncSession = Depends(get_session)) -> CreditService:
    return CreditService(session)


@router.get("/", response_model=CreditBalance)
async def get_balance(
    ctx: RestaurantContext = Depends(get_restaurant_ctx),
    service: CreditService = Depends(get_credit_service),
):
    balance = await service.balance(ctx.restaurant.id)
    return CreditBalance(restaurant_id=ctx.restaurant.id, balance=balance)
