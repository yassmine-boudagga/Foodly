"""Output formats the owner can pick, and the layout instructions each one adds to the prompt.

``original`` keeps the photo's own shape (closest supported ratio). It is the
Enhancer default. The design modes default to ``square``.
"""

from dataclasses import dataclass


@dataclass(frozen=True)
class ImageFormat:
    id: str
    label: str
    aspect_ratio: str | None  # None = follow the source photo
    layout: str  # prompt block for Custom / Premium (text baked in)
    clean_layout: str  # prompt block when nothing is written (Enhancer, or text turned off)


_REFRAME = (
    "If the frame is wider or taller than the photo, extend the real surroundings "
    "naturally (table, background, light) to fill it. Never stretch, squash, crop into, "
    "or duplicate the dish. The whole dish stays visible."
)

FORMATS: dict[str, ImageFormat] = {
    "original": ImageFormat(
        id="original",
        label="Format d'origine",
        aspect_ratio=None,
        layout=(
            "Format: same framing as the source photo. Keep the dish where it is and place "
            "the text in the calmest area of the image."
        ),
        clean_layout="Format: keep the framing of the source photo. Do not recompose.",
    ),
    "story": ImageFormat(
        id="story",
        label="Story 9:16",
        aspect_ratio="9:16",
        layout=(
            "Format: vertical 9:16 story for Instagram and Facebook Stories.\n"
            "Place the dish as the hero in the middle of the frame, large and sharp.\n"
            "Keep the top 14% and the bottom 20% free of important text and of the logo: "
            "the app covers those areas with its own buttons.\n"
            "Stack the text vertically: restaurant name above the dish, promo message and "
            "call to action below it, inside the safe area. Large, legible lettering, "
            "readable on a phone at a glance.\n"
            f"{_REFRAME}"
        ),
        clean_layout=(
            "Format: vertical 9:16 story. Keep the dish centered and large. " + _REFRAME
        ),
    ),
    "square": ImageFormat(
        id="square",
        label="Carré 1:1",
        aspect_ratio="1:1",
        layout=(
            "Format: square 1:1 feed post for Instagram and Facebook.\n"
            "Balanced, centered composition with the dish filling about 60% of the frame.\n"
            "Keep the text compact: restaurant name in one corner or band, promo message and "
            "call to action grouped in a single area that does not cover the dish. Leave a "
            "small margin (about 5%) between any text and the edges.\n"
            f"{_REFRAME}"
        ),
        clean_layout="Format: square 1:1, dish centered. " + _REFRAME,
    ),
    "landscape": ImageFormat(
        id="landscape",
        label="Horizontal 16:9",
        aspect_ratio="16:9",
        layout=(
            "Format: horizontal 16:9 banner (Facebook cover, website, screen menu).\n"
            "Place the dish on one side, about the left or right two-thirds, and use the "
            "other third, with a calm background, for the text: restaurant name, promo "
            "message, and call to action aligned in one column.\n"
            "Keep text and logo at least 5% away from every edge.\n"
            f"{_REFRAME}"
        ),
        clean_layout=(
            "Format: horizontal 16:9. Keep the dish whole and sharp, slightly off-center "
            "is fine. " + _REFRAME
        ),
    ),
}

FORMAT_IDS: tuple[str, ...] = tuple(FORMATS)


def default_format(mode: str) -> str:
    return "original" if mode == "enhancer" else "square"
