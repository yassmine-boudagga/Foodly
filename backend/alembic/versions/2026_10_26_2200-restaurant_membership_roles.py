"""simplify restaurant roles and add platform admin

Revision ID: restaurant_membership_roles
Revises: 46cd4e12d82d
Create Date: 2026-10-26 22:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "restaurant_membership_roles"
down_revision: str | Sequence[str] | None = "46cd4e12d82d"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

OLD_ROLE_CONSTRAINT = "ck_memberships_role_valid"
NEW_ROLE_CONSTRAINT = "ck_memberships_role_valid"
OWNER_INDEX = "ix_memberships_one_owner"
MEMBERSHIP_USER_INDEX = "ix_memberships_user_id"
RESTAURANT_OWNER_INDEX = "ix_restaurants_owner_id"


def _is_sqlite() -> bool:
    return op.get_bind().dialect.name == "sqlite"


def _change_membership_constraint(upgrade: bool) -> None:
    expression = (
        "role IN ('owner','member')"
        if upgrade
        else "role IN ('owner','admin','editor','viewer')"
    )
    constraint_name = op.f(NEW_ROLE_CONSTRAINT)
    if _is_sqlite():
        with op.batch_alter_table("memberships", recreate="always") as batch:
            batch.drop_constraint(op.f(OLD_ROLE_CONSTRAINT), type_="check")
            batch.create_check_constraint(constraint_name, expression)
    else:
        op.drop_constraint(op.f(OLD_ROLE_CONSTRAINT), "memberships", type_="check")
        op.create_check_constraint(constraint_name, "memberships", expression)


def upgrade() -> None:
    bind = op.get_bind()

    # Preserve the old owner relationship before removing restaurants.owner_id.
    bind.execute(
        sa.text(
            """
            INSERT INTO memberships (restaurant_id, user_id, role)
            SELECT r.id, r.owner_id, 'owner'
            FROM restaurants AS r
            WHERE r.owner_id IS NOT NULL
              AND NOT EXISTS (
                  SELECT 1
                  FROM memberships AS m
                  WHERE m.restaurant_id = r.id
                    AND m.role = 'owner'
              )
            """
        )
    )
    bind.execute(
        sa.text("UPDATE memberships SET role = 'member' WHERE role <> 'owner'")
    )
    bind.execute(
        sa.text(
            """
            WITH ranked_owners AS (
                SELECT restaurant_id, user_id,
                       ROW_NUMBER() OVER (
                           PARTITION BY restaurant_id ORDER BY user_id
                       ) AS owner_number
                FROM memberships
                WHERE role = 'owner'
            )
            UPDATE memberships
            SET role = 'member'
            WHERE (restaurant_id, user_id) IN (
                SELECT restaurant_id, user_id
                FROM ranked_owners
                WHERE owner_number > 1
            )
            """
        )
    )

    _change_membership_constraint(upgrade=True)

    if not _is_sqlite():
        op.create_index(
            OWNER_INDEX,
            "memberships",
            ["restaurant_id"],
            unique=True,
            postgresql_where=sa.text("role = 'owner'"),
        )
    else:
        op.create_index(
            OWNER_INDEX,
            "memberships",
            ["restaurant_id"],
            unique=True,
            sqlite_where=sa.text("role = 'owner'"),
        )

    if not _is_sqlite():
        op.drop_index(RESTAURANT_OWNER_INDEX, table_name="restaurants")
        op.drop_column("restaurants", "owner_id")
        op.add_column(
            "users",
            sa.Column("is_platform_admin", sa.Boolean(), server_default=sa.false(), nullable=False),
        )
    else:
        # Drop the index first. SQLite batch mode would otherwise recreate it
        # after owner_id is gone.
        op.drop_index(RESTAURANT_OWNER_INDEX, table_name="restaurants")
        with op.batch_alter_table("restaurants", recreate="always") as batch:
            batch.drop_column("owner_id")
        with op.batch_alter_table("users", recreate="always") as batch:
            batch.add_column(
                sa.Column(
                    "is_platform_admin",
                    sa.Boolean(),
                    server_default=sa.false(),
                    nullable=False,
                )
            )

    # The initial migration already created ix_memberships_user_id. Keep it
    # and make the requirement explicit without creating a duplicate index.
    inspector = sa.inspect(bind)
    index_names = {index["name"] for index in inspector.get_indexes("memberships")}
    if MEMBERSHIP_USER_INDEX not in index_names:
        op.create_index(MEMBERSHIP_USER_INDEX, "memberships", ["user_id"])


def downgrade() -> None:
    bind = op.get_bind()

    if _is_sqlite():
        with op.batch_alter_table("restaurants", recreate="always") as batch:
            batch.add_column(sa.Column("owner_id", sa.Uuid(), nullable=True))
        op.create_index(RESTAURANT_OWNER_INDEX, "restaurants", ["owner_id"])
        with op.batch_alter_table("users", recreate="always") as batch:
            batch.drop_column("is_platform_admin")
    else:
        op.add_column("restaurants", sa.Column("owner_id", sa.Uuid(), nullable=True))
        op.create_foreign_key(
            "fk_restaurants_owner_id_users",
            "restaurants",
            "users",
            ["owner_id"],
            ["id"],
            ondelete="RESTRICT",
        )
        op.drop_column("users", "is_platform_admin")

    bind.execute(
        sa.text(
            """
            UPDATE restaurants AS r
            SET owner_id = (
                SELECT m.user_id
                FROM memberships AS m
                WHERE m.restaurant_id = r.id AND m.role = 'owner'
                LIMIT 1
            )
            """
        )
    )
    bind.execute(sa.text("UPDATE memberships SET role = 'viewer' WHERE role = 'member'"))

    op.drop_index(OWNER_INDEX, table_name="memberships")
    _change_membership_constraint(upgrade=False)

    if not _is_sqlite():
        op.create_index(RESTAURANT_OWNER_INDEX, "restaurants", ["owner_id"])
