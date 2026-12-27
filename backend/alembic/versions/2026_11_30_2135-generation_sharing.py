"""opt-in public sharing for generated images

Revision ID: generation_sharing
Revises: ai_modes_admin
Create Date: 2026-11-30 21:35:00
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "generation_sharing"
down_revision: str | Sequence[str] | None = "ai_modes_admin"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.batch_alter_table("generations") as batch:
        batch.add_column(sa.Column("share_token", sa.String(length=64), nullable=True))
        batch.create_unique_constraint(
            op.f("uq_generations_share_token"), ["share_token"]
        )


def downgrade() -> None:
    with op.batch_alter_table("generations") as batch:
        batch.drop_constraint(op.f("uq_generations_share_token"), type_="unique")
        batch.drop_column("share_token")
