import uuid
from datetime import datetime

from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.notifications.models import Notification


class NotificationRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def add(self, notification: Notification) -> Notification:
        self.session.add(notification)
        await self.session.flush()
        return notification

    async def list_for_user(
        self, user_id: uuid.UUID, *, limit: int, offset: int
    ) -> tuple[list[Notification], int]:
        rows = await self.session.scalars(
            select(Notification)
            .where(Notification.recipient_id == user_id)
            .order_by(Notification.created_at.desc(), Notification.id.desc())
            .limit(limit)
            .offset(offset)
        )
        total = await self.session.scalar(
            select(func.count())
            .select_from(Notification)
            .where(Notification.recipient_id == user_id)
        )
        return list(rows), int(total or 0)

    async def unread_count(self, user_id: uuid.UUID) -> int:
        count = await self.session.scalar(
            select(func.count())
            .select_from(Notification)
            .where(
                Notification.recipient_id == user_id,
                Notification.read_at.is_(None),
            )
        )
        return int(count or 0)

    async def get_for_user(
        self, user_id: uuid.UUID, notification_id: uuid.UUID
    ) -> Notification | None:
        return await self.session.scalar(
            select(Notification).where(
                Notification.id == notification_id,
                Notification.recipient_id == user_id,
            )
        )

    async def mark_all_as_read(self, user_id: uuid.UUID, now: datetime) -> int:
        result = await self.session.execute(
            update(Notification)
            .where(
                Notification.recipient_id == user_id,
                Notification.read_at.is_(None),
            )
            .values(read_at=now)
        )
        return result.rowcount or 0
