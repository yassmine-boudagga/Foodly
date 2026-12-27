import uuid

from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.activity.models import ActivityLog


def record_activity(
    session: AsyncSession,
    *,
    action: str,
    target_type: str,
    target_id: object,
    actor_user_id: uuid.UUID | None = None,
    restaurant_id: uuid.UUID | None = None,
    details: dict | None = None,
) -> ActivityLog:
    """Add a log row to the current transaction. The caller commits."""
    entry = ActivityLog(
        actor_user_id=actor_user_id,
        restaurant_id=restaurant_id,
        action=action,
        target_type=target_type,
        target_id=None if target_id is None else str(target_id),
        details=details or {},
    )
    session.add(entry)
    return entry
