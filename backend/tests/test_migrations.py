from alembic.autogenerate import compare_metadata
from alembic.runtime.migration import MigrationContext
from sqlalchemy import text

from app.core.db import get_engine
from app.db.base import Base

HEAD_REVISION = "drop_unused_columns"


async def test_schema_comes_from_alembic_head():
    async with get_engine().connect() as conn:
        version = await conn.scalar(text("SELECT version_num FROM alembic_version"))
    assert version == HEAD_REVISION


async def test_models_match_migrations():
    def _diff(connection):
        context = MigrationContext.configure(connection, opts={"compare_type": True})
        return compare_metadata(context, Base.metadata)

    async with get_engine().connect() as conn:
        diff = await conn.run_sync(_diff)
    assert diff == []
