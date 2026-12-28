import uuid

from app.core.db import get_session_factory
from app.main import app
from app.modules.auth.models import User
from app.storage.dependencies import get_storage
from tests.test_assets import MemoryStorage, image_bytes


async def register(client, email):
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


async def test_admin_routes_are_forbidden_for_a_normal_user(client):
    token, _ = await register(client, "chef@example.com")
    headers = auth(token)
    stats = await client.get("/v1/admin/stats", headers=headers)
    pricing = await client.put("/v1/admin/pricing/enhancer", headers=headers, json={"credits": 3})
    assert stats.status_code == 403
    assert pricing.status_code == 403
    assert stats.json()["error"]["code"] == "forbidden"


async def test_credit_grant_pricing_stats_and_activity(client):
    storage = MemoryStorage()
    app.dependency_overrides[get_storage] = lambda: storage
    try:
        owner_token, owner_id = await register(client, "owner@example.com")
        await client.post(
            "/v1/auth/login",
            json={"email": "owner@example.com", "password": "S3cure-passw0rd"},
        )
        restaurant = await client.post(
            "/v1/restaurants/",
            headers=auth(owner_token),
            json={"name": "Le Petit Gourmet", "address": "Lyon", "phone": "0102030405"},
        )
        restaurant_id = restaurant.json()["id"]
        uploaded = await client.post(
            f"/v1/restaurants/{restaurant_id}/assets/",
            headers=auth(owner_token),
            files={"file": ("dish.jpg", image_bytes("JPEG"), "image/jpeg")},
        )
        assert uploaded.status_code == 201
        generated = await client.post(
            f"/v1/restaurants/{restaurant_id}/generations/",
            headers=auth(owner_token),
            json={"asset_id": uploaded.json()["id"], "mode": "enhancer"},
        )
        assert generated.status_code == 201, generated.text

        admin_token, admin_id = await register(client, "admin@example.com")
        await promote(admin_id)
        headers = auth(admin_token)

        denied = await client.put(
            "/v1/admin/pricing/enhancer",
            headers=auth(owner_token),
            json={"credits": 4},
        )
        assert denied.status_code == 403

        invalid = await client.put(
            "/v1/admin/pricing/enhancer", headers=headers, json={"credits": 101}
        )
        assert invalid.status_code == 422
        negative = await client.put(
            "/v1/admin/pricing/premium", headers=headers, json={"credits": -1}
        )
        assert negative.status_code == 422
        unknown = await client.put(
            "/v1/admin/pricing/poster", headers=headers, json={"credits": 1}
        )
        assert unknown.status_code == 404

        updated = await client.put(
            "/v1/admin/pricing/enhancer", headers=headers, json={"credits": 3}
        )
        assert updated.status_code == 200
        assert updated.json()["credits"] == 3

        public = await client.get("/v1/pricing/", headers=auth(owner_token))
        prices = {row["mode"]: row["credits"] for row in public.json()}
        assert prices == {"enhancer": 3, "custom": 1, "premium": 2}

        again = await client.post(
            f"/v1/restaurants/{restaurant_id}/generations/",
            headers=auth(owner_token),
            json={"asset_id": uploaded.json()["id"], "mode": "enhancer"},
        )
        assert again.status_code == 201, again.text
        assert again.json()["cost_credits"] == 3

        granted = await client.post(
            f"/v1/admin/restaurants/{restaurant_id}/credits",
            headers=headers,
            json={"amount": 4, "note": "Geste commercial"},
        )
        assert granted.status_code == 200, granted.text
        # Signup 5, first generation -1, second -3, grant +4.
        assert granted.json()["balance"] == 5

        stats = await client.get("/v1/admin/stats", headers=headers)
        assert stats.status_code == 200
        body = stats.json()
        assert body["users"] == 2
        assert body["restaurants"] == 1
        assert body["generations_total"] == 2
        assert body["generations_today"] == 2
        assert body["success_rate"] == 1
        assert body["credits_granted"] == 9
        assert body["credits_spent"] == 4
        assert len(body["generations_per_day"]) == 30
        assert sum(day["count"] for day in body["generations_per_day"]) == 2

        detail = await client.get(f"/v1/admin/restaurants/{restaurant_id}", headers=headers)
        assert detail.status_code == 200
        assert detail.json()["restaurant"]["balance"] == 5
        assert any(row["note"] == "Geste commercial" for row in detail.json()["credits"])

        user = await client.get(f"/v1/admin/users/{owner_id}", headers=headers)
        assert user.status_code == 200
        assert user.json()["user"]["email"] == "owner@example.com"

        activity = await client.get(
            "/v1/admin/activity", headers=headers, params={"action": "pricing.update"}
        )
        assert activity.status_code == 200
        entry = activity.json()["items"][0]
        assert entry["metadata"]["old_credits"] == 1
        assert entry["metadata"]["new_credits"] == 3

        feed = await client.get("/v1/admin/activity", headers=headers, params={"limit": 100})
        actions = {item["action"] for item in feed.json()["items"]}
        assert {
            "user.signup",
            "user.login",
            "restaurant.create",
            "asset.upload",
            "generation.succeeded",
            "credit.grant",
            "pricing.update",
        } <= actions
    finally:
        app.dependency_overrides.pop(get_storage, None)


async def test_admin_suspends_and_reactivates_a_user(client):
    user_token, user_id = await register(client, "chef@example.com")
    admin_token, admin_id = await register(client, "admin@example.com")
    await promote(admin_id)
    url = f"/v1/admin/users/{user_id}/status"
    credentials = {"email": "chef@example.com", "password": "S3cure-passw0rd"}

    denied = await client.put(url, headers=auth(user_token), json={"status": "suspended"})
    assert denied.status_code == 403
    invalid = await client.put(url, headers=auth(admin_token), json={"status": "banned"})
    assert invalid.status_code == 422
    unknown = await client.put(
        f"/v1/admin/users/{uuid.uuid4()}/status",
        headers=auth(admin_token),
        json={"status": "suspended"},
    )
    assert unknown.status_code == 404

    for _ in range(2):  # Repeating the same status is accepted but logged once.
        suspended = await client.put(
            url, headers=auth(admin_token), json={"status": "suspended"}
        )
        assert suspended.status_code == 200
        assert suspended.json()["status"] == "suspended"
    blocked = await client.get("/v1/restaurants/", headers=auth(user_token))
    login = await client.post("/v1/auth/login", json=credentials)
    assert blocked.status_code == login.status_code == 403
    assert blocked.json()["error"]["code"] == "account_suspended"
    assert login.json()["error"]["code"] == "account_suspended"

    active = await client.put(url, headers=auth(admin_token), json={"status": "active"})
    assert active.json()["status"] == "active"
    assert (await client.post("/v1/auth/login", json=credentials)).status_code == 200

    for action in ("user.suspend", "user.reactivate"):
        feed = await client.get(
            "/v1/admin/activity", headers=auth(admin_token), params={"action": action}
        )
        assert [row["target_id"] for row in feed.json()["items"]] == [user_id]


async def test_platform_admin_cannot_be_suspended(client):
    token, admin_id = await register(client, "admin@example.com")
    await promote(admin_id)
    response = await client.put(
        f"/v1/admin/users/{admin_id}/status",
        headers=auth(token),
        json={"status": "suspended"},
    )
    assert response.status_code == 403
    assert (await client.get("/v1/admin/stats", headers=auth(token))).status_code == 200


async def test_admin_suspends_and_reactivates_a_restaurant(client):
    owner_token, _ = await register(client, "owner@example.com")
    joiner_token, joiner_id = await register(client, "joiner@example.com")
    late_token, _ = await register(client, "late@example.com")
    admin_token, admin_id = await register(client, "admin@example.com")
    await promote(admin_id)
    created = await client.post(
        "/v1/restaurants/", headers=auth(owner_token), json={"name": "Le Petit Gourmet"}
    )
    restaurant_id = created.json()["id"]
    base = f"/v1/restaurants/{restaurant_id}"
    status_url = f"/v1/admin/restaurants/{restaurant_id}/status"
    code = await client.post(f"{base}/team/join-codes", headers=auth(owner_token), json={})
    joined = await client.post(
        "/v1/team/join-requests",
        headers=auth(joiner_token),
        json={"code": code.json()["code"]},
    )
    approve = {
        "url": f"{base}/team/join-requests/{joined.json()['id']}",
        "headers": auth(owner_token),
        "json": {"decision": "approve"},
    }

    denied = await client.put(
        status_url, headers=auth(owner_token), json={"status": "suspended"}
    )
    assert denied.status_code == 403
    suspended = await client.put(
        status_url, headers=auth(admin_token), json={"status": "suspended"}
    )
    assert suspended.status_code == 200
    assert suspended.json()["status"] == "suspended"
    assert suspended.json()["balance"] == 5

    assert (await client.get(base, headers=auth(owner_token))).status_code == 200
    blocked = [
        await client.patch(base, headers=auth(owner_token), json={"name": "Blocked"}),
        await client.post(
            "/v1/team/join-requests",
            headers=auth(late_token),
            json={"code": code.json()["code"]},
        ),
        await client.patch(**approve),
        await client.delete(f"{base}/team/members/{joiner_id}", headers=auth(owner_token)),
        await client.post(
            f"{base}/team/transfer-ownership",
            headers=auth(owner_token),
            json={"new_owner_user_id": joiner_id},
        ),
    ]
    for response in blocked:
        assert response.status_code == 403, response.text
        assert response.json()["error"]["code"] == "restaurant_suspended"

    active = await client.put(status_url, headers=auth(admin_token), json={"status": "active"})
    assert active.json()["status"] == "active"
    renamed = await client.patch(base, headers=auth(owner_token), json={"name": "Reopened"})
    assert renamed.status_code == 200
    assert (await client.patch(**approve)).status_code == 200

    detail = await client.get(
        f"/v1/admin/restaurants/{restaurant_id}", headers=auth(admin_token)
    )
    actions = {row["action"] for row in detail.json()["activity"]}
    assert {"restaurant.suspend", "restaurant.reactivate"} <= actions
