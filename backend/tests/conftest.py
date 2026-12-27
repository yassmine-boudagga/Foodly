import asyncio
import os
from pathlib import Path

# Must be set before the app is imported. Point TEST_DATABASE_URL at a throwaway
# PostgreSQL database for the most realistic run; SQLite is the zero-setup default.
BACKEND_ROOT = Path(__file__).resolve().parents[1]
DEFAULT_DATABASE = BACKEND_ROOT / "test.db"
os.environ["DATABASE_URL"] = os.getenv(
    "TEST_DATABASE_URL", f"sqlite+aiosqlite:///{DEFAULT_DATABASE}"
)
os.environ.setdefault("JWT_SECRET", "test-secret-test-secret-test-secret-123")
os.environ["ENV"] = "dev"
# Tests must not call OpenRouter, even if the developer shell has a key.
os.environ["OPENROUTER_API_KEY"] = ""
os.environ["IMAGE_MODEL"] = ""
# Tests assert the default prices and image options, whatever the developer's .env says.
os.environ["CREDITS_PER_GENERATION"] = "1"
os.environ["CREDITS_PER_PREMIUM_GENERATION"] = "2"
os.environ["SIGNUP_FREE_CREDITS"] = "5"
os.environ["IMAGE_API"] = "images"
os.environ["IMAGE_ASPECT_RATIO"] = "4:5"
os.environ["IMAGE_QUALITY"] = "high"
os.environ["IMAGE_OUTPUT_FORMAT"] = "png"

import pytest_asyncio
from alembic.command import upgrade
from alembic.config import Config
from httpx import ASGITransport, AsyncClient
from sqlalchemy import text

import app.db.registry
from app.core.db import get_engine
from app.db.base import Base
from app.main import app


def upgrade_to_head() -> None:
    """Apply committed migrations. Runs in a worker thread: Alembic calls asyncio.run."""
    upgrade(Config(str(BACKEND_ROOT / "alembic.ini")), "head")


@pytest_asyncio.fixture(autouse=True)
async def fresh_database():
    engine = get_engine()
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
        await conn.execute(text("DROP TABLE IF EXISTS alembic_version"))
    # Release SQLite before Alembic opens its own connection to the same file.
    await engine.dispose()
    await asyncio.to_thread(upgrade_to_head)
    yield
    await engine.dispose()


@pytest_asyncio.fixture
async def client():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c
