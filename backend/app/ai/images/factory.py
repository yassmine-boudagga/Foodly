from functools import lru_cache

from app.ai.images.fake import FakeImageGenerator
from app.ai.images.openrouter import (
    OpenRouterImageAdapter,
    OpenRouterImagesApiAdapter,
    UnconfiguredImageGenerator,
)
from app.ai.images.port import ImageGenerator
from app.core.config import Settings, get_settings


def build_image_generator(settings: Settings) -> ImageGenerator:
    """Fake when no key is set. OpenRouter when the key and the model are both set.

    IMAGE_API picks the OpenRouter endpoint: ``images`` (default, every image model)
    or ``chat`` (chat completions with image output).
    """
    key = settings.openrouter_api_key.get_secret_value().strip()
    if not key:
        return FakeImageGenerator()
    model = settings.image_model.strip()
    if not model:
        return UnconfiguredImageGenerator("Set IMAGE_MODEL to a model that can output images.")
    common = {
        "api_key": key,
        "model": model,
        "base_url": settings.openrouter_base_url,
        "timeout": settings.openrouter_timeout_seconds,
    }
    if settings.image_api == "chat":
        return OpenRouterImageAdapter(**common)
    return OpenRouterImagesApiAdapter(
        aspect_ratio=settings.image_aspect_ratio.strip() or None,
        quality=settings.image_quality.strip() or None,
        output_format=settings.image_output_format.strip() or None,
        **common,
    )


@lru_cache
def get_image_generator() -> ImageGenerator:
    """The process-wide provider. Tests override this dependency."""
    return build_image_generator(get_settings())
