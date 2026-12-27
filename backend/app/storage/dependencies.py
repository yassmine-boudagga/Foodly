from functools import lru_cache
from pathlib import Path

from app.core.config import Settings, get_settings
from app.storage.local import LocalStorage
from app.storage.port import StoragePort
from app.storage.s3 import S3Storage


def build_storage(settings: Settings) -> StoragePort:
    """Return the adapter named by settings."""
    if settings.storage_backend == "s3":
        return S3Storage.from_settings(settings)
    return LocalStorage(Path(settings.storage_local_dir))


@lru_cache
def get_storage() -> StoragePort:
    """Return the process-wide storage adapter."""
    return build_storage(get_settings())
