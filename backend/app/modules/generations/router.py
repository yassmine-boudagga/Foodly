import uuid

from fastapi import APIRouter, Depends, Response, status

from app.modules.auth.dependencies import get_current_user
from app.modules.auth.models import User
from app.modules.generations.dependencies import get_generation_service
from app.modules.generations.schemas import (
    GenerationCreate,
    GenerationOut,
    GenerationShareUpdate,
)
from app.modules.generations.service import GenerationService
from app.modules.restaurants.dependencies import RestaurantContext, get_restaurant_ctx

router = APIRouter(prefix="/restaurants/{restaurant_id}/generations", tags=["generations"])
public_router = APIRouter(prefix="/publications", tags=["public publications"])


@router.get("/", response_model=list[GenerationOut])
async def list_generations(
    ctx: RestaurantContext = Depends(get_restaurant_ctx),
    service: GenerationService = Depends(get_generation_service),
):
    return await service.list_for_restaurant(ctx)


@router.post("/", response_model=GenerationOut, status_code=status.HTTP_201_CREATED)
async def create_generation(
    body: GenerationCreate,
    ctx: RestaurantContext = Depends(get_restaurant_ctx),
    user: User = Depends(get_current_user),
    service: GenerationService = Depends(get_generation_service),
):
    return await service.create(ctx, user, body)


@router.get("/{generation_id}", response_model=GenerationOut)
async def get_generation(
    generation_id: uuid.UUID,
    ctx: RestaurantContext = Depends(get_restaurant_ctx),
    service: GenerationService = Depends(get_generation_service),
):
    return await service.get(ctx, generation_id)


@router.patch("/{generation_id}/share", response_model=GenerationOut)
async def set_generation_public(
    generation_id: uuid.UUID,
    body: GenerationShareUpdate,
    ctx: RestaurantContext = Depends(get_restaurant_ctx),
    user: User = Depends(get_current_user),
    service: GenerationService = Depends(get_generation_service),
):
    return await service.set_public(ctx, user, generation_id, body.is_public)


@router.delete("/{generation_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_generation(
    generation_id: uuid.UUID,
    ctx: RestaurantContext = Depends(get_restaurant_ctx),
    user: User = Depends(get_current_user),
    service: GenerationService = Depends(get_generation_service),
):
    await service.delete(ctx, user, generation_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@public_router.get("/{share_token}")
async def get_publication_image(
    share_token: str,
    service: GenerationService = Depends(get_generation_service),
):
    content_type, data = await service.read_public_image(share_token)
    return Response(
        content=data,
        media_type=content_type,
        headers={"Cache-Control": "no-store"},
    )
