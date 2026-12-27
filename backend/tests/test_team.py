import re
from datetime import datetime, timedelta, timezone

from sqlalchemy import select

from app.core.db import get_session_factory
from app.modules.restaurants.models import RestaurantJoinCode


async def register(client, email):
    response = await client.post(
        "/v1/auth/register",
        json={"email": email, "password": "S3cure-passw0rd", "full_name": email.split("@")[0]},
    )
    assert response.status_code == 201
    body = response.json()
    return body["tokens"]["access_token"], body["user"]["id"]


def auth(token):
    return {"Authorization": f"Bearer {token}"}


async def create_restaurant(client, token, name):
    response = await client.post(
        "/v1/restaurants/",
        headers=auth(token),
        json={"name": name},
    )
    assert response.status_code == 201
    return response.json()["id"]


async def create_code(client, restaurant_id, token, expires_in_minutes=5):
    response = await client.post(
        f"/v1/restaurants/{restaurant_id}/team/join-codes",
        headers=auth(token),
        json={"expires_in_minutes": expires_in_minutes},
    )
    assert response.status_code == 201, response.text
    return response.json()


async def request_join(client, token, code):
    return await client.post(
        "/v1/team/join-requests",
        headers=auth(token),
        json={"code": code},
    )


async def review_request(client, restaurant_id, token, request_id, decision):
    return await client.patch(
        f"/v1/restaurants/{restaurant_id}/team/join-requests/{request_id}",
        headers=auth(token),
        json={"decision": decision},
    )


async def test_join_code_is_reusable_and_owner_approves_each_request(client):
    owner_token, _ = await register(client, "owner@example.com")
    first_token, _ = await register(client, "first@example.com")
    second_token, _ = await register(client, "second@example.com")
    restaurant_id = await create_restaurant(client, owner_token, "Chez Foodly")
    generated = await create_code(client, restaurant_id, owner_token)
    assert re.fullmatch(r"[A-Z0-9]{3}-[A-Z0-9]{3}", generated["code"])

    first_request = await request_join(client, first_token, generated["code"].lower())
    second_request = await request_join(client, second_token, generated["code"])
    assert first_request.status_code == second_request.status_code == 202
    assert first_request.json()["status"] == second_request.json()["status"] == "pending"
    assert (await client.get("/v1/restaurants/", headers=auth(first_token))).json() == []

    team = await client.get(
        f"/v1/restaurants/{restaurant_id}/team", headers=auth(owner_token)
    )
    assert team.status_code == 200
    assert len(team.json()["pending_requests"]) == 2
    assert team.json()["join_code_expires_at"]

    approved = await review_request(
        client, restaurant_id, owner_token, first_request.json()["id"], "approve"
    )
    rejected = await review_request(
        client, restaurant_id, owner_token, second_request.json()["id"], "reject"
    )
    assert approved.status_code == 200
    assert approved.json()["status"] == "accepted"
    assert rejected.status_code == 200
    assert rejected.json()["status"] == "rejected"
    memberships = await client.get("/v1/restaurants/", headers=auth(first_token))
    assert memberships.json()[0]["my_role"] == "member"


async def test_regenerating_or_expiring_code_prevents_new_requests(client):
    owner_token, _ = await register(client, "owner@example.com")
    joiner_token, _ = await register(client, "joiner@example.com")
    restaurant_id = await create_restaurant(client, owner_token, "Chez Foodly")
    old_code = await create_code(client, restaurant_id, owner_token, 1440)
    new_code = await create_code(client, restaurant_id, owner_token)

    replaced = await request_join(client, joiner_token, old_code["code"])
    assert replaced.status_code == 404

    async with get_session_factory()() as session:
        code = await session.scalar(
            select(RestaurantJoinCode).where(
                RestaurantJoinCode.code_hash.is_not(None),
                RestaurantJoinCode.revoked_at.is_(None),
            )
        )
        assert code is not None
        code.expires_at = datetime.now(timezone.utc) - timedelta(seconds=1)
        await session.commit()

    expired = await request_join(client, joiner_token, new_code["code"])
    assert expired.status_code == 404
    assert expired.json()["error"]["code"] == "invalid_join_code"


async def test_non_string_join_code_returns_a_validation_error(client):
    token, _ = await register(client, "joiner@example.com")
    response = await client.post(
        "/v1/team/join-requests",
        headers=auth(token),
        json={"code": 123},
    )
    assert response.status_code == 422


async def test_owner_can_join_another_restaurant_and_transfer_ownership(client):
    first_owner_token, _ = await register(client, "first@example.com")
    second_owner_token, _ = await register(client, "second@example.com")
    await create_restaurant(client, first_owner_token, "First")
    second_restaurant = await create_restaurant(client, second_owner_token, "Second")
    code = await create_code(client, second_restaurant, second_owner_token)

    request = await request_join(client, first_owner_token, code["code"])
    assert request.status_code == 202
    approved = await review_request(
        client, second_restaurant, second_owner_token, request.json()["id"], "approve"
    )
    assert approved.status_code == 200
    rows = await client.get("/v1/restaurants/", headers=auth(first_owner_token))
    assert {(row["name"], row["my_role"]) for row in rows.json()} == {
        ("First", "owner"),
        ("Second", "member"),
    }

    denied = await client.post(
        f"/v1/restaurants/{second_restaurant}/team/transfer-ownership",
        headers=auth(first_owner_token),
        json={"new_owner_user_id": approved.json()["user_id"]},
    )
    assert denied.status_code == 403

    transferred = await client.post(
        f"/v1/restaurants/{second_restaurant}/team/transfer-ownership",
        headers=auth(second_owner_token),
        json={"new_owner_user_id": approved.json()["user_id"]},
    )
    assert transferred.status_code == 204
    new_owner_rows = await client.get("/v1/restaurants/", headers=auth(first_owner_token))
    assert next(row for row in new_owner_rows.json() if row["id"] == second_restaurant)[
        "my_role"
    ] == "owner"
    old_owner_rows = await client.get("/v1/restaurants/", headers=auth(second_owner_token))
    assert next(row for row in old_owner_rows.json() if row["id"] == second_restaurant)[
        "my_role"
    ] == "member"


async def test_owner_only_code_management_and_member_leave(client):
    owner_token, _ = await register(client, "owner@example.com")
    member_token, member_id = await register(client, "member@example.com")
    restaurant_id = await create_restaurant(client, owner_token, "Chez Foodly")
    code = await create_code(client, restaurant_id, owner_token)
    request = await request_join(client, member_token, code["code"])
    assert request.status_code == 202
    assert (
        await review_request(
            client, restaurant_id, owner_token, request.json()["id"], "approve"
        )
    ).status_code == 200

    denied = await client.post(
        f"/v1/restaurants/{restaurant_id}/team/join-codes",
        headers=auth(member_token),
        json={"expires_in_minutes": 5},
    )
    assert denied.status_code == 403
    owner_leave = await client.delete(
        f"/v1/restaurants/{restaurant_id}/team/membership",
        headers=auth(owner_token),
    )
    assert owner_leave.status_code == 403

    left = await client.delete(
        f"/v1/restaurants/{restaurant_id}/team/membership",
        headers=auth(member_token),
    )
    assert left.status_code == 204
    no_longer_a_member = await client.get(
        f"/v1/restaurants/{restaurant_id}", headers=auth(member_token)
    )
    assert no_longer_a_member.status_code == 404
    assert member_id
