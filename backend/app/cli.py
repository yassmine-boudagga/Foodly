"""Management commands.

    python -m app.cli make-admin owner@restaurant.com

The command reads the same settings as the API (``backend/.env``). It does not
create a password and it does not accept one.
"""

import argparse
import asyncio
import sys

from sqlalchemy import select

from app.core.db import get_session_factory
from app.modules.auth.models import User


async def make_admin(email: str) -> None:
    normalized = email.strip().lower()
    async with get_session_factory()() as session:
        user = await session.scalar(select(User).where(User.email == normalized))
        if user is None:
            raise SystemExit(f"No user found for {email}.")
        user.is_platform_admin = True
        await session.commit()
        print(f"Platform admin enabled for {user.email}.")


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(prog="python -m app.cli")
    sub = parser.add_subparsers(dest="command", required=True)
    admin = sub.add_parser("make-admin", help="Grant platform admin to an existing user")
    admin.add_argument("email")
    args = parser.parse_args(argv)
    if args.command == "make-admin":
        asyncio.run(make_admin(args.email))


if __name__ == "__main__":
    main(sys.argv[1:])
