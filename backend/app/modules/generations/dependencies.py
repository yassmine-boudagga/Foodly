from fastapi import Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.images.factory import get_image_generator
from app.ai.images.port import ImageGenerator
from app.core.db import get_session
from app.modules.generations.service import GenerationService
from app.storage.dependencies import get_storage
from app.storage.port import StoragePort


def get_generation_service(
    session: AsyncSession = Depends(get_session),
    storage: StoragePort = Depends(get_storage),
    images: ImageGenerator = Depends(get_image_generator),
) -> GenerationService:
    return GenerationService(session, storage, images)
