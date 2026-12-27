"""Small wrappers around an ImageGenerator. They do not build the prompt."""

import logging
from collections.abc import Awaitable, Callable

from app.ai.images.port import GeneratedImage, ImageGenerator, ImageInput
from app.core.errors import ImageProviderError

logger = logging.getLogger("foodly.images")


class AuditingGenerator:
    """Log the call. The prompt text and the image bytes stay out of the log."""

    def __init__(self, inner: ImageGenerator) -> None:
        self.inner = inner

    async def generate(
        self, *, prompt: str, images: list[ImageInput], aspect_ratio: str | None = None
    ) -> GeneratedImage:
        roles = ",".join(image.role for image in images)
        logger.info(
            "image_generation_started images=%s roles=%s prompt_chars=%s",
            len(images),
            roles,
            len(prompt),
        )
        try:
            result = await self.inner.generate(
                prompt=prompt, images=images, aspect_ratio=aspect_ratio
            )
        except Exception as exc:
            if isinstance(exc, ImageProviderError):
                logger.warning(
                    "image_generation_failed reason=%s http_status=%s provider_message=%s",
                    exc.reason,
                    exc.provider_status or "unavailable",
                    exc.provider_message or exc.message,
                )
            else:
                logger.warning("image_generation_failed error=%s", type(exc).__name__)
            raise
        logger.info(
            "image_generation_succeeded model=%s bytes=%s",
            result.model,
            len(result.data),
        )
        return result


class CreditChargingGenerator:
    """Read the price, charge it, and hand a failure to the refund callback.

    ``price`` is called at generation time so an admin price change applies
    without a restart. ``charge`` persists the debit before the provider runs.
    ``on_failure`` refunds. Insufficient credits raised by ``charge`` are not
    treated as a provider failure.
    """

    def __init__(
        self,
        inner: ImageGenerator,
        *,
        price: Callable[[], Awaitable[int]],
        charge: Callable[[int], Awaitable[None]],
        on_failure: Callable[[Exception], Awaitable[None]],
    ) -> None:
        self.inner = inner
        self.price = price
        self.charge = charge
        self.on_failure = on_failure

    async def generate(
        self, *, prompt: str, images: list[ImageInput], aspect_ratio: str | None = None
    ) -> GeneratedImage:
        cost = await self.price()
        await self.charge(cost)
        try:
            return await self.inner.generate(
                prompt=prompt, images=images, aspect_ratio=aspect_ratio
            )
        except Exception as exc:
            await self.on_failure(exc)
            raise
