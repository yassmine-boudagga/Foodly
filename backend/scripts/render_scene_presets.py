"""Draw the placeholder preset PNGs.

Run from the backend directory: ``python -m scripts.render_scene_presets``.
The pictures are original Pillow drawings, not third-party assets.
"""

from PIL import Image, ImageDraw, ImageFont

from app.ai.presets.catalog import IMAGE_DIR, PRESETS, ScenePreset

WIDTH = 640
HEIGHT = 400


def _font(size: int) -> ImageFont.ImageFont:
    return ImageFont.load_default(size=size)


def _fit(draw: ImageDraw.ImageDraw, label: str, max_width: int) -> ImageFont.ImageFont:
    size = 36
    font = _font(size)
    while size > 16:
        bbox = draw.textbbox((0, 0), label, font=font)
        if bbox[2] - bbox[0] <= max_width:
            return font
        size -= 2
        font = _font(size)
    return font


def _luminance(color: tuple[int, int, int]) -> float:
    red, green, blue = color
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue


def render(preset: ScenePreset) -> Image.Image:
    image = Image.new("RGB", (WIDTH, HEIGHT), preset.swatch)
    draw = ImageDraw.Draw(image)
    accent = tuple(min(255, channel + 40) for channel in preset.swatch)
    if preset.category == "vessel":
        draw.ellipse((170, 70, 470, 300), fill=accent, outline=(255, 255, 255))
    elif preset.category == "table":
        draw.rectangle((0, 230, WIDTH, HEIGHT), fill=accent)
    elif preset.category == "place":
        draw.rectangle((0, 0, WIDTH, 180), fill=tuple(max(0, channel - 30) for channel in preset.swatch))
        draw.line((0, 180, WIDTH, 180), fill=accent, width=6)
    elif preset.category == "premium_place":
        draw.polygon([(0, HEIGHT), (WIDTH, 80), (WIDTH, HEIGHT)], fill=accent)
    else:
        draw.rectangle((48, 48, WIDTH - 48, HEIGHT - 120), outline=accent, width=8)
    ink = (255, 255, 255) if _luminance(preset.swatch) < 160 else (28, 34, 51)
    font = _fit(draw, preset.label, WIDTH - 64)
    draw.text((32, HEIGHT - 78), preset.label, fill=ink, font=font)
    return image


def main() -> None:
    IMAGE_DIR.mkdir(parents=True, exist_ok=True)
    for preset in PRESETS:
        render(preset).save(IMAGE_DIR / f"{preset.id}.png", format="PNG")
    print(f"Wrote {len(PRESETS)} presets to {IMAGE_DIR}")


if __name__ == "__main__":
    main()
