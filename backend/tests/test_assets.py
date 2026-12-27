import io
import uuid

import pytest
from PIL import Image

from app.core.config import get_settings
from app.core.db import get_session_factory
from app.main import app
from app.modules.restaurants.models import Membership, MembershipRole, Restaurant
from app.storage.dependencies import get_storage
from app.storage.port import StorageNotFound


class MemoryStorage:
    def __init__(self) -> None:
        self.objects: dict[str, bytes] = {}
        self.puts: list[tuple[str, bytes, str]] = []

    async def put(self, key: str, data: bytes, *, content_type: str) -> None:
        self.puts.append((key, data, content_type))
        self.objects[key] = data

    async def get(self, key: str) -> bytes:
        try:
            return self.objects[key]
        except KeyError:
            raise StorageNotFound(key) from None

    async def delete(self, key: str) -> None:
        self.objects.pop(key, None)

    def signed_url(self, key: str, *, expires_in: int = 3600) -> str | None:
        del key, expires_in
        return None


class SigningStorage(MemoryStorage):
    def signed_url(self, key: str, *, expires_in: int = 3600) -> str | None:
        return f"https://cdn.example/{key}?e={expires_in}"


@pytest.fixture
def memory_storage():
    storage = MemoryStorage()
    app.dependency_overrides[get_storage] = lambda: storage
    yield storage
    app.dependency_overrides.pop(get_storage, None)


def image_bytes(fmt: str, size: tuple[int, int] = (12, 8)) -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", size, (180, 90, 40)).save(buffer, format=fmt)
    return buffer.getvalue()


def gif_bytes() -> bytes:
    buffer = io.BytesIO()
    Image.new("P", (4, 4), 1).save(buffer, format="GIF")
    return buffer.getvalue()


async def register(client, email: str):
    response = await client.post(
        "/v1/auth/register",
        json={"email": email, "password": "S3cure-passw0rd", "full_name": "Jean Dupont"},
    )
    assert response.status_code == 201
    body = response.json()
    return body["tokens"]["access_token"], body["user"]["id"]


def auth(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


async def create_restaurant(client, token: str, name: str = "Le Petit Gourmet"):
    response = await client.post(
        "/v1/restaurants/",
        headers=auth(token),
        json={"name": name, "address": "12 Rue de la Paix, Lyon"},
    )
    assert response.status_code == 201
    return response.json()["id"]


async def add_member(restaurant_id: str, user_id: str) -> None:
    async with get_session_factory()() as session:
        session.add(
            Membership(
                restaurant_id=uuid.UUID(restaurant_id),
                user_id=uuid.UUID(user_id),
                role=MembershipRole.MEMBER.value,
            )
        )
        await session.commit()


def upload(client, token: str, restaurant_id: str, data: bytes, content_type: str, name: str):
    return client.post(
        f"/v1/restaurants/{restaurant_id}/assets/",
        headers=auth(token),
        files={"file": (name, data, content_type)},
    )


async def test_assets_require_a_session(client):
    restaurant_id = uuid.uuid4()
    response = await client.get(f"/v1/restaurants/{restaurant_id}/assets/")
    assert response.status_code == 401


async def test_outsider_cannot_upload_or_list(client, memory_storage):
    owner_token, _ = await register(client, "owner@example.com")
    outsider_token, _ = await register(client, "outsider@example.com")
    restaurant_id = await create_restaurant(client, owner_token)

    uploaded = await upload(
        client, outsider_token, restaurant_id, image_bytes("JPEG"), "image/jpeg", "dish.jpg"
    )
    listed = await client.get(
        f"/v1/restaurants/{restaurant_id}/assets/", headers=auth(outsider_token)
    )
    assert uploaded.status_code == listed.status_code == 404
    assert memory_storage.puts == []


async def test_upload_stores_the_bytes_and_lists_them(client, memory_storage):
    token, user_id = await register(client, "owner@example.com")
    restaurant_id = await create_restaurant(client, token)
    payload = image_bytes("JPEG")

    created = await upload(client, token, restaurant_id, payload, "image/jpeg", "dish.jpg")
    assert created.status_code == 201
    body = created.json()
    assert body["kind"] == "original"
    assert body["content_type"] == "image/jpeg"
    assert body["uploaded_by"] == user_id
    assert body["width"] == 12
    assert body["height"] == 8
    assert body["size_bytes"] == len(payload)
    assert body["url"] == f"/v1/restaurants/{restaurant_id}/assets/{body['id']}/content"
    assert len(memory_storage.puts) == 1
    key, data, content_type = memory_storage.puts[0]
    assert (key, data, content_type) == (
        f"restaurants/{restaurant_id}/assets/{body['id']}.jpg",
        payload,
        "image/jpeg",
    )

    listed = await client.get(f"/v1/restaurants/{restaurant_id}/assets/", headers=auth(token))
    assert listed.status_code == 200
    assert [item["id"] for item in listed.json()] == [body["id"]]

    one = await client.get(
        f"/v1/restaurants/{restaurant_id}/assets/{body['id']}", headers=auth(token)
    )
    assert one.status_code == 200
    assert one.json()["url"] == body["url"]

    content = await client.get(body["url"], headers=auth(token))
    assert content.status_code == 200
    assert content.headers["content-type"].startswith("image/jpeg")
    assert content.content == payload
    assert (await client.get(body["url"])).status_code == 401


@pytest.mark.parametrize(
    ("fmt", "content_type", "extension"),
    [("PNG", "image/png", "png"), ("WEBP", "image/webp", "webp")],
)
async def test_accepts_png_and_webp(client, memory_storage, fmt, content_type, extension):
    token, _ = await register(client, "owner@example.com")
    restaurant_id = await create_restaurant(client, token)
    created = await upload(
        client, token, restaurant_id, image_bytes(fmt), content_type, f"dish.{extension}"
    )
    assert created.status_code == 201
    assert created.json()["content_type"] == content_type
    assert memory_storage.puts[0][0].endswith(f".{extension}")
    assert memory_storage.puts[0][2] == content_type


async def test_member_can_upload_and_delete_their_own_photo(client, memory_storage):
    owner_token, _ = await register(client, "owner@example.com")
    member_token, member_id = await register(client, "member@example.com")
    restaurant_id = await create_restaurant(client, owner_token)
    await add_member(restaurant_id, member_id)

    created = await upload(
        client, member_token, restaurant_id, image_bytes("JPEG"), "image/jpeg", "dish.jpg"
    )
    assert created.status_code == 201
    asset_id = created.json()["id"]
    assert created.json()["uploaded_by"] == member_id

    deleted = await client.delete(
        f"/v1/restaurants/{restaurant_id}/assets/{asset_id}", headers=auth(member_token)
    )
    assert deleted.status_code == 204
    assert memory_storage.objects == {}
    missing = await client.get(
        f"/v1/restaurants/{restaurant_id}/assets/{asset_id}", headers=auth(member_token)
    )
    assert missing.status_code == 404


async def test_a_member_can_delete_another_members_photo(client, memory_storage):
    owner_token, _ = await register(client, "owner@example.com")
    member_token, member_id = await register(client, "member@example.com")
    other_token, other_id = await register(client, "other@example.com")
    restaurant_id = await create_restaurant(client, owner_token)
    await add_member(restaurant_id, member_id)
    await add_member(restaurant_id, other_id)

    created = await upload(
        client, member_token, restaurant_id, image_bytes("JPEG"), "image/jpeg", "dish.jpg"
    )
    asset_id = created.json()["id"]
    deleted = await client.delete(
        f"/v1/restaurants/{restaurant_id}/assets/{asset_id}", headers=auth(other_token)
    )
    assert deleted.status_code == 204
    assert memory_storage.objects == {}


async def test_rejects_a_gif_and_a_mismatched_type(client, memory_storage):
    token, _ = await register(client, "owner@example.com")
    restaurant_id = await create_restaurant(client, token)
    gif = await upload(client, token, restaurant_id, gif_bytes(), "image/gif", "dish.gif")
    mismatch = await upload(
        client, token, restaurant_id, image_bytes("JPEG"), "image/png", "dish.png"
    )
    assert gif.status_code == mismatch.status_code == 415
    assert gif.json()["error"]["code"] == "unsupported_image_type"
    assert memory_storage.puts == []


async def test_rejects_bytes_that_are_not_an_image(client, memory_storage):
    token, _ = await register(client, "owner@example.com")
    restaurant_id = await create_restaurant(client, token)
    response = await upload(client, token, restaurant_id, b"not-an-image", "image/jpeg", "dish.jpg")
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "invalid_image"
    assert memory_storage.puts == []


async def test_rejects_an_image_over_the_size_limit(client, memory_storage):
    settings = get_settings()
    original = settings.max_upload_bytes
    settings.max_upload_bytes = 32
    try:
        token, _ = await register(client, "owner@example.com")
        restaurant_id = await create_restaurant(client, token)
        response = await upload(client, token, restaurant_id, b"x" * 33, "image/jpeg", "big.jpg")
        assert response.status_code == 413
        assert response.json()["error"]["code"] == "asset_too_large"
        assert memory_storage.puts == []
    finally:
        settings.max_upload_bytes = original


async def test_presigned_url_is_returned_when_storage_provides_one(client):
    storage = SigningStorage()
    app.dependency_overrides[get_storage] = lambda: storage
    try:
        token, _ = await register(client, "owner@example.com")
        restaurant_id = await create_restaurant(client, token)
        created = await upload(
            client, token, restaurant_id, image_bytes("JPEG"), "image/jpeg", "dish.jpg"
        )
        assert created.status_code == 201
        assert created.json()["url"].startswith("https://cdn.example/restaurants/")
    finally:
        app.dependency_overrides.pop(get_storage, None)


async def test_owner_can_set_and_clear_the_logo(client, memory_storage):
    token, _ = await register(client, "owner@example.com")
    restaurant_id = await create_restaurant(client, token)
    created = await upload(
        client, token, restaurant_id, image_bytes("PNG"), "image/png", "logo.png"
    )
    asset_id = created.json()["id"]

    selected = await client.post(
        f"/v1/restaurants/{restaurant_id}/logo",
        headers=auth(token),
        json={"asset_id": asset_id},
    )
    assert selected.status_code == 200
    assert selected.json()["logo_asset_id"] == asset_id

    cleared = await client.post(
        f"/v1/restaurants/{restaurant_id}/logo",
        headers=auth(token),
        json={"asset_id": None},
    )
    assert cleared.status_code == 200
    assert cleared.json()["logo_asset_id"] is None
    assert memory_storage.objects


async def test_logo_must_belong_to_the_restaurant(client, memory_storage):
    token, _ = await register(client, "owner@example.com")
    first = await create_restaurant(client, token, "First")
    second = await create_restaurant(client, token, "Second")
    created = await upload(client, token, first, image_bytes("JPEG"), "image/jpeg", "dish.jpg")
    response = await client.post(
        f"/v1/restaurants/{second}/logo",
        headers=auth(token),
        json={"asset_id": created.json()["id"]},
    )
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "asset_not_found"


async def test_member_cannot_change_the_logo(client, memory_storage):
    del memory_storage
    owner_token, _ = await register(client, "owner@example.com")
    member_token, member_id = await register(client, "member@example.com")
    restaurant_id = await create_restaurant(client, owner_token)
    await add_member(restaurant_id, member_id)
    created = await upload(
        client, owner_token, restaurant_id, image_bytes("JPEG"), "image/jpeg", "dish.jpg"
    )
    response = await client.post(
        f"/v1/restaurants/{restaurant_id}/logo",
        headers=auth(member_token),
        json={"asset_id": created.json()["id"]},
    )
    assert response.status_code == 403


async def test_deleting_the_logo_asset_clears_it(client, memory_storage):
    token, _ = await register(client, "owner@example.com")
    restaurant_id = await create_restaurant(client, token)
    created = await upload(
        client, token, restaurant_id, image_bytes("JPEG"), "image/jpeg", "dish.jpg"
    )
    asset_id = created.json()["id"]
    await client.post(
        f"/v1/restaurants/{restaurant_id}/logo",
        headers=auth(token),
        json={"asset_id": asset_id},
    )
    assert (
        await client.delete(
            f"/v1/restaurants/{restaurant_id}/assets/{asset_id}", headers=auth(token)
        )
    ).status_code == 204
    restaurant = await client.get(f"/v1/restaurants/{restaurant_id}", headers=auth(token))
    assert restaurant.json()["logo_asset_id"] is None
    assert memory_storage.objects == {}


async def test_suspended_restaurant_rejects_uploads(client, memory_storage):
    token, _ = await register(client, "owner@example.com")
    restaurant_id = await create_restaurant(client, token)
    async with get_session_factory()() as session:
        restaurant = await session.get(Restaurant, uuid.UUID(restaurant_id))
        restaurant.status = "suspended"
        await session.commit()

    response = await upload(
        client, token, restaurant_id, image_bytes("JPEG"), "image/jpeg", "dish.jpg"
    )
    assert response.status_code == 403
    assert memory_storage.puts == []


async def test_an_asset_is_not_readable_from_another_restaurant(client, memory_storage):
    token, _ = await register(client, "owner@example.com")
    first = await create_restaurant(client, token, "First")
    second = await create_restaurant(client, token, "Second")
    created = await upload(client, token, first, image_bytes("JPEG"), "image/jpeg", "dish.jpg")
    response = await client.get(
        f"/v1/restaurants/{second}/assets/{created.json()['id']}", headers=auth(token)
    )
    assert response.status_code == 404
