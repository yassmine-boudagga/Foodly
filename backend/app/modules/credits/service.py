import uuid

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import InsufficientCredits, InvalidCreditAmount, RestaurantNotFound
from app.modules.activity.service import record_activity
from app.modules.credits.models import CreditReason, CreditTransaction
from app.modules.credits.repository import CreditRepository
from app.modules.restaurants.models import Restaurant


class CreditService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        self.credits = CreditRepository(session)

    async def balance(self, restaurant_id: uuid.UUID) -> int:
        return await self.credits.balance(restaurant_id)

    async def grant_signup(
        self, *, restaurant_id: uuid.UUID, actor_user_id: uuid.UUID, amount: int
    ) -> None:
        if amount <= 0:
            return
        self.credits.add(
            CreditTransaction(
                restaurant_id=restaurant_id,
                amount=amount,
                reason=CreditReason.GRANT.value,
                actor_user_id=actor_user_id,
                note="Crédits offerts à la création du restaurant",
            )
        )
        record_activity(
            self.session,
            actor_user_id=actor_user_id,
            restaurant_id=restaurant_id,
            action="credit.grant",
            target_type="restaurant",
            target_id=restaurant_id,
            details={"amount": amount, "reason": "signup"},
        )

    async def charge(
        self,
        *,
        restaurant_id: uuid.UUID,
        amount: int,
        actor_user_id: uuid.UUID,
        generation_id: uuid.UUID,
    ) -> CreditTransaction:
        await self.credits.lock_restaurant(restaurant_id)
        current = await self.credits.balance(restaurant_id)
        if current < amount:
            raise InsufficientCredits()
        row = CreditTransaction(
            restaurant_id=restaurant_id,
            amount=-amount,
            reason=CreditReason.GENERATION.value,
            actor_user_id=actor_user_id,
            generation_id=generation_id,
            note="Génération",
        )
        self.credits.add(row)
        await self.session.flush()
        return row

    async def refund(
        self,
        *,
        restaurant_id: uuid.UUID,
        amount: int,
        actor_user_id: uuid.UUID,
        generation_id: uuid.UUID,
    ) -> None:
        if amount <= 0:
            return
        self.credits.add(
            CreditTransaction(
                restaurant_id=restaurant_id,
                amount=amount,
                reason=CreditReason.REFUND.value,
                actor_user_id=actor_user_id,
                generation_id=generation_id,
                note="Remboursement : échec de la génération",
            )
        )

    async def adjust(
        self,
        *,
        restaurant_id: uuid.UUID,
        amount: int,
        actor_user_id: uuid.UUID,
        note: str,
    ) -> tuple[CreditTransaction, int]:
        if amount == 0:
            raise InvalidCreditAmount()
        restaurant = await self.session.get(Restaurant, restaurant_id)
        if restaurant is None:
            raise RestaurantNotFound()
        await self.credits.lock_restaurant(restaurant_id)
        if amount < 0 and await self.credits.balance(restaurant_id) + amount < 0:
            raise InsufficientCredits("The restaurant does not have that many credits.")
        reason = CreditReason.GRANT.value if amount > 0 else CreditReason.ADJUSTMENT.value
        row = CreditTransaction(
            restaurant_id=restaurant_id,
            amount=amount,
            reason=reason,
            actor_user_id=actor_user_id,
            note=note,
        )
        self.credits.add(row)
        record_activity(
            self.session,
            actor_user_id=actor_user_id,
            restaurant_id=restaurant_id,
            action="credit.grant",
            target_type="restaurant",
            target_id=restaurant_id,
            details={"amount": amount, "note": note},
        )
        await self.session.commit()
        balance = await self.credits.balance(restaurant_id)
        return row, balance
