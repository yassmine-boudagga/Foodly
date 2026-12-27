import asyncio
import json
import uuid
from collections.abc import AsyncIterator

import jwt
from fastapi import APIRouter, Depends, Header, Query, Request
from fastapi.responses import StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import security
from app.core.db import get_session, get_session_factory
from app.core.errors import InvalidToken
from app.modules.auth.dependencies import get_current_user
from app.modules.auth.models import User
from app.modules.auth.service import AuthService
from app.modules.notifications.hub import notification_hub
from app.modules.notifications.schemas import (
    MarkAllReadOut,
    NotificationListOut,
    NotificationOut,
    UnreadCountOut,
)
from app.modules.notifications.service import NotificationService

router = APIRouter(prefix="/notifications", tags=["notifications"])


def get_notification_service(
    session: AsyncSession = Depends(get_session),
) -> NotificationService:
    return NotificationService(session)


@router.get("/", response_model=NotificationListOut)
async def list_notifications(
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    user: User = Depends(get_current_user),
    service: NotificationService = Depends(get_notification_service),
):
    return await service.list_for_user(user.id, limit=limit, offset=offset)


@router.get("/unread-count", response_model=UnreadCountOut)
async def unread_count(
    user: User = Depends(get_current_user),
    service: NotificationService = Depends(get_notification_service),
):
    return UnreadCountOut(count=await service.unread_count(user.id))


@router.patch("/{notification_id}/read", response_model=NotificationOut)
async def mark_as_read(
    notification_id: uuid.UUID,
    user: User = Depends(get_current_user),
    service: NotificationService = Depends(get_notification_service),
):
    return await service.mark_as_read(user.id, notification_id)


@router.patch("/read-all", response_model=MarkAllReadOut)
async def mark_all_as_read(
    user: User = Depends(get_current_user),
    service: NotificationService = Depends(get_notification_service),
):
    return MarkAllReadOut(updated=await service.mark_all_as_read(user.id))


async def _stream_user_id(authorization: str | None) -> uuid.UUID:
    scheme, _, token = (authorization or "").partition(" ")
    if scheme.lower() != "bearer" or not token:
        raise InvalidToken("Missing credentials.")
    try:
        user_id = security.decode_access_token(token)
    except (jwt.PyJWTError, ValueError):
        raise InvalidToken() from None

    async with get_session_factory()() as session:
        user = await AuthService(session).get_active_user(user_id)
        return user.id


async def _notification_events(
    user_id: uuid.UUID, request: Request
) -> AsyncIterator[str]:
    queue = notification_hub.subscribe(user_id)
    try:
        yield ": connected\n\n"
        while not await request.is_disconnected():
            try:
                message = await asyncio.wait_for(queue.get(), timeout=20)
            except TimeoutError:
                yield ": heartbeat\n\n"
                continue
            event = message["event"]
            if event == "refresh":
                yield "event: refresh\ndata: {}\n\n"
            else:
                data = json.dumps(message["data"], separators=(",", ":"))
                yield f"event: notification\ndata: {data}\n\n"
    finally:
        notification_hub.unsubscribe(user_id, queue)


@router.get("/stream")
async def stream_notifications(
    request: Request,
    authorization: str | None = Header(default=None),
):
    user_id = await _stream_user_id(authorization)
    return StreamingResponse(
        _notification_events(user_id, request),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
