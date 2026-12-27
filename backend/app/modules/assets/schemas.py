import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel

from app.modules.assets.models import Asset


class AssetOut(BaseModel):
    id: uuid.UUID
    restaurant_id: uuid.UUID
    uploaded_by: uuid.UUID
    kind: Literal["original", "generated", "reference"]
    content_type: str
    size_bytes: int
    width: int
    height: int
    url: str
    created_at: datetime

    @classmethod
    def from_asset(cls, asset: Asset, url: str) -> "AssetOut":
        return cls(
            id=asset.id,
            restaurant_id=asset.restaurant_id,
            uploaded_by=asset.uploaded_by,
            kind=asset.kind,
            content_type=asset.content_type,
            size_bytes=asset.size_bytes,
            width=asset.width,
            height=asset.height,
            url=url,
            created_at=asset.created_at,
        )
