import asyncio
import uuid
from datetime import datetime, timedelta, timezone

from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import security
from app.core.config import get_settings
from app.core.errors import (
    AccountSuspended,
    EmailAlreadyRegistered,
    InvalidCredentials,
    InvalidCurrentPassword,
    InvalidToken,
)
from app.modules.activity.service import record_activity
from app.modules.auth.models import RefreshToken, User
from app.modules.auth.repository import RefreshTokenRepository, UserRepository
from app.modules.auth.schemas import TokenPair


def normalize_email(email: str) -> str:
    return email.strip().lower()


class AuthService:
    """Business rules for sign up, sign in, token rotation and sign out.

    The service owns the transaction: it commits when a use case succeeds.
    """

    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        self.users = UserRepository(session)
        self.tokens = RefreshTokenRepository(session)

    # ---------- use cases ----------

    async def get_active_user(self, user_id: uuid.UUID) -> User:
        user = await self.users.get_by_id(user_id)
        if user is None:
            raise InvalidToken()
        if user.status != "active":
            raise AccountSuspended()
        return user

    async def register(
        self, *, email: str, password: str, full_name: str | None,
        user_agent: str | None, ip: str | None,
    ) -> tuple[User, TokenPair]:
        email = normalize_email(email)
        if await self.users.get_by_email(email):
            raise EmailAlreadyRegistered()

        # Argon2 is CPU-heavy: keep it off the event loop.
        password_hash = await asyncio.to_thread(security.hash_password, password)
        user = User(email=email, password_hash=password_hash, full_name=full_name)
        try:
            await self.users.add(user)
        except IntegrityError:  # two sign-ups with the same email at the same time
            await self.session.rollback()
            raise EmailAlreadyRegistered() from None

        pair = await self._issue_tokens(user, family_id=uuid.uuid4(), user_agent=user_agent, ip=ip)
        record_activity(
            self.session,
            actor_user_id=user.id,
            action="user.signup",
            target_type="user",
            target_id=user.id,
        )
        await self.session.commit()
        return user, pair

    async def login(
        self, *, email: str, password: str, user_agent: str | None, ip: str | None,
    ) -> tuple[User, TokenPair]:
        user = await self.users.get_by_email(normalize_email(email))
        if user is None:
            await asyncio.to_thread(security.burn_password_check, password)
            raise InvalidCredentials()

        ok = await asyncio.to_thread(security.verify_password, user.password_hash, password)
        if not ok:
            raise InvalidCredentials()
        if user.status != "active":
            raise AccountSuspended()

        if security.password_needs_rehash(user.password_hash):
            user.password_hash = await asyncio.to_thread(security.hash_password, password)
        user.last_login_at = datetime.now(timezone.utc)

        pair = await self._issue_tokens(user, family_id=uuid.uuid4(), user_agent=user_agent, ip=ip)
        record_activity(
            self.session,
            actor_user_id=user.id,
            action="user.login",
            target_type="user",
            target_id=user.id,
        )
        await self.session.commit()
        return user, pair

    async def refresh(
        self, *, refresh_token: str, user_agent: str | None, ip: str | None,
    ) -> TokenPair:
        now = datetime.now(timezone.utc)
        row = await self.tokens.get_by_hash_for_update(security.hash_refresh_token(refresh_token))
        if row is None:
            raise InvalidToken()

        if row.revoked_at is not None:
            # An already-used token came back: treat the whole session as stolen.
            await self.tokens.revoke_family(row.family_id, now)
            await self.session.commit()
            raise InvalidToken()

        if _aware(row.expires_at) <= now:
            raise InvalidToken()

        user = await self.users.get_by_id(row.user_id)
        if user is None:
            raise InvalidToken()
        if user.status != "active":
            raise AccountSuspended()

        pair, new_row = await self._create_token_pair(
            user, family_id=row.family_id, user_agent=user_agent, ip=ip
        )
        row.revoked_at = now
        row.replaced_by_id = new_row.id
        await self.session.commit()
        return pair

    async def logout(self, *, refresh_token: str) -> None:
        """Ends this login session. Unknown tokens are ignored (idempotent)."""
        row = await self.tokens.get_by_hash_for_update(security.hash_refresh_token(refresh_token))
        if row is not None:
            await self.tokens.revoke_family(row.family_id, datetime.now(timezone.utc))
            await self.session.commit()

    async def update_profile(self, user: User, *, full_name: str | None) -> User:
        user.full_name = full_name
        await self.session.commit()
        return user

    async def change_password(
        self,
        user: User,
        *,
        current_password: str,
        new_password: str,
        refresh_token: str,
    ) -> None:
        if not await asyncio.to_thread(
            security.verify_password, user.password_hash, current_password
        ):
            raise InvalidCurrentPassword()

        now = datetime.now(timezone.utc)
        row = await self.tokens.get_by_hash_for_update(
            security.hash_refresh_token(refresh_token)
        )
        if (
            row is None
            or row.user_id != user.id
            or row.revoked_at is not None
            or _aware(row.expires_at) <= now
        ):
            raise InvalidToken()

        user.password_hash = await asyncio.to_thread(security.hash_password, new_password)
        await self.tokens.revoke_user_families_except(user.id, row.family_id, now)
        await self.session.commit()

    # ---------- helpers ----------

    async def _issue_tokens(
        self, user: User, *, family_id: uuid.UUID, user_agent: str | None, ip: str | None,
    ) -> TokenPair:
        pair, _ = await self._create_token_pair(
            user, family_id=family_id, user_agent=user_agent, ip=ip
        )
        return pair

    async def _create_token_pair(
        self, user: User, *, family_id: uuid.UUID, user_agent: str | None, ip: str | None,
    ) -> tuple[TokenPair, RefreshToken]:
        s = get_settings()
        access, expires_in = security.create_access_token(user.id)
        raw_refresh = security.generate_refresh_token()
        row = RefreshToken(
            user_id=user.id,
            family_id=family_id,
            token_hash=security.hash_refresh_token(raw_refresh),
            expires_at=datetime.now(timezone.utc) + timedelta(days=s.refresh_token_days),
            user_agent=(user_agent or "")[:255] or None,
            ip=ip,
        )
        await self.tokens.add(row)
        return TokenPair(access_token=access, refresh_token=raw_refresh, expires_in=expires_in), row


def _aware(dt: datetime) -> datetime:
    """SQLite returns naive datetimes; PostgreSQL returns aware ones."""
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
