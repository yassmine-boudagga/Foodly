"""A stand-in generator for tests and for a deployment with no API key."""

import io

from PIL import Image, ImageDraw, ImageFont, UnidentifiedImageError

from app.ai.images.port import GeneratedImage, ImageInput
from app.core.errors import InvalidImage

MODEL_NAME = "fake-demo"


def watermark(data: bytes) -> bytes:
    """Return a PNG copy with a DEMO band so nobody can mistake it for a real render."""
    try:
        with Image.open(io.BytesIO(data)) as source:
            source.load()
            image = source.convert("RGBA")
    except (UnidentifiedImageError, Image.DecompressionBombError, OSError) as exc:
        raise InvalidImage() from exc
    width, height = image.size
    overlay = Image.new("RGBA", image.size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)
    bar = max(1, height // 5)
    draw.rectangle((0, 0, width, bar), fill=(91, 70, 240, 230))
    if width >= 48 and bar >= 12:
        font = ImageFont.load_default(size=max(10, min(bar - 2, 28)))
        draw.text((4, 1), "DEMO", fill=(255, 255, 255, 255), font=font)
    composed = Image.alpha_composite(image, overlay).convert("RGB")
    buffer = io.BytesIO()
    composed.save(buffer, format="PNG")
    return buffer.getvalue()


class FakeImageGenerator:
    async def generate(
        self, *, prompt: str, images: list[ImageInput], aspect_ratio: str | None = None
    ) -> GeneratedImage:
        del prompt, aspect_ratio
        if not images:
            raise InvalidImage("A source photo is required.")
        data = watermark(images[0].data)
        return GeneratedImage(data=data, content_type="image/png", model=MODEL_NAME)
