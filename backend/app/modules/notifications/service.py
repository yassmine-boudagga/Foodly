import uuid
from datetime import datetime, timezone

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import NotificationNotFound
from app.modules.notifications.hub import notification_hub
from app.modules.notifications.models import Notification
from app.modules.notifications.repository import NotificationRepository
from app.modules.notifications.schemas import NotificationListOut, NotificationOut


class NotificationService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        self.notifications = NotificationRepository(session)

    async def stage(
        self,
        *,
        recipient_id: uuid.UUID,
        type: str,
        restaurant_id: uuid.UUID | None,
        data: dict,
    ) -> dict:
        notification = Notification(
            recipient_id=recipient_id,
            type=type,
            restaurant_id=restaurant_id,
            data=data,
            created_at=datetime.now(timezone.utc),
        )
        await self.notifications.add(notification)
        return {
            "recipient_id": str(recipient_id),
            "notification": NotificationOut.model_validate(notification).model_dump(
                mode="json"
            ),
        }

    async def list_for_user(
        self, user_id: uuid.UUID, *, limit: int, offset: int
    ) -> NotificationListOut:
        rows, total = await self.notifications.list_for_user(
            user_id, limit=limit, offset=offset
        )
        return NotificationListOut(
            items=[NotificationOut.model_validate(row) for row in rows],
            total=total,
        )

    async def unread_count(self, user_id: uuid.UUID) -> int:
        return await self.notifications.unread_count(user_id)

    async def mark_as_read(
        self, user_id: uuid.UUID, notification_id: uuid.UUID
    ) -> NotificationOut:
        notification = await self.notifications.get_for_user(user_id, notification_id)
        if notification is None:
            raise NotificationNotFound()
        if notification.read_at is None:
            notification.read_at = datetime.now(timezone.utc)
            await self.session.commit()
        return NotificationOut.model_validate(notification)

    async def mark_all_as_read(self, user_id: uuid.UUID) -> int:
        updated = await self.notifications.mark_all_as_read(
            user_id, datetime.now(timezone.utc)
        )
        await self.session.commit()
        return updated


def publish_notification(event: dict) -> None:
    notification_hub.publish(uuid.UUID(event["recipient_id"]), event["notification"])
