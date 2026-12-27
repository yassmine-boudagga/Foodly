import asyncio
import sys

from sqlalchemy import select

from app.core.db import get_session_factory
from app.modules.auth.models import User


async def make_admin(email: str) -> None:
    async with get_session_factory()() as session:
        user = await session.scalar(select(User).where(User.email == email.strip().lower()))
        if user is None:
            raise SystemExit(f"No user found for {email}.")
        user.is_platform_admin = True
        await session.commit()
        print(f"Platform admin enabled for {user.email}.")


def main() -> None:
    if len(sys.argv) != 2:
        raise SystemExit("Usage: python -m scripts.make_admin user@email.com")
    asyncio.run(make_admin(sys.argv[1]))


if __name__ == "__main__":
    main()
