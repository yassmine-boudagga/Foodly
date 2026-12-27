import uuid
from datetime import datetime, timezone

from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.modes import MODE_LABELS, MODES
from app.core.config import Settings, get_settings
from app.core.errors import UnknownMode
from app.modules.activity.service import record_activity
from app.modules.pricing.models import ModePricing
from app.modules.pricing.repository import PricingRepository


def fallback_cost(mode: str, settings: Settings | None = None) -> int:
    settings = settings or get_settings()
    if mode == "premium":
        return settings.credits_per_premium_generation
    return settings.credits_per_generation


class PricingService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        self.pricing = PricingRepository(session)

    async def cost_for(self, mode: str) -> int:
        row = await self.pricing.get(mode)
        if row is None:
            return fallback_cost(mode)
        return row.credits

    async def list_prices(self) -> list[ModePricing]:
        rows = {row.mode: row for row in await self.pricing.list_all()}
        ordered: list[ModePricing] = []
        for mode in MODES:
            row = rows.get(mode)
            if row is None:
                row = ModePricing(mode=mode, credits=fallback_cost(mode))
            ordered.append(row)
        return ordered

    async def set_credits(
        self, mode: str, credits: int, actor_user_id: uuid.UUID
    ) -> ModePricing:
        if mode not in MODES:
            raise UnknownMode()
        row = await self.pricing.get(mode)
        old = row.credits if row is not None else fallback_cost(mode)
        now = datetime.now(timezone.utc)
        if row is None:
            row = ModePricing(mode=mode, credits=credits, updated_by=actor_user_id, updated_at=now)
            self.session.add(row)
        else:
            row.credits = credits
            row.updated_by = actor_user_id
            row.updated_at = now
        record_activity(
            self.session,
            actor_user_id=actor_user_id,
            action="pricing.update",
            target_type="mode_pricing",
            target_id=mode,
            details={"mode": mode, "label": MODE_LABELS[mode], "old_credits": old, "new_credits": credits},
        )
        await self.session.commit()
        return row
