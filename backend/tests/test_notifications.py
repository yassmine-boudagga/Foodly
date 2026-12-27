import uuid

from app.modules.notifications.hub import notification_hub


async def register(client, email):
    response = await client.post(
        "/v1/auth/register",
        json={
            "email": email,
            "password": "S3cure-passw0rd",
            "full_name": email.split("@")[0],
        },
    )
    assert response.status_code == 201
    body = response.json()
    return body["tokens"]["access_token"], body["user"]["id"]


def auth(token):
    return {"Authorization": f"Bearer {token}"}


async def create_restaurant(client, token):
    response = await client.post(
        "/v1/restaurants/",
        headers=auth(token),
        json={"name": "Chez Foodly"},
    )
    assert response.status_code == 201
    return response.json()["id"]


async def create_code(client, restaurant_id, token):
    response = await client.post(
        f"/v1/restaurants/{restaurant_id}/team/join-codes",
        headers=auth(token),
        json={"expires_in_minutes": 5},
    )
    assert response.status_code == 201
    return response.json()["code"]


async def request_join(client, token, code):
    response = await client.post(
        "/v1/team/join-requests",
        headers=auth(token),
        json={"code": code},
    )
    assert response.status_code == 202
    return response.json()["id"]


async def review(client, restaurant_id, token, request_id, decision):
    response = await client.patch(
        f"/v1/restaurants/{restaurant_id}/team/join-requests/{request_id}",
        headers=auth(token),
        json={"decision": decision},
    )
    assert response.status_code == 200


async def list_notifications(client, token):
    response = await client.get("/v1/notifications/", headers=auth(token))
    assert response.status_code == 200
    return response.json()


async def test_all_team_events_create_notifications_for_the_recipient(client):
    owner_token, _ = await register(client, "owner@example.com")
    accepter_token, _ = await register(client, "accepter@example.com")
    rejecter_token, _ = await register(client, "rejecter@example.com")
    removed_token, removed_id = await register(client, "removed@example.com")
    leaver_token, _ = await register(client, "leaver@example.com")
    transferee_token, transferee_id = await register(client, "transferee@example.com")
    restaurant_id = await create_restaurant(client, owner_token)
    code = await create_code(client, restaurant_id, owner_token)

    accepter_request = await request_join(client, accepter_token, code)
    rejecter_request = await request_join(client, rejecter_token, code)
    removed_request = await request_join(client, removed_token, code)
    leaver_request = await request_join(client, leaver_token, code)
    transfer_request = await request_join(client, transferee_token, code)
    for request_id, decision in (
        (accepter_request, "approve"),
        (rejecter_request, "reject"),
        (removed_request, "approve"),
        (leaver_request, "approve"),
        (transfer_request, "approve"),
    ):
        await review(client, restaurant_id, owner_token, request_id, decision)

    owner_types = {
        item["type"] for item in (await list_notifications(client, owner_token))["items"]
    }
    assert "team.join_requested" in owner_types
    assert {
        item["type"] for item in (await list_notifications(client, accepter_token))["items"]
    } == {"team.join_request_accepted"}
    assert {
        item["type"] for item in (await list_notifications(client, rejecter_token))["items"]
    } == {"team.join_request_rejected"}

    removed = await client.delete(
        f"/v1/restaurants/{restaurant_id}/team/members/{removed_id}",
        headers=auth(owner_token),
    )
    assert removed.status_code == 204
    assert {
        item["type"] for item in (await list_notifications(client, removed_token))["items"]
    } == {"team.join_request_accepted", "team.member_removed"}

    left = await client.delete(
        f"/v1/restaurants/{restaurant_id}/team/membership",
        headers=auth(leaver_token),
    )
    assert left.status_code == 204
    owner_types = {
        item["type"] for item in (await list_notifications(client, owner_token))["items"]
    }
    assert "team.member_left" in owner_types

    transferred = await client.post(
        f"/v1/restaurants/{restaurant_id}/team/transfer-ownership",
        headers=auth(owner_token),
        json={"new_owner_user_id": transferee_id},
    )
    assert transferred.status_code == 204
    assert {
        item["type"] for item in (await list_notifications(client, transferee_token))["items"]
    } == {"team.join_request_accepted", "team.ownership_transferred"}


async def test_notifications_are_private_paginated_and_markable_as_read(client):
    owner_token, _ = await register(client, "owner@example.com")
    first_token, _ = await register(client, "first@example.com")
    second_token, _ = await register(client, "second@example.com")
    restaurant_id = await create_restaurant(client, owner_token)
    code = await create_code(client, restaurant_id, owner_token)
    await request_join(client, first_token, code)
    await request_join(client, second_token, code)

    page = await client.get(
        "/v1/notifications/?limit=1&offset=0",
        headers=auth(owner_token),
    )
    assert page.status_code == 200
    assert page.json()["total"] == 2
    assert len(page.json()["items"]) == 1
    notification_id = page.json()["items"][0]["id"]

    count = await client.get("/v1/notifications/unread-count", headers=auth(owner_token))
    assert count.json()["count"] == 2
    outsider_list = await list_notifications(client, first_token)
    assert outsider_list["total"] == 0
    outsider_read = await client.patch(
        f"/v1/notifications/{notification_id}/read",
        headers=auth(first_token),
    )
    assert outsider_read.status_code == 404

    read = await client.patch(
        f"/v1/notifications/{notification_id}/read",
        headers=auth(owner_token),
    )
    assert read.status_code == 200
    assert read.json()["read_at"]
    all_read = await client.patch("/v1/notifications/read-all", headers=auth(owner_token))
    assert all_read.status_code == 200
    assert all_read.json()["updated"] == 1
    count = await client.get("/v1/notifications/unread-count", headers=auth(owner_token))
    assert count.json()["count"] == 0


async def test_notification_stream_requires_valid_bearer_auth(client):
    missing = await client.get("/v1/notifications/stream")
    invalid = await client.get(
        "/v1/notifications/stream",
        headers={"Authorization": "Bearer not-a-token"},
    )
    assert missing.status_code == invalid.status_code == 401


async def test_notification_hub_unsubscribes_and_fans_out_per_user():
    recipient_id = uuid.uuid4()
    other_user_id = uuid.uuid4()
    queue = notification_hub.subscribe(recipient_id)
    notification_hub.publish(recipient_id, {"id": "test-notification"})
    assert await queue.get() == {
        "event": "notification",
        "data": {"id": "test-notification"},
    }
    assert not notification_hub._subscribers.get(other_user_id)
    notification_hub.unsubscribe(recipient_id, queue)
    assert recipient_id not in notification_hub._subscribers
