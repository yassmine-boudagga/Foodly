"""Built-in scene references.

The PNG files in ``images/`` are original placeholders drawn by
``scripts/render_scene_presets.py`` with Pillow. They are not copied from
a third party.
"""

from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class ScenePreset:
    id: str
    category: str
    label: str
    swatch: tuple[int, int, int]


CATEGORIES: tuple[tuple[str, str], ...] = (
    ("background", "Arrière-plan"),
    ("vessel", "Assiette ou bol"),
    ("table", "Table"),
    ("place", "Lieu"),
    ("premium_place", "Lieu de luxe"),
)

PRESETS: tuple[ScenePreset, ...] = (
    ScenePreset("bg-linen", "background", "Lin clair", (245, 236, 220)),
    ScenePreset("bg-slate", "background", "Ardoise sombre", (55, 62, 74)),
    ScenePreset("bg-marble", "background", "Marbre blanc", (232, 234, 236)),
    ScenePreset("bg-wood", "background", "Bois chaud", (146, 98, 62)),
    ScenePreset("vessel-white", "vessel", "Assiette blanche", (250, 250, 250)),
    ScenePreset("vessel-ceramic", "vessel", "Bol en céramique", (196, 154, 108)),
    ScenePreset("vessel-black", "vessel", "Assiette noire", (32, 32, 36)),
    ScenePreset("vessel-clay", "vessel", "Plat en terre cuite", (176, 92, 60)),
    ScenePreset("table-wood", "table", "Table en bois", (122, 78, 46)),
    ScenePreset("table-marble", "table", "Marbre gris", (186, 190, 194)),
    ScenePreset("table-linen", "table", "Nappe blanche", (248, 246, 240)),
    ScenePreset("table-rustic", "table", "Table rustique", (92, 64, 48)),
    ScenePreset("place-terrace", "place", "Terrasse", (232, 168, 96)),
    ScenePreset("place-room", "place", "Salle chaleureuse", (120, 72, 64)),
    ScenePreset("place-counter", "place", "Comptoir", (90, 96, 102)),
    ScenePreset("place-garden", "place", "Jardin", (96, 140, 90)),
    ScenePreset("lux-gastronomic", "premium_place", "Restaurant gastronomique", (72, 48, 56)),
    ScenePreset("lux-rooftop", "premium_place", "Rooftop de nuit", (28, 36, 64)),
    ScenePreset("lux-marble", "premium_place", "Marbre et or", (212, 184, 122)),
    ScenePreset("lux-yacht", "premium_place", "Yacht / bord de mer", (64, 120, 150)),
    ScenePreset("lux-starred", "premium_place", "Salon étoilé", (48, 42, 72)),
    ScenePreset("lux-courtyard", "premium_place", "Cour intérieure", (150, 126, 96)),
)

IMAGE_DIR = Path(__file__).resolve().parent / "images"
BY_ID = {preset.id: preset for preset in PRESETS}


def get_preset(preset_id: str) -> ScenePreset | None:
    return BY_ID.get(preset_id)


# A preset picture may be WebP, JPEG, or PNG. The first file found wins, in this order.
CONTENT_TYPES: dict[str, str] = {
    ".webp": "image/webp",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
}


def preset_path(preset: ScenePreset) -> Path:
    """The preset picture, ``images/<id>.<webp|jpg|jpeg|png>``. May not exist."""
    for extension in CONTENT_TYPES:
        path = IMAGE_DIR / f"{preset.id}{extension}"
        if path.is_file():
            return path
    return IMAGE_DIR / f"{preset.id}.png"


def preset_content_type(preset: ScenePreset) -> str:
    return CONTENT_TYPES.get(preset_path(preset).suffix.lower(), "image/png")


def read_preset_bytes(preset: ScenePreset) -> bytes:
    return preset_path(preset).read_bytes()
