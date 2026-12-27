from functools import lru_cache
from typing import Literal

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    env: str = "dev"  # dev | staging | prod
    database_url: str
    jwt_secret: str = Field(min_length=32)
    jwt_algorithm: str = "HS256"
    jwt_issuer: str = "foodly"
    jwt_audience: str = "foodly-app"
    access_token_minutes: int = 15
    refresh_token_days: int = 30
    max_owned_restaurants: int = 3
    max_upload_bytes: int = 10 * 1024 * 1024
    cors_origins: list[str] = ["http://localhost:5173"]
    storage_backend: Literal["local", "s3"] = "local"
    storage_local_dir: str = ".data/storage"
    s3_endpoint_url: str | None = None
    s3_bucket: str = "foodly"
    s3_access_key: str = ""
    s3_secret_key: str = ""
    s3_region: str = "us-east-1"
    # Blank means "use the demo generator". A real call needs both the key and IMAGE_MODEL.
    openrouter_api_key: SecretStr = SecretStr("")
    image_model: str = ""
    openrouter_base_url: str = "https://openrouter.ai/api/v1"
    openrouter_timeout_seconds: float = 240
    # "images" = POST /api/v1/images (every image model, e.g. openai/gpt-image-2.6-sunburst).
    # "chat" = POST /api/v1/chat/completions (only models that also output text).
    image_api: Literal["images", "chat"] = "images"
    # Sent to /images only. Blank omits the field and lets the model decide.
    image_aspect_ratio: str = "4:5"
    image_quality: str = "high"
    image_output_format: str = "png"
    # Seeds for mode_pricing, and the fallback when a row is missing.
    credits_per_generation: int = Field(default=1, ge=0, le=100)
    credits_per_premium_generation: int = Field(default=2, ge=0, le=100)
    signup_free_credits: int = Field(default=5, ge=0)


@lru_cache
def get_settings() -> Settings:
    """Return the process-wide settings object."""
    return Settings()
