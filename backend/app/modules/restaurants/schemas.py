import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.modules.restaurants.models import MembershipRole


def _trim_optional(value: str | None) -> str | None:
    if value is None:
        return None
    return value.strip() or None


class RestaurantCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    address: str | None = Field(default=None, max_length=255)
    phone: str | None = Field(default=None, max_length=30)

    @field_validator("name")
    @classmethod
    def trim_name(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Name must not be empty.")
        return value

    @field_validator("address", "phone")
    @classmethod
    def trim_optional_fields(cls, value: str | None) -> str | None:
        return _trim_optional(value)


class RestaurantUpdate(BaseModel):
    name: str | None = Field(default=None, max_length=120)
    address: str | None = Field(default=None, max_length=255)
    phone: str | None = Field(default=None, max_length=30)

    @field_validator("name")
    @classmethod
    def trim_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip()
        if not value:
            raise ValueError("Name must not be empty.")
        return value

    @field_validator("address", "phone")
    @classmethod
    def trim_optional_fields(cls, value: str | None) -> str | None:
        return _trim_optional(value)


class RestaurantLogoUpdate(BaseModel):
    asset_id: uuid.UUID | None


class RestaurantOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    address: str | None
    phone: str | None
    status: str
    logo_asset_id: uuid.UUID | None
    my_role: Literal["owner", "member"]

    @classmethod
    def from_row(cls, restaurant, role: str) -> "RestaurantOut":
        return cls(
            id=restaurant.id,
            name=restaurant.name,
            address=restaurant.address,
            phone=restaurant.phone,
            status=restaurant.status,
            logo_asset_id=restaurant.logo_asset_id,
            my_role=MembershipRole(role).value,
        )


class JoinCodeCreate(BaseModel):
    expires_in_minutes: int = Field(default=5, ge=1, le=1440)


class JoinCodeOut(BaseModel):
    code: str
    expires_at: datetime


class JoinRequestCreate(BaseModel):
    code: str = Field(pattern=r"^[A-Z0-9]{3}-[A-Z0-9]{3}$")

    @field_validator("code", mode="before")
    @classmethod
    def normalize_code(cls, value: object) -> object:
        if isinstance(value, str):
            return value.strip().upper()
        return value


class JoinRequestDecision(BaseModel):
    decision: Literal["approve", "reject"]


class OwnershipTransfer(BaseModel):
    new_owner_user_id: uuid.UUID


class TeamMemberOut(BaseModel):
    user_id: uuid.UUID
    full_name: str | None
    email: str
    role: Literal["owner", "member"]
    joined_at: datetime


class TeamJoinRequestOut(BaseModel):
    id: uuid.UUID
    restaurant_id: uuid.UUID
    restaurant_name: str
    user_id: uuid.UUID
    full_name: str | None
    email: str
    status: Literal["pending", "accepted", "rejected"]
    requested_at: datetime


class RestaurantTeamOut(BaseModel):
    members: list[TeamMemberOut]
    pending_requests: list[TeamJoinRequestOut]
    join_code_expires_at: datetime | None
