import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator

from app.ai.prompts.sanitize import USER_TEXT_LIMIT
from app.modules.generations.models import Generation


def _blank(value: str | None) -> str | None:
    if value is None:
        return None
    return value.strip() or None


class ReferenceSelection(BaseModel):
    background: str | None = Field(default=None, max_length=80)
    vessel: str | None = Field(default=None, max_length=80)
    table: str | None = Field(default=None, max_length=80)
    place: str | None = Field(default=None, max_length=80)
    premium_place: str | None = Field(default=None, max_length=80)

    @field_validator("background", "vessel", "table", "place", "premium_place")
    @classmethod
    def trim(cls, value: str | None) -> str | None:
        return _blank(value)


class OverlaySelection(BaseModel):
    """What the design modes write on the image, edited for this visual only.

    A field left out or blank is not written. With every field blank and
    ``include_logo`` false, the result is a clean image with no text and no logo.
    The promo message and the call to action stay top-level fields of the request.
    """

    restaurant_name: str | None = Field(default=None, max_length=120)
    address: str | None = Field(default=None, max_length=200)
    phone: str | None = Field(default=None, max_length=40)
    include_logo: bool = False

    @field_validator("restaurant_name", "address", "phone")
    @classmethod
    def trim(cls, value: str | None) -> str | None:
        return _blank(value)


class GenerationCreate(BaseModel):
    asset_id: uuid.UUID
    mode: Literal["enhancer", "custom", "premium"]
    # original keeps the photo shape; story 9:16, square 1:1, landscape 16:9.
    # Omitted: original for Enhancer, square for the design modes.
    image_format: Literal["original", "story", "square", "landscape"] | None = None
    promo_message: str | None = Field(default=None, max_length=160)
    cta: str | None = Field(default=None, max_length=80)
    user_prompt: str | None = Field(default=None, max_length=USER_TEXT_LIMIT)
    premium_description: str | None = Field(default=None, max_length=USER_TEXT_LIMIT)
    references: ReferenceSelection | None = None
    # Text and logo written on the image, in any mode. Sent: exactly what it lists,
    # possibly nothing. Omitted: Enhancer writes nothing; Custom and Premium use the
    # restaurant's name, address, phone and logo (the behaviour of older clients).
    overlay: OverlaySelection | None = None

    @field_validator("promo_message", "cta", "user_prompt", "premium_description")
    @classmethod
    def trim_text(cls, value: str | None) -> str | None:
        return _blank(value)


class GenerationShareUpdate(BaseModel):
    is_public: bool


class GenerationOut(BaseModel):
    id: uuid.UUID
    restaurant_id: uuid.UUID
    user_id: uuid.UUID
    source_asset_id: uuid.UUID
    mode: str
    image_format: str | None
    status: str
    prompt: str
    user_prompt: str | None
    premium_description: str | None
    references: dict
    result_asset_id: uuid.UUID | None
    result_url: str | None
    share_token: str | None
    model: str
    cost_credits: int
    error: str | None
    created_at: datetime

    @classmethod
    def from_row(cls, generation: Generation, result_url: str | None) -> "GenerationOut":
        return cls(
            id=generation.id,
            restaurant_id=generation.restaurant_id,
            user_id=generation.user_id,
            source_asset_id=generation.source_asset_id,
            mode=generation.mode,
            image_format=generation.image_format,
            status=generation.status,
            prompt=generation.prompt,
            user_prompt=generation.user_prompt,
            premium_description=generation.premium_description,
            references=generation.references or {},
            result_asset_id=generation.result_asset_id,
            result_url=result_url,
            share_token=generation.share_token,
            model=generation.model,
            cost_credits=generation.cost_credits,
            error=generation.error,
            created_at=generation.created_at,
        )
