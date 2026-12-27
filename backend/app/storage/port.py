from pathlib import PurePosixPath
from typing import Protocol


class StorageError(Exception):
    """An object could not be stored, or the key is not safe."""


class StorageNotFound(StorageError):
    def __init__(self, key: str) -> None:
        self.key = key
        super().__init__(f"Object not found: {key}")


def normalize_key(key: str) -> str:
    """Reject absolute paths and '..' so a key cannot escape the bucket or root."""
    if not key or "\\" in key or key.startswith("/"):
        raise StorageError("Invalid object key.")
    parts = PurePosixPath(key).parts
    if not parts or any(part in {".", ".."} for part in parts):
        raise StorageError("Invalid object key.")
    return "/".join(parts)


class StoragePort(Protocol):
    """Where photo bytes live. Business code depends on this, not on S3 or the disk."""

    async def put(self, key: str, data: bytes, *, content_type: str) -> None:
        """Store bytes at key, replacing anything already there."""
        ...

    async def get(self, key: str) -> bytes:
        """Return the bytes stored at key."""
        ...

    async def delete(self, key: str) -> None:
        """Remove the object. Missing keys are not an error."""
        ...

    def signed_url(self, key: str, *, expires_in: int = 3600) -> str | None:
        """A temporary GET URL, or None when the API serves the bytes itself."""
        ...
