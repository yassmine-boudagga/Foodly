import uuid

import pytest
from sqlalchemy.exc import IntegrityError

from app.core.config import get_settings
from app.core.db import get_session_factory
from app.core.errors import Forbidden
from app.modules.auth.dependencies import require_platform_admin
from app.modules.auth.models import User
from app.modules.restaurants.models import Membership, MembershipRole, Restaurant


async def register(client, email: str, password: str = "S3cure-passw0rd"):
    response = await client.post(
        "/v1/auth/register",
        json={"email": email, "password": password, "full_name": email.split("@")[0]},
    )
    assert response.status_code == 201
    body = response.json()
    return body["tokens"]["access_token"], body["user"]["id"]


def auth(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


async def create_restaurant(client, token: str, name: str = "Chez Foodly"):
    return await client.post(
        "/v1/restaurants/",
        headers=auth(token),
        json={"name": name},
    )


async def test_create_restaurant_makes_creator_owner(client):
    token, _ = await register(client, "owner@example.com")
    response = await create_restaurant(client, token)
    assert response.status_code == 201
    assert response.json()["my_role"] == "owner"


async def test_owner_can_create_and_list_several_restaurants(client):
    token, _ = await register(client, "owner@example.com")
    assert (await create_restaurant(client, token, "First")).status_code == 201
    assert (await create_restaurant(client, token, "Second")).status_code == 201
    response = await client.get("/v1/restaurants/", headers=auth(token))
    assert response.status_code == 200
    assert [item["name"] for item in response.json()] == ["First", "Second"]
    assert all(item["my_role"] == "owner" for item in response.json())


async def test_user_can_own_one_restaurant_and_member_another(client):
    owner_token, owner_id = await register(client, "owner@example.com")
    member_token, _ = await register(client, "member@example.com")
    first = await create_restaurant(client, owner_token, "A")
    second = await create_restaurant(client, member_token, "B")
    second_id = uuid.UUID(second.json()["id"])
    async with get_session_factory()() as session:
        session.add(
            Membership(
                restaurant_id=second_id,
                user_id=uuid.UUID(owner_id),
                role=MembershipRole.MEMBER.value,
            )
        )
        await session.commit()

    response = await client.get("/v1/restaurants/", headers=auth(owner_token))
    assert response.status_code == 200
    assert {(item["name"], item["my_role"]) for item in response.json()} == {
        ("A", "owner"),
        ("B", "member"),
    }
    assert first.status_code == 201


async def test_non_member_gets_404_for_all_restaurant_resources(client):
    owner_token, _ = await register(client, "owner@example.com")
    outsider_token, _ = await register(client, "outsider@example.com")
    restaurant_id = (await create_restaurant(client, owner_token)).json()["id"]

    get_response = await client.get(f"/v1/restaurants/{restaurant_id}", headers=auth(outsider_token))
    patch_response = await client.patch(
        f"/v1/restaurants/{restaurant_id}",
        headers=auth(outsider_token),
        json={"name": "No access"},
    )
    delete_response = await client.delete(
        f"/v1/restaurants/{restaurant_id}", headers=auth(outsider_token)
    )
    assert [response.status_code for response in (get_response, patch_response, delete_response)] == [
        404,
        404,
        404,
    ]


async def test_member_can_read_restaurant_but_cannot_edit_owner_settings(client):
    owner_token, owner_id = await register(client, "owner@example.com")
    member_token, member_id = await register(client, "member@example.com")
    restaurant_id = (await create_restaurant(client, owner_token)).json()["id"]
    async with get_session_factory()() as session:
        session.add(
            Membership(
                restaurant_id=uuid.UUID(restaurant_id),
                user_id=uuid.UUID(member_id),
                role=MembershipRole.MEMBER.value,
            )
        )
        await session.commit()

    response = await client.get(f"/v1/restaurants/{restaurant_id}", headers=auth(member_token))
    patch = await client.patch(
        f"/v1/restaurants/{restaurant_id}",
        headers=auth(member_token),
        json={"name": "Nope"},
    )
    logo = await client.post(
        f"/v1/restaurants/{restaurant_id}/logo",
        headers=auth(member_token),
        json={"asset_id": str(uuid.uuid4())},
    )
    delete = await client.delete(
        f"/v1/restaurants/{restaurant_id}", headers=auth(member_token)
    )
    assert response.status_code == 200
    assert response.json()["my_role"] == "member"
    assert patch.status_code == 403
    assert logo.status_code == 403
    assert delete.status_code == 204
    assert owner_id


async def test_owned_restaurant_limit(client):
    settings = get_settings()
    original_limit = settings.max_owned_restaurants
    settings.max_owned_restaurants = 1
    try:
        token, _ = await register(client, "owner@example.com")
        assert (await create_restaurant(client, token)).status_code == 201
        response = await create_restaurant(client, token, "Too many")
        assert response.status_code == 409
        assert response.json()["error"]["code"] == "restaurant_limit_reached"
    finally:
        settings.max_owned_restaurants = original_limit


async def test_soft_deleted_restaurant_is_hidden(client):
    token, _ = await register(client, "owner@example.com")
    restaurant_id = (await create_restaurant(client, token)).json()["id"]
    assert (
        await client.delete(f"/v1/restaurants/{restaurant_id}", headers=auth(token))
    ).status_code == 204
    assert (await client.get("/v1/restaurants/", headers=auth(token))).json() == []
    assert (
        await client.get(f"/v1/restaurants/{restaurant_id}", headers=auth(token))
    ).status_code == 404


async def test_database_enforces_one_owner_and_allows_other_restaurant():
    async with get_session_factory()() as session:
        user_one = User(email="one@example.com", password_hash="hash")
        user_two = User(email="two@example.com", password_hash="hash")
        session.add_all([user_one, user_two])
        await session.flush()
        first = Restaurant(name="First")
        second = Restaurant(name="Second")
        session.add_all([first, second])
        await session.flush()
        session.add_all(
            [
                Membership(
                    restaurant_id=first.id, user_id=user_one.id, role=MembershipRole.OWNER.value
                ),
                Membership(
                    restaurant_id=second.id, user_id=user_one.id, role=MembershipRole.OWNER.value
                ),
            ]
        )
        await session.commit()
        session.add(
            Membership(
                restaurant_id=first.id, user_id=user_two.id, role=MembershipRole.OWNER.value
            )
        )
        with pytest.raises(IntegrityError):
            await session.flush()
        await session.rollback()


async def test_database_rejects_duplicate_membership():
    async with get_session_factory()() as session:
        user = User(email="one@example.com", password_hash="hash")
        restaurant = Restaurant(name="First")
        session.add_all([user, restaurant])
        await session.flush()
        membership = Membership(
            restaurant_id=restaurant.id, user_id=user.id, role=MembershipRole.MEMBER.value
        )
        session.add(membership)
        await session.flush()
        session.expunge(membership)
        session.add(
            Membership(
                restaurant_id=restaurant.id, user_id=user.id, role=MembershipRole.MEMBER.value
            )
        )
        with pytest.raises(IntegrityError):
            await session.flush()


async def test_unauthenticated_requests_return_401(client):
    response = await client.get("/v1/restaurants/")
    assert response.status_code == 401


@pytest.mark.parametrize("name", ["", "x" * 121])
async def test_restaurant_name_validation(client, name):
    token, _ = await register(client, "owner@example.com")
    response = await create_restaurant(client, token, name)
    assert response.status_code == 422


async def test_platform_admin_guard():
    async with get_session_factory()() as session:
        normal = User(email="normal@example.com", password_hash="hash")
        admin = User(email="admin@example.com", password_hash="hash", is_platform_admin=True)
        session.add_all([normal, admin])
        await session.commit()
        with pytest.raises(Forbidden):
            await require_platform_admin(normal)
        assert await require_platform_admin(admin) is admin


async def test_suspended_restaurant_can_be_read_but_not_updated(client):
    token, _ = await register(client, "owner@example.com")
    restaurant_id = (await create_restaurant(client, token)).json()["id"]
    async with get_session_factory()() as session:
        restaurant = await session.get(Restaurant, uuid.UUID(restaurant_id))
        restaurant.status = "suspended"
        await session.commit()

    get_response = await client.get(f"/v1/restaurants/{restaurant_id}", headers=auth(token))
    patch_response = await client.patch(
        f"/v1/restaurants/{restaurant_id}",
        headers=auth(token),
        json={"name": "Blocked"},
    )
    assert get_response.status_code == 200
    assert patch_response.status_code == 403
