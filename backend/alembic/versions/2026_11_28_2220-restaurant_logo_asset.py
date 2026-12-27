"""restaurant logo asset

Revision ID: restaurant_logo_asset
Revises: asset_uploads
Create Date: 2026-11-28 22:20:00
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "restaurant_logo_asset"
down_revision: str | Sequence[str] | None = "asset_uploads"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

LOGO_FK = "fk_restaurants_logo_asset_id_assets"


def upgrade() -> None:
    with op.batch_alter_table("restaurants") as batch:
        batch.add_column(sa.Column("logo_asset_id", sa.Uuid(), nullable=True))
        batch.create_foreign_key(
            op.f(LOGO_FK),
            "assets",
            ["logo_asset_id"],
            ["id"],
            ondelete="SET NULL",
        )


def downgrade() -> None:
    with op.batch_alter_table("restaurants") as batch:
        batch.drop_constraint(op.f(LOGO_FK), type_="foreignkey")
        batch.drop_column("logo_asset_id")
