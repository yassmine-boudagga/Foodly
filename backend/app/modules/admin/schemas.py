import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator

from app.modules.activity.models import ActivityLog
from app.modules.credits.models import CreditTransaction
from app.modules.generations.models import Generation


class DayCount(BaseModel):
    date: str
    count: int


class AdminStats(BaseModel):
    users: int
    restaurants: int
    generations_total: int
    generations_today: int
    generations_last_7_days: int
    success_rate: float
    credits_granted: int
    credits_spent: int
    credits_refunded: int
    generations_per_day: list[DayCount]


class AdminUserOut(BaseModel):
    id: uuid.UUID
    email: str
    full_name: str | None
    status: str
    is_platform_admin: bool
    created_at: datetime
    last_login_at: datetime | None


class RestaurantMembershipOut(BaseModel):
    id: uuid.UUID
    name: str
    role: str
    status: str


class AdminUserDetail(BaseModel):
    user: AdminUserOut
    restaurants: list[RestaurantMembershipOut]
    activity: list["ActivityOut"]


class AdminRestaurantOut(BaseModel):
    id: uuid.UUID
    name: str
    address: str | None
    phone: str | None
    status: str
    deleted_at: datetime | None
    created_at: datetime
    balance: int


class MemberOut(BaseModel):
    user_id: uuid.UUID
    email: str
    full_name: str | None
    role: str


class GenerationSummary(BaseModel):
    id: uuid.UUID
    mode: str
    status: str
    cost_credits: int
    error: str | None
    created_at: datetime

    @classmethod
    def from_row(cls, row: Generation) -> "GenerationSummary":
        return cls(
            id=row.id,
            mode=row.mode,
            status=row.status,
            cost_credits=row.cost_credits,
            error=row.error,
            created_at=row.created_at,
        )


class CreditTransactionOut(BaseModel):
    id: uuid.UUID
    amount: int
    reason: str
    note: str | None
    actor_user_id: uuid.UUID | None
    generation_id: uuid.UUID | None
    created_at: datetime

    @classmethod
    def from_row(cls, row: CreditTransaction) -> "CreditTransactionOut":
        return cls(
            id=row.id,
            amount=row.amount,
            reason=row.reason,
            note=row.note,
            actor_user_id=row.actor_user_id,
            generation_id=row.generation_id,
            created_at=row.created_at,
        )


class ActivityOut(BaseModel):
    id: uuid.UUID
    actor_user_id: uuid.UUID | None
    restaurant_id: uuid.UUID | None
    action: str
    target_type: str
    target_id: str | None
    metadata: dict
    created_at: datetime

    @classmethod
    def from_row(cls, row: ActivityLog) -> "ActivityOut":
        return cls(
            id=row.id,
            actor_user_id=row.actor_user_id,
            restaurant_id=row.restaurant_id,
            action=row.action,
            target_type=row.target_type,
            target_id=row.target_id,
            metadata=row.details or {},
            created_at=row.created_at,
        )


class AdminRestaurantDetail(BaseModel):
    restaurant: AdminRestaurantOut
    members: list[MemberOut]
    generations: list[GenerationSummary]
    credits: list[CreditTransactionOut]
    activity: list[ActivityOut]


class UserPage(BaseModel):
    items: list[AdminUserOut]
    total: int
    limit: int
    offset: int


class RestaurantPage(BaseModel):
    items: list[AdminRestaurantOut]
    total: int
    limit: int
    offset: int


class ActivityPage(BaseModel):
    items: list[ActivityOut]
    total: int
    limit: int
    offset: int


class StatusUpdate(BaseModel):
    status: Literal["active", "suspended"]


class CreditAdjust(BaseModel):
    amount: int = Field(ge=-10000, le=10000)
    note: str = Field(min_length=1, max_length=300)

    @field_validator("amount")
    @classmethod
    def not_zero(cls, value: int) -> int:
        if value == 0:
            raise ValueError("Amount must not be zero.")
        return value

    @field_validator("note")
    @classmethod
    def trim_note(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Note must not be empty.")
        return value


class CreditAdjustResult(BaseModel):
    balance: int
    transaction: CreditTransactionOut


class PricingOut(BaseModel):
    mode: str
    label: str
    credits: int


class AdminPricingOut(PricingOut):
    updated_at: datetime | None = None
    updated_by: uuid.UUID | None = None


class PricingUpdate(BaseModel):
    credits: int = Field(ge=0, le=100)
