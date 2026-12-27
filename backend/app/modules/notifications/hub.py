import asyncio
import uuid
from collections import defaultdict


class NotificationHub:
    """In-process SSE fan-out; durable notification rows remain the source of truth."""

    def __init__(self) -> None:
        self._subscribers: dict[uuid.UUID, set[asyncio.Queue]] = defaultdict(set)

    def subscribe(self, user_id: uuid.UUID) -> asyncio.Queue:
        queue = asyncio.Queue(maxsize=32)
        self._subscribers[user_id].add(queue)
        return queue

    def unsubscribe(self, user_id: uuid.UUID, queue: asyncio.Queue) -> None:
        subscribers = self._subscribers.get(user_id)
        if subscribers is None:
            return
        subscribers.discard(queue)
        if not subscribers:
            self._subscribers.pop(user_id, None)

    def publish(self, user_id: uuid.UUID, notification: dict) -> None:
        for queue in tuple(self._subscribers.get(user_id, ())):
            if queue.full():
                while not queue.empty():
                    queue.get_nowait()
                queue.put_nowait({"event": "refresh"})
            else:
                queue.put_nowait({"event": "notification", "data": notification})


notification_hub = NotificationHub()
