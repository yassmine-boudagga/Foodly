"""OpenRouter image adapters.

Two OpenRouter APIs can produce an image:

* ``POST /api/v1/images`` (``OpenRouterImagesApiAdapter``). Every image model on
  OpenRouter serves it, including image-only models such as
  ``openai/gpt-image-2.6-sunburst``. Input photos go in ``input_references``,
  in the same order as the "Image 1, Image 2, ..." lines of the prompt.
* ``POST /api/v1/chat/completions`` with ``modalities`` (``OpenRouterImageAdapter``).
  Only models that also output text (Gemini image models, ``openai/gpt-5-image``)
  serve it.

``IMAGE_API`` picks one. The default is ``images``.
"""

import asyncio
import base64
import io
import logging
import re
from typing import Any

import httpx
from PIL import Image, ImageOps, UnidentifiedImageError

from app.ai.images.port import GeneratedImage, ImageInput
from app.core.errors import ImageProviderError, ImageProviderUnconfigured

logger = logging.getLogger("foodly.images")

# Photos above either limit are downscaled before upload. A phone photo in base64
# is about 1.33x its size, and several of them can exceed the request body limit.
MAX_INPUT_SIDE = 2048
MAX_INPUT_BYTES = 4 * 1024 * 1024
PROVIDER_MESSAGE_LIMIT = 300


# Ratios most OpenRouter image models accept on /images.
COMMON_ASPECT_RATIOS = ("1:1", "4:5", "5:4", "3:4", "4:3", "2:3", "3:2", "9:16", "16:9", "1:2", "2:1")


def closest_aspect_ratio(width: int | None, height: int | None) -> str | None:
    """The common ratio nearest to a photo's own shape, so Enhancer keeps the framing."""
    if not width or not height:
        return None
    target = width / height

    def distance(ratio: str) -> float:
        w, h = ratio.split(":")
        return abs(float(w) / float(h) - target)

    return min(COMMON_ASPECT_RATIOS, key=distance)


# --- input images -----------------------------------------------------------


def prepare_input_image(image: ImageInput) -> ImageInput:
    """Downscale a large photo and apply its EXIF rotation. Small images pass unchanged."""
    try:
        with Image.open(io.BytesIO(image.data)) as source:
            oversized = max(source.size) > MAX_INPUT_SIDE or len(image.data) > MAX_INPUT_BYTES
            rotated = source.getexif().get(0x0112, 1) not in (1, None)
            if not oversized and not rotated:
                return image
            source.load()
            picture = ImageOps.exif_transpose(source)
            picture.thumbnail((MAX_INPUT_SIDE, MAX_INPUT_SIDE), Image.Resampling.LANCZOS)
            buffer = io.BytesIO()
            if picture.mode in ("RGBA", "LA", "P"):
                picture.convert("RGBA").save(buffer, format="PNG", optimize=True)
                content_type = "image/png"
            else:
                picture.convert("RGB").save(buffer, format="JPEG", quality=90)
                content_type = "image/jpeg"
    except (UnidentifiedImageError, Image.DecompressionBombError, OSError):
        # Let the provider judge a file Pillow cannot read; uploads are validated already.
        return image
    return ImageInput(buffer.getvalue(), content_type, image.role)


async def prepare_input_images(images: list[ImageInput]) -> list[ImageInput]:
    return await asyncio.to_thread(lambda: [prepare_input_image(image) for image in images])


def to_data_url(image: ImageInput) -> str:
    encoded = base64.b64encode(image.data).decode("ascii")
    return f"data:{image.content_type};base64,{encoded}"


def _image_dimensions(image: ImageInput) -> str:
    try:
        with Image.open(io.BytesIO(image.data)) as picture:
            return f"{picture.width}x{picture.height}"
    except (UnidentifiedImageError, OSError):
        return "unknown"


# --- responses ----------------------------------------------------------------


def provider_message(response: httpx.Response) -> str | None:
    """The ``error.message`` OpenRouter sends, shortened, or None."""
    try:
        body = response.json()
    except ValueError:
        return None
    return _error_message(body)


def _error_message(body: Any) -> str | None:
    if not isinstance(body, dict):
        return None
    error = body.get("error")
    if isinstance(error, dict):
        message = error.get("message")
        if isinstance(message, str) and message.strip():
            return " ".join(message.split())[:PROVIDER_MESSAGE_LIMIT]
    if isinstance(error, str) and error.strip():
        return error.strip()[:PROVIDER_MESSAGE_LIMIT]
    return None


def _safe_provider_message(message: str | None) -> str | None:
    if not message:
        return None
    safe = re.sub(r"(?i)\bsk-[a-z0-9_-]+\b", "[redacted]", message)
    safe = re.sub(r"(?i)\bBearer\s+\S+", "Bearer [redacted]", safe)
    safe = re.sub(r"[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}", "[email]", safe)
    safe = re.sub(r"(?<!\w)\+?\d[\d\s().-]{6,}\d(?!\w)", "[phone]", safe)
    return " ".join(safe.split())[:PROVIDER_MESSAGE_LIMIT]


def _failure_reason(status: int, message: str | None) -> str:
    if status == 408:
        return "provider_timeout"
    if status == 429 or status >= 500:
        return "provider_unavailable"
    if message and re.search(
        r"\b(safety|moderation|policy|refus|blocked|violat)\b|"
        r"\b(?:invalid|unsupported|rejected) image\b|"
        r"\bimage (?:is )?(?:invalid|unsupported|rejected)\b",
        message,
        re.IGNORECASE,
    ):
        return "image_refused"
    return "provider_error"


def decode_data_url(url: str) -> tuple[bytes, str]:
    header, separator, data = url.partition(",")
    if not separator or not header.startswith("data:"):
        raise ImageProviderError("The image provider returned an unreadable image.")
    content_type = header[5:].split(";", 1)[0].strip() or "image/png"
    return _b64(data), content_type


def _b64(data: str) -> bytes:
    try:
        raw = base64.b64decode(data, validate=False)
    except (ValueError, TypeError) as exc:
        raise ImageProviderError("The image provider returned an unreadable image.") from exc
    if not raw:
        raise ImageProviderError("The image provider returned an empty image.")
    return raw


class _OpenRouterBase:
    endpoint = ""

    def __init__(
        self,
        *,
        api_key: str,
        model: str,
        base_url: str,
        timeout: float,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self.api_key = api_key
        self.model = model
        self.url = f"{base_url.rstrip('/')}/{self.endpoint}"
        self.timeout = httpx.Timeout(timeout, connect=10.0)
        self.transport = transport

    def _check_configured(self) -> None:
        if not self.api_key.strip():
            raise ImageProviderUnconfigured("Set OPENROUTER_API_KEY to generate images.")
        if not self.model.strip():
            raise ImageProviderUnconfigured(
                "Set IMAGE_MODEL to a model that can output images."
            )

    def _headers(self) -> dict[str, str]:
        return {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
            "HTTP-Referer": "http://localhost:5173",
            "X-Title": "Foodly",
        }

    async def _post(self, client: httpx.AsyncClient, payload: dict[str, Any]) -> dict[str, Any]:
        try:
            response = await client.post(self.url, json=payload, headers=self._headers())
        except httpx.TimeoutException as exc:
            raise ImageProviderError(
                reason="provider_timeout",
                provider_status="timeout",
                provider_message="Provider request timed out.",
            ) from exc
        except httpx.HTTPError as exc:
            raise ImageProviderError(
                reason="provider_unavailable",
                provider_status="unavailable",
                provider_message="The provider could not be reached.",
            ) from exc
        if response.status_code >= 400:
            message = _safe_provider_message(provider_message(response))
            raise ImageProviderError(
                reason=_failure_reason(response.status_code, message),
                provider_status=response.status_code,
                provider_message=message or "Provider returned an HTTP error.",
            )
        try:
            body = response.json()
        except ValueError as exc:
            raise ImageProviderError(
                provider_status=response.status_code,
                provider_message="Provider returned an unreadable response.",
            ) from exc
        if not isinstance(body, dict):
            raise ImageProviderError(
                provider_status=response.status_code,
                provider_message="Provider returned an unreadable response.",
            )
        # OpenRouter can answer 200 with an error object when the upstream fails mid-way.
        if body.get("error") and not body.get("data") and not body.get("choices"):
            message = _safe_provider_message(_error_message(body))
            raise ImageProviderError(
                reason=_failure_reason(response.status_code, message),
                provider_status=response.status_code,
                provider_message=message or "Provider returned an error.",
            )
        return body


# --- POST /images ---------------------------------------------------------------


def build_images_payload(
    *,
    model: str,
    prompt: str,
    images: list[ImageInput],
    aspect_ratio: str | None = None,
    quality: str | None = None,
    output_format: str | None = "png",
) -> dict[str, Any]:
    payload: dict[str, Any] = {
        "model": model,
        "prompt": prompt,
        "n": 1,
        "response_format": "b64_json",
    }
    if images:
        payload["input_references"] = [
            {"type": "image_url", "image_url": {"url": to_data_url(image)}} for image in images
        ]
    if aspect_ratio:
        payload["aspect_ratio"] = aspect_ratio
    if quality:
        payload["quality"] = quality
    if output_format:
        payload["output_format"] = output_format
    return payload


class OpenRouterImagesApiAdapter(_OpenRouterBase):
    """``POST /api/v1/images``: works with every OpenRouter image model."""

    endpoint = "images"

    def __init__(
        self,
        *,
        aspect_ratio: str | None = None,
        quality: str | None = None,
        output_format: str | None = "png",
        **kwargs: Any,
    ) -> None:
        super().__init__(**kwargs)
        self.aspect_ratio = aspect_ratio or None
        self.quality = quality or None
        self.output_format = output_format or None

    async def generate(
        self, *, prompt: str, images: list[ImageInput], aspect_ratio: str | None = None
    ) -> GeneratedImage:
        self._check_configured()
        prepared = await prepare_input_images(images)
        ratio = aspect_ratio or self.aspect_ratio
        image_summary = ",".join(
            f"{image.role}:{image.content_type}:{len(image.data)}B:{_image_dimensions(image)}"
            for image in prepared
        )
        logger.info(
            "openrouter_image_request model=%s aspect_ratio=%s quality=%s images=%s prompt_chars=%s",
            self.model,
            ratio or "default",
            self.quality or "default",
            image_summary or "none",
            len(prompt),
        )
        payload = build_images_payload(
            model=self.model,
            prompt=prompt,
            images=prepared,
            aspect_ratio=ratio,
            quality=self.quality,
            output_format=self.output_format,
        )
        async with httpx.AsyncClient(timeout=self.timeout, transport=self.transport) as client:
            body = await self._post(client, payload)
            try:
                raw, content_type = await self._first_image(client, body)
            except ImageProviderError as exc:
                if exc.provider_status is None:
                    exc.provider_status = 200
                    exc.provider_message = _safe_provider_message(exc.message)
                    exc.reason = _failure_reason(200, exc.provider_message)
                raise
        return GeneratedImage(data=raw, content_type=content_type, model=self.model)

    async def _first_image(
        self, client: httpx.AsyncClient, body: dict[str, Any]
    ) -> tuple[bytes, str]:
        items = body.get("data") or []
        for item in items:
            if not isinstance(item, dict):
                continue
            content_type = item.get("media_type") or f"image/{self.output_format or 'png'}"
            encoded = item.get("b64_json")
            if isinstance(encoded, str) and encoded:
                if encoded.startswith("data:"):
                    return decode_data_url(encoded)
                return _b64(encoded), content_type
            url = item.get("url")
            if isinstance(url, str) and url.startswith("data:"):
                return decode_data_url(url)
            if isinstance(url, str) and url.startswith("https://"):
                return await self._download(client, url, content_type)
        raise ImageProviderError("The image provider returned no image.")

    async def _download(
        self, client: httpx.AsyncClient, url: str, content_type: str
    ) -> tuple[bytes, str]:
        try:
            response = await client.get(url)
        except httpx.HTTPError as exc:
            raise ImageProviderError(
                reason="provider_unavailable",
                provider_status="unavailable",
                provider_message="The generated image could not be downloaded.",
            ) from exc
        if response.status_code >= 400 or not response.content:
            raise ImageProviderError(
                provider_status=response.status_code,
                provider_message="The generated image could not be downloaded.",
            )
        declared = response.headers.get("content-type", "").split(";", 1)[0].strip()
        return response.content, declared if declared.startswith("image/") else content_type


# --- POST /chat/completions ------------------------------------------------------


def build_chat_payload(*, model: str, prompt: str, images: list[ImageInput]) -> dict[str, Any]:
    content: list[dict[str, Any]] = [{"type": "text", "text": prompt}]
    for image in images:
        content.append({"type": "image_url", "image_url": {"url": to_data_url(image)}})
    return {
        "model": model,
        "messages": [{"role": "user", "content": content}],
        "modalities": ["image", "text"],
    }


def extract_image_data_url(payload: dict[str, Any]) -> str:
    choices = payload.get("choices") or []
    if not choices or not isinstance(choices[0], dict):
        raise ImageProviderError("The image provider returned no result.")
    message = choices[0].get("message") or {}
    if not isinstance(message, dict):
        raise ImageProviderError("The image provider returned no result.")
    for candidate in _candidates(message):
        if isinstance(candidate, str) and candidate.startswith("data:image/"):
            return candidate
    refusal = message.get("refusal") or message.get("content")
    if isinstance(refusal, str) and refusal.strip():
        text = " ".join(refusal.split())[:PROVIDER_MESSAGE_LIMIT]
        raise ImageProviderError(f"The image provider returned no image: {text}")
    raise ImageProviderError("The image provider returned no image.")


def _candidates(message: dict[str, Any]):
    for item in message.get("images") or []:
        url = _url_of(item)
        if url:
            yield url
    content = message.get("content")
    if isinstance(content, str):
        yield content
    elif isinstance(content, list):
        for part in content:
            url = _url_of(part)
            if url:
                yield url


def _url_of(part: Any) -> str | None:
    if isinstance(part, str):
        return part
    if not isinstance(part, dict):
        return None
    image_url = part.get("image_url")
    if isinstance(image_url, dict):
        url = image_url.get("url")
        return url if isinstance(url, str) else None
    if isinstance(image_url, str):
        return image_url
    url = part.get("url")
    if isinstance(url, str) and part.get("type") in {"image_url", "image", "output_image"}:
        return url
    return None


class OpenRouterImageAdapter(_OpenRouterBase):
    """``POST /api/v1/chat/completions`` with image output (models that also emit text)."""

    endpoint = "chat/completions"

    async def generate(
        self, *, prompt: str, images: list[ImageInput], aspect_ratio: str | None = None
    ) -> GeneratedImage:
        del aspect_ratio  # chat completions has no portable aspect-ratio field
        self._check_configured()
        prepared = await prepare_input_images(images)
        payload = build_chat_payload(model=self.model, prompt=prompt, images=prepared)
        image_summary = ",".join(
            f"{image.role}:{image.content_type}:{len(image.data)}B:{_image_dimensions(image)}"
            for image in prepared
        )
        logger.info(
            "openrouter_chat_request model=%s aspect_ratio=unsupported quality=unsupported "
            "images=%s prompt_chars=%s",
            self.model,
            image_summary or "none",
            len(prompt),
        )
        async with httpx.AsyncClient(timeout=self.timeout, transport=self.transport) as client:
            body = await self._post(client, payload)
        try:
            raw, content_type = decode_data_url(extract_image_data_url(body))
        except ImageProviderError as exc:
            exc.provider_status = 200
            exc.provider_message = _safe_provider_message(exc.message)
            exc.reason = _failure_reason(200, exc.provider_message)
            raise
        return GeneratedImage(data=raw, content_type=content_type, model=self.model)


class UnconfiguredImageGenerator:
    """Key is set, model is not. Fail clearly instead of calling the provider."""

    def __init__(self, message: str) -> None:
        self.message = message

    async def generate(
        self, *, prompt: str, images: list[ImageInput], aspect_ratio: str | None = None
    ) -> GeneratedImage:
        del prompt, images, aspect_ratio
        raise ImageProviderUnconfigured(self.message)
