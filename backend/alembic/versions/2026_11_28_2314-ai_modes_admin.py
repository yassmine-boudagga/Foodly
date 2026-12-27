"""generation, credits, activity, and mode pricing

Revision ID: ai_modes_admin
Revises: restaurant_logo_asset
Create Date: 2026-11-28 23:14:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "ai_modes_admin"
down_revision: str | Sequence[str] | None = "restaurant_logo_asset"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

JSON_TYPE = sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql")


def _asset_kinds(expression: str) -> None:
    name = op.f("ck_assets_kind_valid")
    if op.get_bind().dialect.name == "sqlite":
        with op.batch_alter_table("assets", recreate="always") as batch:
            batch.drop_constraint(name, type_="check")
            batch.create_check_constraint(name, expression)
    else:
        op.drop_constraint(name, "assets", type_="check")
        op.create_check_constraint(name, "assets", expression)


def upgrade() -> None:
    op.create_table(
        "activity_logs",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("actor_user_id", sa.Uuid(), nullable=True),
        sa.Column("restaurant_id", sa.Uuid(), nullable=True),
        sa.Column("action", sa.String(length=80), nullable=False),
        sa.Column("target_type", sa.String(length=40), nullable=False),
        sa.Column("target_id", sa.String(length=64), nullable=True),
        sa.Column("metadata", JSON_TYPE, server_default=sa.text("'{}'"), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("(CURRENT_TIMESTAMP)"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["actor_user_id"],
            ["users.id"],
            name=op.f("fk_activity_logs_actor_user_id_users"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["restaurant_id"],
            ["restaurants.id"],
            name=op.f("fk_activity_logs_restaurant_id_restaurants"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_activity_logs")),
    )
    op.create_index(
        op.f("ix_activity_logs_actor_user_id"), "activity_logs", ["actor_user_id"], unique=False
    )
    op.create_index(
        op.f("ix_activity_logs_created_at"), "activity_logs", ["created_at"], unique=False
    )
    op.create_index(
        op.f("ix_activity_logs_restaurant_id"), "activity_logs", ["restaurant_id"], unique=False
    )
    op.create_table(
        "mode_pricing",
        sa.Column("mode", sa.String(length=20), nullable=False),
        sa.Column("credits", sa.Integer(), nullable=False),
        sa.Column("updated_by", sa.Uuid(), nullable=True),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("(CURRENT_TIMESTAMP)"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "mode IN ('enhancer', 'custom', 'premium')",
            name=op.f("ck_mode_pricing_mode_valid"),
        ),
        sa.CheckConstraint(
            "credits >= 0 AND credits <= 100",
            name=op.f("ck_mode_pricing_credits_range"),
        ),
        sa.ForeignKeyConstraint(
            ["updated_by"],
            ["users.id"],
            name=op.f("fk_mode_pricing_updated_by_users"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("mode", name=op.f("pk_mode_pricing")),
    )
    op.create_table(
        "generations",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("restaurant_id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("source_asset_id", sa.Uuid(), nullable=False),
        sa.Column("mode", sa.String(length=20), nullable=False),
        sa.Column("prompt", sa.Text(), nullable=False),
        sa.Column("user_prompt", sa.String(length=300), nullable=True),
        sa.Column("premium_description", sa.String(length=300), nullable=True),
        sa.Column("references", JSON_TYPE, server_default=sa.text("'{}'"), nullable=False),
        sa.Column("status", sa.String(length=20), server_default="pending", nullable=False),
        sa.Column("result_asset_id", sa.Uuid(), nullable=True),
        sa.Column("model", sa.String(length=160), server_default="", nullable=False),
        sa.Column("cost_credits", sa.Integer(), server_default="0", nullable=False),
        sa.Column("error", sa.Text(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("(CURRENT_TIMESTAMP)"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "mode IN ('enhancer', 'custom', 'premium')",
            name=op.f("ck_generations_mode_valid"),
        ),
        sa.CheckConstraint(
            "status IN ('pending', 'succeeded', 'failed')",
            name=op.f("ck_generations_status_valid"),
        ),
        sa.ForeignKeyConstraint(
            ["restaurant_id"],
            ["restaurants.id"],
            name=op.f("fk_generations_restaurant_id_restaurants"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["result_asset_id"],
            ["assets.id"],
            name=op.f("fk_generations_result_asset_id_assets"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["source_asset_id"],
            ["assets.id"],
            name=op.f("fk_generations_source_asset_id_assets"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name=op.f("fk_generations_user_id_users"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_generations")),
    )
    op.create_index(
        op.f("ix_generations_created_at"), "generations", ["created_at"], unique=False
    )
    op.create_index(
        op.f("ix_generations_restaurant_id"), "generations", ["restaurant_id"], unique=False
    )
    op.create_table(
        "credit_transactions",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("restaurant_id", sa.Uuid(), nullable=False),
        sa.Column("amount", sa.Integer(), nullable=False),
        sa.Column("reason", sa.String(length=20), nullable=False),
        sa.Column("actor_user_id", sa.Uuid(), nullable=True),
        sa.Column("generation_id", sa.Uuid(), nullable=True),
        sa.Column("note", sa.String(length=300), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("(CURRENT_TIMESTAMP)"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "reason IN ('grant', 'generation', 'refund', 'adjustment')",
            name=op.f("ck_credit_transactions_reason_valid"),
        ),
        sa.ForeignKeyConstraint(
            ["actor_user_id"],
            ["users.id"],
            name=op.f("fk_credit_transactions_actor_user_id_users"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["generation_id"],
            ["generations.id"],
            name=op.f("fk_credit_transactions_generation_id_generations"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["restaurant_id"],
            ["restaurants.id"],
            name=op.f("fk_credit_transactions_restaurant_id_restaurants"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_credit_transactions")),
    )
    op.create_index(
        op.f("ix_credit_transactions_generation_id"),
        "credit_transactions",
        ["generation_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_credit_transactions_restaurant_id"),
        "credit_transactions",
        ["restaurant_id"],
        unique=False,
    )
    _asset_kinds("kind IN ('original', 'generated', 'reference')")
    _seed_prices()


def _seed_prices() -> None:
    """Env values are only the first seed. The admin console owns the price after that."""
    from app.core.config import get_settings

    settings = get_settings()
    table = sa.table(
        "mode_pricing",
        sa.column("mode", sa.String),
        sa.column("credits", sa.Integer),
    )
    op.bulk_insert(
        table,
        [
            {"mode": "enhancer", "credits": settings.credits_per_generation},
            {"mode": "custom", "credits": settings.credits_per_generation},
            {"mode": "premium", "credits": settings.credits_per_premium_generation},
        ],
    )


def downgrade() -> None:
    _asset_kinds("kind IN ('original', 'generated')")
    op.drop_index(op.f("ix_credit_transactions_restaurant_id"), table_name="credit_transactions")
    op.drop_index(op.f("ix_credit_transactions_generation_id"), table_name="credit_transactions")
    op.drop_table("credit_transactions")
    op.drop_index(op.f("ix_generations_restaurant_id"), table_name="generations")
    op.drop_index(op.f("ix_generations_created_at"), table_name="generations")
    op.drop_table("generations")
    op.drop_table("mode_pricing")
    op.drop_index(op.f("ix_activity_logs_restaurant_id"), table_name="activity_logs")
    op.drop_index(op.f("ix_activity_logs_created_at"), table_name="activity_logs")
    op.drop_index(op.f("ix_activity_logs_actor_user_id"), table_name="activity_logs")
    op.drop_table("activity_logs")
