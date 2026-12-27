import uuid
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Form, Response, UploadFile, status

from app.modules.assets.dependencies import get_asset_service
from app.modules.assets.schemas import AssetOut
from app.modules.assets.service import AssetService
from app.modules.auth.dependencies import get_current_user
from app.modules.auth.models import User
from app.modules.restaurants.dependencies import RestaurantContext, get_restaurant_ctx

router = APIRouter(prefix="/restaurants/{restaurant_id}/assets", tags=["assets"])


def _out(service: AssetService, asset) -> AssetOut:
    return AssetOut.from_asset(asset, service.url_for(asset))


@router.get("/", response_model=list[AssetOut])
async def list_assets(
    ctx: RestaurantContext = Depends(get_restaurant_ctx),
    service: AssetService = Depends(get_asset_service),
):
    assets = await service.list_for_restaurant(ctx)
    return [_out(service, asset) for asset in assets]


@router.post("/", response_model=AssetOut, status_code=status.HTTP_201_CREATED)
async def upload_asset(
    file: UploadFile,
    kind: Annotated[Literal["original", "reference"], Form()] = "original",
    ctx: RestaurantContext = Depends(get_restaurant_ctx),
    user: User = Depends(get_current_user),
    service: AssetService = Depends(get_asset_service),
):
    asset = await service.upload(
        ctx, user, read=file.read, declared_type=file.content_type, kind=kind
    )
    return _out(service, asset)


@router.get("/{asset_id}", response_model=AssetOut)
async def get_asset(
    asset_id: uuid.UUID,
    ctx: RestaurantContext = Depends(get_restaurant_ctx),
    service: AssetService = Depends(get_asset_service),
):
    asset = await service.get(ctx, asset_id)
    return _out(service, asset)


@router.get("/{asset_id}/content")
async def get_asset_content(
    asset_id: uuid.UUID,
    ctx: RestaurantContext = Depends(get_restaurant_ctx),
    service: AssetService = Depends(get_asset_service),
):
    asset, data = await service.read_bytes(ctx, asset_id)
    return Response(content=data, media_type=asset.content_type)


@router.delete("/{asset_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_asset(
    asset_id: uuid.UUID,
    ctx: RestaurantContext = Depends(get_restaurant_ctx),
    user: User = Depends(get_current_user),
    service: AssetService = Depends(get_asset_service),
):
    await service.delete(ctx, user, asset_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
