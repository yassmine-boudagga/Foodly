import io
import uuid

import pytest
from PIL import Image

from app.ai.images.factory import get_image_generator
from app.ai.images.openrouter import closest_aspect_ratio
from app.core.db import get_session_factory
from app.core.errors import ImageProviderError
from app.main import app
from app.modules.auth.models import User
from app.modules.generations.models import Generation, GenerationStatus
from app.modules.restaurants.models import Membership, MembershipRole
from app.storage.dependencies import get_storage
from tests.test_assets import MemoryStorage, image_bytes


class Boom:
    async def generate(self, *, prompt, images, aspect_ratio=None):
        del prompt, images
        raise ImageProviderError("provider down")


@pytest.fixture
def memory_storage():
    storage = MemoryStorage()
    app.dependency_overrides[get_storage] = lambda: storage
    yield storage
    app.dependency_overrides.pop(get_storage, None)


@pytest.fixture
def failing_generator():
    app.dependency_overrides[get_image_generator] = lambda: Boom()
    yield
    app.dependency_overrides.pop(get_image_generator, None)


async def register(client, email="chef@example.com"):
    response = await client.post(
        "/v1/auth/register",
        json={"email": email, "password": "S3cure-passw0rd", "full_name": "Jean Dupont"},
    )
    assert response.status_code == 201
    body = response.json()
    return body["tokens"]["access_token"], body["user"]["id"]


def auth(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


async def promote(user_id: str) -> None:
    async with get_session_factory()() as session:
        user = await session.get(User, uuid.UUID(user_id))
        user.is_platform_admin = True
        await session.commit()


async def create_restaurant(client, token, name="Le Petit Gourmet"):
    response = await client.post(
        "/v1/restaurants/",
        headers=auth(token),
        json={"name": name, "address": "12 rue de la Paix", "phone": "0102030405"},
    )
    assert response.status_code == 201
    return response.json()["id"]


async def upload(client, token, restaurant_id, *, kind="original"):
    response = await client.post(
        f"/v1/restaurants/{restaurant_id}/assets/",
        headers=auth(token),
        files={"file": ("dish.jpg", image_bytes("JPEG"), "image/jpeg")},
        data={"kind": kind},
    )
    assert response.status_code == 201, response.text
    return response.json()


async def balance(client, token, restaurant_id) -> int:
    response = await client.get(
        f"/v1/restaurants/{restaurant_id}/credits/", headers=auth(token)
    )
    assert response.status_code == 200
    return response.json()["balance"]


async def test_fake_generation_saves_a_result_and_charges_one_credit(client, memory_storage):
    token, _ = await register(client)
    restaurant_id = await create_restaurant(client, token)
    assert await balance(client, token, restaurant_id) == 5
    asset = await upload(client, token, restaurant_id)

    created = await client.post(
        f"/v1/restaurants/{restaurant_id}/generations/",
        headers=auth(token),
        json={
            "asset_id": asset["id"],
            "mode": "enhancer",
            "user_prompt": "retire les tasses inutiles",
            "promo_message": "should stay out of enhancer",
        },
    )
    assert created.status_code == 201, created.text
    body = created.json()
    assert body["status"] == "succeeded"
    assert body["model"] == "fake-demo"
    assert body["cost_credits"] == 1
    assert body["result_asset_id"]
    assert "NEVER change the food itself" in body["prompt"]
    assert "retire les tasses inutiles" in body["prompt"]
    assert "should stay out of enhancer" not in body["prompt"]
    assert await balance(client, token, restaurant_id) == 4
    notifications = await client.get("/v1/notifications/", headers=auth(token))
    assert notifications.status_code == 200
    assert notifications.json()["items"][0]["type"] == "generation.succeeded"
    assert notifications.json()["items"][0]["data"]["generation_id"] == body["id"]

    listed = await client.get(
        f"/v1/restaurants/{restaurant_id}/generations/", headers=auth(token)
    )
    assert listed.status_code == 200
    assert listed.json()[0]["id"] == body["id"]

    content = await client.get(body["result_url"], headers=auth(token))
    assert content.status_code == 200
    assert content.headers["content-type"] == "image/png"
    assert content.content != image_bytes("JPEG")
    with Image.open(io.BytesIO(content.content)) as image:
        assert image.format == "PNG"

    one = await client.get(
        f"/v1/restaurants/{restaurant_id}/generations/{body['id']}", headers=auth(token)
    )
    assert one.status_code == 200
    assert one.json()["result_url"] == body["result_url"]
    assert len(memory_storage.objects) >= 2


async def test_generated_image_is_private_until_shared_and_share_can_be_revoked(
    client, memory_storage
):
    del memory_storage
    token, _ = await register(client)
    restaurant_id = await create_restaurant(client, token)
    source = await upload(client, token, restaurant_id)
    created = await client.post(
        f"/v1/restaurants/{restaurant_id}/generations/",
        headers=auth(token),
        json={"asset_id": source["id"], "mode": "enhancer"},
    )
    assert created.status_code == 201
    generation = created.json()
    assert generation["share_token"] is None

    unavailable = await client.get("/v1/publications/not-a-share-token")
    assert unavailable.status_code == 404

    shared = await client.patch(
        f"/v1/restaurants/{restaurant_id}/generations/{generation['id']}/share",
        headers=auth(token),
        json={"is_public": True},
    )
    assert shared.status_code == 200, shared.text
    share_token = shared.json()["share_token"]
    assert share_token
    public_image = await client.get(f"/v1/publications/{share_token}")
    assert public_image.status_code == 200
    assert public_image.headers["content-type"] == "image/png"
    assert public_image.headers["cache-control"] == "no-store"
    assert public_image.content.startswith(b"\x89PNG")

    private = await client.patch(
        f"/v1/restaurants/{restaurant_id}/generations/{generation['id']}/share",
        headers=auth(token),
        json={"is_public": False},
    )
    assert private.status_code == 200
    assert private.json()["share_token"] is None
    revoked = await client.get(f"/v1/publications/{share_token}")
    assert revoked.status_code == 404


async def test_custom_generation_accepts_a_preset_and_a_restaurant_reference(client, memory_storage):
    del memory_storage
    token, _ = await register(client)
    restaurant_id = await create_restaurant(client, token)
    other_token, _ = await register(client, "other@example.com")
    other_id = await create_restaurant(client, other_token, "Autre")
    source = await upload(client, token, restaurant_id)
    reference = await upload(client, token, restaurant_id, kind="reference")
    assert reference["kind"] == "reference"
    foreign = await upload(client, other_token, other_id, kind="reference")

    rejected = await client.post(
        f"/v1/restaurants/{restaurant_id}/generations/",
        headers=auth(token),
        json={
            "asset_id": source["id"],
            "mode": "custom",
            "references": {"background": foreign["id"]},
        },
    )
    assert rejected.status_code == 422
    assert rejected.json()["error"]["code"] == "invalid_reference"

    wrong_kind = await client.post(
        f"/v1/restaurants/{restaurant_id}/generations/",
        headers=auth(token),
        json={
            "asset_id": source["id"],
            "mode": "custom",
            "references": {"vessel": source["id"]},
        },
    )
    assert wrong_kind.status_code == 422

    wrong_category = await client.post(
        f"/v1/restaurants/{restaurant_id}/generations/",
        headers=auth(token),
        json={
            "asset_id": source["id"],
            "mode": "custom",
            "references": {"background": "vessel-white"},
        },
    )
    assert wrong_category.status_code == 422

    created = await client.post(
        f"/v1/restaurants/{restaurant_id}/generations/",
        headers=auth(token),
        json={
            "asset_id": source["id"],
            "mode": "custom",
            "promo_message": "Menu à 15 €",
            "cta": "Réservez une table",
            "references": {"background": "bg-linen", "vessel": reference["id"]},
        },
    )
    assert created.status_code == 201, created.text
    prompt = created.json()["prompt"]
    assert "Lin clair" in prompt
    assert "Imported reference" in prompt
    assert "Le Petit Gourmet" in prompt
    assert "Menu à 15 €" in prompt
    assert "Image 2 (background)" in prompt or "Image 3 (background)" in prompt
    assert created.json()["references"]["background"]["type"] == "preset"
    assert created.json()["references"]["vessel"]["type"] == "asset"
    assert await balance(client, token, restaurant_id) == 4


async def test_premium_costs_more_and_defaults_without_a_place(client, memory_storage):
    del memory_storage
    token, _ = await register(client)
    restaurant_id = await create_restaurant(client, token)
    source = await upload(client, token, restaurant_id)
    created = await client.post(
        f"/v1/restaurants/{restaurant_id}/generations/",
        headers=auth(token),
        json={"asset_id": source["id"], "mode": "premium"},
    )
    assert created.status_code == 201, created.text
    assert created.json()["cost_credits"] == 2
    assert "quiet gastronomic dining room" in created.json()["prompt"]
    assert await balance(client, token, restaurant_id) == 3


async def test_provider_failure_refunds_the_credit(client, memory_storage, failing_generator):
    del memory_storage, failing_generator
    token, _ = await register(client)
    restaurant_id = await create_restaurant(client, token)
    source = await upload(client, token, restaurant_id)
    created = await client.post(
        f"/v1/restaurants/{restaurant_id}/generations/",
        headers=auth(token),
        json={"asset_id": source["id"], "mode": "enhancer"},
    )
    assert created.status_code == 502
    assert created.json()["error"]["code"] == "image_provider_error"
    assert created.json()["error"]["reason"] == "provider_error"
    assert created.json()["error"]["message"] == "Le fournisseur n’a pas pu générer le visuel."
    assert await balance(client, token, restaurant_id) == 5
    listed = await client.get(
        f"/v1/restaurants/{restaurant_id}/generations/", headers=auth(token)
    )
    assert listed.json()[0]["status"] == "failed"
    assert listed.json()[0]["error"] == "Le fournisseur n’a pas pu générer le visuel."


async def test_insufficient_credits_return_402_and_keep_the_balance(client, memory_storage):
    del memory_storage
    token, user_id = await register(client)
    await promote(user_id)
    restaurant_id = await create_restaurant(client, token)
    source = await upload(client, token, restaurant_id)
    priced = await client.put(
        "/v1/admin/pricing/enhancer",
        headers=auth(token),
        json={"credits": 100},
    )
    assert priced.status_code == 200
    before = await balance(client, token, restaurant_id)
    created = await client.post(
        f"/v1/restaurants/{restaurant_id}/generations/",
        headers=auth(token),
        json={"asset_id": source["id"], "mode": "enhancer"},
    )
    assert created.status_code == 402
    assert created.json()["error"]["code"] == "insufficient_credits"
    assert await balance(client, token, restaurant_id) == before
    listed = await client.get(
        f"/v1/restaurants/{restaurant_id}/generations/", headers=auth(token)
    )
    assert listed.json() == []


async def test_scene_preset_catalog_is_public_and_complete(client):
    listed = await client.get("/v1/scene-presets/")
    assert listed.status_code == 200
    body = listed.json()
    counts: dict[str, int] = {}
    for preset in body["presets"]:
        counts[preset["category"]] = counts.get(preset["category"], 0) + 1
    assert counts == {
        "background": 4,
        "vessel": 4,
        "table": 4,
        "place": 4,
        "premium_place": 6,
    }
    for preset in body["presets"]:
        image = await client.get(preset["image_url"])
        assert image.status_code == 200, preset["id"]
        with Image.open(io.BytesIO(image.content)) as picture:
            expected = "image/" + {"JPEG": "jpeg"}.get(picture.format, picture.format.lower())
        assert image.headers["content-type"] == expected, preset["id"]
    missing = await client.get("/v1/scene-presets/does-not-exist/image")
    assert missing.status_code == 404


class Recorder:
    """Return the source photo and remember what the service asked for."""

    def __init__(self):
        self.calls: list[dict] = []

    async def generate(self, *, prompt, images, aspect_ratio=None):
        from app.ai.images.port import GeneratedImage

        self.calls.append({"prompt": prompt, "aspect_ratio": aspect_ratio})
        return GeneratedImage(images[0].data, images[0].content_type, "recorder")


@pytest.mark.parametrize(
    ("mode", "image_format", "ratio", "stored"),
    [
        ("custom", "story", "9:16", "story"),
        ("premium", "landscape", "16:9", "landscape"),
        ("custom", None, "1:1", "square"),
        ("enhancer", "square", "1:1", "square"),
    ],
)
async def test_chosen_format_reaches_the_provider(
    client, memory_storage, mode, image_format, ratio, stored
):
    recorder = Recorder()
    app.dependency_overrides[get_image_generator] = lambda: recorder
    try:
        token, _ = await register(client, email=f"fmt-{mode}-{image_format}@example.com")
        restaurant_id = await create_restaurant(client, token)
        asset = await upload(client, token, restaurant_id)
        payload = {"asset_id": asset["id"], "mode": mode}
        if image_format:
            payload["image_format"] = image_format
        created = await client.post(
            f"/v1/restaurants/{restaurant_id}/generations/", headers=auth(token), json=payload
        )
    finally:
        app.dependency_overrides.pop(get_image_generator, None)
    assert created.status_code == 201, created.text
    assert created.json()["image_format"] == stored
    assert recorder.calls[0]["aspect_ratio"] == ratio


async def test_enhancer_defaults_to_the_photo_ratio(client, memory_storage):
    recorder = Recorder()
    app.dependency_overrides[get_image_generator] = lambda: recorder
    try:
        token, _ = await register(client, email="fmt-original@example.com")
        restaurant_id = await create_restaurant(client, token)
        asset = await upload(client, token, restaurant_id)
        created = await client.post(
            f"/v1/restaurants/{restaurant_id}/generations/",
            headers=auth(token),
            json={"asset_id": asset["id"], "mode": "enhancer"},
        )
    finally:
        app.dependency_overrides.pop(get_image_generator, None)
    assert created.status_code == 201, created.text
    assert created.json()["image_format"] == "original"
    expected = closest_aspect_ratio(asset["width"], asset["height"])
    assert recorder.calls[0]["aspect_ratio"] == expected


async def test_unknown_format_is_rejected(client, memory_storage):
    token, _ = await register(client, email="fmt-bad@example.com")
    restaurant_id = await create_restaurant(client, token)
    asset = await upload(client, token, restaurant_id)
    created = await client.post(
        f"/v1/restaurants/{restaurant_id}/generations/",
        headers=auth(token),
        json={"asset_id": asset["id"], "mode": "custom", "image_format": "panorama"},
    )
    assert created.status_code == 422


async def test_overlay_writes_exactly_what_the_owner_chose(client, memory_storage):
    recorder = Recorder()
    app.dependency_overrides[get_image_generator] = lambda: recorder
    try:
        token, _ = await register(client, email="overlay@example.com")
        restaurant_id = await create_restaurant(client, token)
        asset = await upload(client, token, restaurant_id)
        url = f"/v1/restaurants/{restaurant_id}/generations/"
        edited = await client.post(
            url,
            headers=auth(token),
            json={
                "asset_id": asset["id"],
                "mode": "custom",
                "cta": "Commandez maintenant",
                "overlay": {"restaurant_name": "Chez Mouhib", "address": "  ", "phone": None},
            },
        )
        clean = await client.post(
            url,
            headers=auth(token),
            json={"asset_id": asset["id"], "mode": "premium", "overlay": {}},
        )
    finally:
        app.dependency_overrides.pop(get_image_generator, None)
    assert edited.status_code == 201, edited.text
    prompt = recorder.calls[0]["prompt"]
    assert '"Chez Mouhib"' in prompt
    assert '"Le Petit Gourmet"' not in prompt
    assert "12 rue de la Paix" not in prompt
    assert '"Commandez maintenant"' in prompt

    assert clean.status_code == 201, clean.text
    assert "No text: the owner wants a clean image" in recorder.calls[1]["prompt"]
    assert "Le Petit Gourmet" not in recorder.calls[1]["prompt"]


async def test_without_overlay_the_restaurant_details_are_used(client, memory_storage):
    recorder = Recorder()
    app.dependency_overrides[get_image_generator] = lambda: recorder
    try:
        token, _ = await register(client, email="legacy-overlay@example.com")
        restaurant_id = await create_restaurant(client, token)
        asset = await upload(client, token, restaurant_id)
        created = await client.post(
            f"/v1/restaurants/{restaurant_id}/generations/",
            headers=auth(token),
            json={"asset_id": asset["id"], "mode": "custom"},
        )
    finally:
        app.dependency_overrides.pop(get_image_generator, None)
    assert created.status_code == 201, created.text
    assert '"Le Petit Gourmet"' in recorder.calls[0]["prompt"]
    assert '"12 rue de la Paix"' in recorder.calls[0]["prompt"]


async def test_enhancer_writes_text_only_when_the_owner_asks(client, memory_storage):
    recorder = Recorder()
    app.dependency_overrides[get_image_generator] = lambda: recorder
    try:
        token, _ = await register(client, email="enh-overlay@example.com")
        restaurant_id = await create_restaurant(client, token)
        asset = await upload(client, token, restaurant_id)
        url = f"/v1/restaurants/{restaurant_id}/generations/"
        plain = await client.post(
            url, headers=auth(token), json={"asset_id": asset["id"], "mode": "enhancer", "cta": "Go"}
        )
        with_text = await client.post(
            url,
            headers=auth(token),
            json={
                "asset_id": asset["id"],
                "mode": "enhancer",
                "cta": "Commandez maintenant",
                "overlay": {"restaurant_name": "Le Petit Gourmet"},
            },
        )
    finally:
        app.dependency_overrides.pop(get_image_generator, None)
    assert plain.status_code == 201, plain.text
    assert with_text.status_code == 201, with_text.text
    assert "Do not add text" in recorder.calls[0]["prompt"]
    assert '"Go"' not in recorder.calls[0]["prompt"]
    assert '"Commandez maintenant"' in recorder.calls[1]["prompt"]
    assert '"Le Petit Gourmet"' in recorder.calls[1]["prompt"]


async def test_database_error_after_charging_refunds_and_reports_cleanly(
    client, memory_storage, monkeypatch
):
    from sqlalchemy.exc import SQLAlchemyError

    from app.modules.generations.service import GenerationService

    async def broken_store(self, *args, **kwargs):
        raise SQLAlchemyError("database unavailable")

    monkeypatch.setattr(GenerationService, "_store", broken_store)
    token, _ = await register(client, email="db-after@example.com")
    restaurant_id = await create_restaurant(client, token)
    asset = await upload(client, token, restaurant_id)
    created = await client.post(
        f"/v1/restaurants/{restaurant_id}/generations/",
        headers=auth(token),
        json={"asset_id": asset["id"], "mode": "enhancer"},
    )
    assert created.status_code == 502, created.text
    assert created.json()["error"]["code"] == "image_provider_error"
    assert await balance(client, token, restaurant_id) == 5
    listed = await client.get(f"/v1/restaurants/{restaurant_id}/generations/", headers=auth(token))
    assert listed.json()[0]["status"] == "failed"


async def test_database_error_before_saving_reports_cleanly(client, memory_storage, monkeypatch):
    from sqlalchemy.exc import SQLAlchemyError

    from app.modules.credits.service import CreditService

    async def broken_charge(self, **kwargs):
        raise SQLAlchemyError('column "image_format" does not exist')

    monkeypatch.setattr(CreditService, "charge", broken_charge)
    token, _ = await register(client, email="db-before@example.com")
    restaurant_id = await create_restaurant(client, token)
    asset = await upload(client, token, restaurant_id)
    created = await client.post(
        f"/v1/restaurants/{restaurant_id}/generations/",
        headers=auth(token),
        json={"asset_id": asset["id"], "mode": "enhancer"},
    )
    assert created.status_code == 502, created.text
    assert await balance(client, token, restaurant_id) == 5
    listed = await client.get(f"/v1/restaurants/{restaurant_id}/generations/", headers=auth(token))
    assert listed.json() == []


async def _generate(client, token, restaurant_id):
    source = await upload(client, token, restaurant_id)
    created = await client.post(
        f"/v1/restaurants/{restaurant_id}/generations/",
        headers=auth(token),
        json={"asset_id": source["id"], "mode": "enhancer"},
    )
    assert created.status_code == 201, created.text
    return source, created.json()


async def test_delete_removes_the_visual_its_image_and_its_share_link(client, memory_storage):
    token, _ = await register(client)
    restaurant_id = await create_restaurant(client, token)
    source, generation = await _generate(client, token, restaurant_id)
    url = f"/v1/restaurants/{restaurant_id}/generations/{generation['id']}"
    shared = await client.patch(
        f"{url}/share", headers=auth(token), json={"is_public": True}
    )
    share_token = shared.json()["share_token"]
    assert len(memory_storage.objects) == 2

    deleted = await client.delete(url, headers=auth(token))
    assert deleted.status_code == 204, deleted.text
    assert (await client.get(url, headers=auth(token))).status_code == 404
    assert (await client.delete(url, headers=auth(token))).status_code == 404
    assert (await client.get(f"/v1/publications/{share_token}")).status_code == 404
    assert (await client.get(generation["result_url"], headers=auth(token))).status_code == 404
    # Only the source photo is left, and the credit is not given back.
    assert len(memory_storage.objects) == 1
    photo = f"/v1/restaurants/{restaurant_id}/assets/{source['id']}"
    assert (await client.get(photo, headers=auth(token))).status_code == 200
    assert await balance(client, token, restaurant_id) == 4


async def test_delete_keeps_an_image_used_as_the_logo(client, memory_storage):
    token, _ = await register(client)
    restaurant_id = await create_restaurant(client, token)
    _, generation = await _generate(client, token, restaurant_id)
    logo = await client.post(
        f"/v1/restaurants/{restaurant_id}/logo",
        headers=auth(token),
        json={"asset_id": generation["result_asset_id"]},
    )
    assert logo.status_code == 200, logo.text
    deleted = await client.delete(
        f"/v1/restaurants/{restaurant_id}/generations/{generation['id']}", headers=auth(token)
    )
    assert deleted.status_code == 204
    assert (await client.get(generation["result_url"], headers=auth(token))).status_code == 200
    assert len(memory_storage.objects) == 2


async def test_only_the_owner_or_the_creator_can_delete(client, memory_storage):
    owner, _ = await register(client)
    restaurant_id = await create_restaurant(client, owner)
    member, member_id = await register(client, "member@example.com")
    outsider, _ = await register(client, "outsider@example.com")
    async with get_session_factory()() as session:
        session.add(
            Membership(
                restaurant_id=uuid.UUID(restaurant_id),
                user_id=uuid.UUID(member_id),
                role=MembershipRole.MEMBER.value,
            )
        )
        await session.commit()
    base = f"/v1/restaurants/{restaurant_id}/generations"
    _, by_owner = await _generate(client, owner, restaurant_id)
    _, by_member = await _generate(client, member, restaurant_id)

    refused = await client.delete(f"{base}/{by_owner['id']}", headers=auth(member))
    assert refused.status_code == 403
    hidden = await client.delete(f"{base}/{by_owner['id']}", headers=auth(outsider))
    assert hidden.status_code == 404
    own = await client.delete(f"{base}/{by_member['id']}", headers=auth(member))
    assert own.status_code == 204
    by_the_owner = await client.delete(f"{base}/{by_owner['id']}", headers=auth(owner))
    assert by_the_owner.status_code == 204


async def test_a_pending_visual_cannot_be_deleted(client, memory_storage):
    token, _ = await register(client)
    restaurant_id = await create_restaurant(client, token)
    _, generation = await _generate(client, token, restaurant_id)
    async with get_session_factory()() as session:
        row = await session.get(Generation, uuid.UUID(generation["id"]))
        row.status = GenerationStatus.PENDING.value
        await session.commit()
    response = await client.delete(
        f"/v1/restaurants/{restaurant_id}/generations/{generation['id']}", headers=auth(token)
    )
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "generation_in_progress"
