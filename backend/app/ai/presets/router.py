from fastapi import APIRouter
from fastapi.responses import Response
from pydantic import BaseModel

from app.ai.presets.catalog import (
    CATEGORIES,
    PRESETS,
    ScenePreset,
    get_preset,
    preset_content_type,
    preset_path,
)
from app.core.errors import PresetNotFound

router = APIRouter(prefix="/scene-presets", tags=["scene-presets"])


class CategoryOut(BaseModel):
    id: str
    label: str


class ScenePresetOut(BaseModel):
    id: str
    category: str
    label: str
    image_url: str


class ScenePresetList(BaseModel):
    categories: list[CategoryOut]
    presets: list[ScenePresetOut]


def _image_url(preset: ScenePreset) -> str:
    """Image URL with a version that changes when the file changes.

    The image is cached for a day, so replacing a picture must change its URL;
    otherwise browsers keep showing the old one.
    """
    url = f"/v1/scene-presets/{preset.id}/image"
    path = preset_path(preset)
    if not path.is_file():
        return url
    stat = path.stat()
    return f"{url}?v={stat.st_mtime_ns:x}{stat.st_size:x}"


@router.get("/", response_model=ScenePresetList)
async def list_scene_presets():
    return ScenePresetList(
        categories=[CategoryOut(id=key, label=label) for key, label in CATEGORIES],
        presets=[
            ScenePresetOut(
                id=preset.id,
                category=preset.category,
                label=preset.label,
                image_url=_image_url(preset),
            )
            for preset in PRESETS
        ],
    )


@router.get("/{preset_id}/image")
async def scene_preset_image(preset_id: str):
    preset = get_preset(preset_id)
    if preset is None:
        raise PresetNotFound()
    path = preset_path(preset)
    if not path.is_file():
        raise PresetNotFound()
    return Response(
        content=path.read_bytes(),
        media_type=preset_content_type(preset),
        headers={"Cache-Control": "public, max-age=86400"},
    )
