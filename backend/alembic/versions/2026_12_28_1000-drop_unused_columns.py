"""Drop users.email_verified_at and restaurants.brand, which nothing reads or writes.

Revision ID: drop_unused_columns
Revises: notifications
Create Date: 2026-12-28 10:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "drop_unused_columns"
down_revision: str | Sequence[str] | None = "notifications"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.drop_column("users", "email_verified_at")
    op.drop_column("restaurants", "brand")


def downgrade() -> None:
    op.add_column(
        "restaurants",
        sa.Column(
            "brand",
            sa.JSON().with_variant(postgresql.JSONB(), "postgresql"),
            server_default=sa.text("'{}'"),
            nullable=False,
        ),
    )
    op.add_column(
        "users", sa.Column("email_verified_at", sa.DateTime(timezone=True), nullable=True)
    )
