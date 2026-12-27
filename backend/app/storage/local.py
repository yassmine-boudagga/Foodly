import asyncio
from pathlib import Path

from app.storage.port import StorageError, StorageNotFound, normalize_key


class LocalStorage:
    """Filesystem adapter used in tests and when STORAGE_BACKEND=local."""

    def __init__(self, root: Path) -> None:
        self.root = root

    def _path(self, key: str) -> Path:
        relative = normalize_key(key)
        root = self.root.resolve()
        path = (root / relative).resolve()
        if not path.is_relative_to(root):
            raise StorageError("Invalid object key.")
        return path

    async def put(self, key: str, data: bytes, *, content_type: str) -> None:
        # Content type is part of the port because S3 stores it. The file is just bytes.
        del content_type
        path = self._path(key)
        path.parent.mkdir(parents=True, exist_ok=True)
        await asyncio.to_thread(path.write_bytes, data)

    async def get(self, key: str) -> bytes:
        path = self._path(key)
        if not path.is_file():
            raise StorageNotFound(key)
        return await asyncio.to_thread(path.read_bytes)

    async def delete(self, key: str) -> None:
        path = self._path(key)
        if path.is_file():
            await asyncio.to_thread(path.unlink)

    def signed_url(self, key: str, *, expires_in: int = 3600) -> str | None:
        del key, expires_in
        return None
