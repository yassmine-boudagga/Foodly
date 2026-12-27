import uuid
from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Integer, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class ModePricing(Base):
    """What one generation of this mode costs, in credits. Edited from the admin console."""

    __tablename__ = "mode_pricing"
    __table_args__ = (
        CheckConstraint("mode IN ('enhancer', 'custom', 'premium')", name="mode_valid"),
        CheckConstraint("credits >= 0 AND credits <= 100", name="credits_range"),
    )

    mode: Mapped[str] = mapped_column(String(20), primary_key=True)
    credits: Mapped[int] = mapped_column(Integer)
    updated_by: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL")
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
