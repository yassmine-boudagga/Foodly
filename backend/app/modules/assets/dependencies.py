from fastapi import Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.db import get_session
from app.modules.assets.service import AssetService
from app.storage.dependencies import get_storage
from app.storage.port import StoragePort


def get_asset_service(
    session: AsyncSession = Depends(get_session),
    storage: StoragePort = Depends(get_storage),
) -> AssetService:
    return AssetService(session, storage)
