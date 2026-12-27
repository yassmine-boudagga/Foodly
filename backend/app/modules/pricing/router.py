from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.modes import MODE_LABELS
from app.core.db import get_session
from app.modules.admin.schemas import PricingOut
from app.modules.auth.dependencies import get_current_user
from app.modules.auth.models import User
from app.modules.pricing.service import PricingService

router = APIRouter(prefix="/pricing", tags=["pricing"])


def get_pricing_service(session: AsyncSession = Depends(get_session)) -> PricingService:
    return PricingService(session)


@router.get("/", response_model=list[PricingOut])
async def list_pricing(
    _: User = Depends(get_current_user),
    service: PricingService = Depends(get_pricing_service),
):
    rows = await service.list_prices()
    return [
        PricingOut(mode=row.mode, label=MODE_LABELS.get(row.mode, row.mode), credits=row.credits)
        for row in rows
    ]
