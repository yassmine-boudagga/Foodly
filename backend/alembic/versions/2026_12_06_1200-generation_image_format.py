"""output format chosen for a generation (original, story, square, landscape)

Revision ID: generation_image_format
Revises: restaurant_team
Create Date: 2026-12-06 12:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "generation_image_format"
down_revision: str | Sequence[str] | None = "restaurant_team"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.batch_alter_table("generations") as batch:
        batch.add_column(sa.Column("image_format", sa.String(length=20), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("generations") as batch:
        batch.drop_column("image_format")
