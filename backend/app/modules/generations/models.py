import uuid
from datetime import datetime
from enum import StrEnum

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
    Uuid,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, new_id
from app.db.types import JSONType


class GenerationMode(StrEnum):
    ENHANCER = "enhancer"
    CUSTOM = "custom"
    PREMIUM = "premium"


class GenerationStatus(StrEnum):
    PENDING = "pending"
    SUCCEEDED = "succeeded"
    FAILED = "failed"


class Generation(Base):
    """One image request. The ledger records what it cost; this row records the outcome."""

    __tablename__ = "generations"
    __table_args__ = (
        CheckConstraint("mode IN ('enhancer', 'custom', 'premium')", name="mode_valid"),
        CheckConstraint(
            "status IN ('pending', 'succeeded', 'failed')",
            name="status_valid",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=new_id)
    restaurant_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("restaurants.id", ondelete="CASCADE"), index=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
    source_asset_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("assets.id", ondelete="RESTRICT")
    )
    mode: Mapped[str] = mapped_column(String(20))
    image_format: Mapped[str | None] = mapped_column(String(20))
    prompt: Mapped[str] = mapped_column(Text)
    user_prompt: Mapped[str | None] = mapped_column(String(300))
    premium_description: Mapped[str | None] = mapped_column(String(300))
    references: Mapped[dict] = mapped_column(
        JSONType, default=dict, server_default=text("'{}'")
    )
    status: Mapped[str] = mapped_column(String(20), default="pending", server_default="pending")
    result_asset_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("assets.id", ondelete="SET NULL")
    )
    share_token: Mapped[str | None] = mapped_column(String(64), unique=True)
    model: Mapped[str] = mapped_column(String(160), default="", server_default="")
    cost_credits: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    error: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), index=True
    )
