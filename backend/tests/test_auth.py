import pytest

EMAIL = "chef@example.com"
PASSWORD = "S3cure-passw0rd"


async def register(client, email=EMAIL, password=PASSWORD, **extra):
    return await client.post(
        "/v1/auth/register", json={"email": email, "password": password, **extra}
    )


async def test_register_returns_user_and_tokens(client):
    r = await register(client, full_name="Chef Test")
    assert r.status_code == 201
    body = r.json()
    assert body["user"]["email"] == EMAIL
    assert body["user"]["full_name"] == "Chef Test"
    assert "password" not in body["user"] and "password_hash" not in body["user"]
    assert body["tokens"]["access_token"] and body["tokens"]["refresh_token"]


async def test_register_normalizes_email_and_rejects_duplicates(client):
    assert (await register(client, email="Chef@Example.com")).status_code == 201
    r = await register(client, email="  chef@example.com ")
    assert r.status_code == 409
    assert r.json()["error"]["code"] == "email_already_registered"


async def test_register_validates_input(client):
    r = await register(client, password="short")
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "validation_error"
    r = await register(client, email="not-an-email")
    assert r.status_code == 422


async def test_login_success_and_me(client):
    await register(client)
    r = await client.post("/v1/auth/login", json={"email": EMAIL, "password": PASSWORD})
    assert r.status_code == 200
    token = r.json()["tokens"]["access_token"]
    me = await client.get("/v1/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me.status_code == 200
    assert me.json()["email"] == EMAIL


@pytest.mark.parametrize(
    "email,password", [(EMAIL, "wrong-password"), ("nobody@example.com", PASSWORD)]
)
async def test_login_failure_is_generic(client, email, password):
    await register(client)
    r = await client.post("/v1/auth/login", json={"email": email, "password": password})
    assert r.status_code == 401
    assert r.json()["error"]["code"] == "invalid_credentials"
    assert r.headers["www-authenticate"] == "Bearer"


async def test_me_requires_valid_token(client):
    assert (await client.get("/v1/auth/me")).status_code == 401
    r = await client.get("/v1/auth/me", headers={"Authorization": "Bearer garbage"})
    assert r.status_code == 401


async def test_refresh_rotates_token(client):
    first = (await register(client)).json()["tokens"]
    r = await client.post("/v1/auth/refresh", json={"refresh_token": first["refresh_token"]})
    assert r.status_code == 200
    second = r.json()
    assert second["refresh_token"] != first["refresh_token"]
    me = await client.get(
        "/v1/auth/me", headers={"Authorization": f"Bearer {second['access_token']}"}
    )
    assert me.status_code == 200


async def test_reusing_a_refresh_token_revokes_the_whole_session(client):
    first = (await register(client)).json()["tokens"]
    second = (
        await client.post("/v1/auth/refresh", json={"refresh_token": first["refresh_token"]})
    ).json()

    # An attacker (or a bug) replays the old token: rejected, and the session dies.
    replay = await client.post("/v1/auth/refresh", json={"refresh_token": first["refresh_token"]})
    assert replay.status_code == 401

    legit = await client.post("/v1/auth/refresh", json={"refresh_token": second["refresh_token"]})
    assert legit.status_code == 401


async def test_logout_revokes_session(client):
    tokens = (await register(client)).json()["tokens"]
    r = await client.post("/v1/auth/logout", json={"refresh_token": tokens["refresh_token"]})
    assert r.status_code == 204
    again = await client.post("/v1/auth/refresh", json={"refresh_token": tokens["refresh_token"]})
    assert again.status_code == 401
    # Logging out twice (or with junk) is harmless.
    r = await client.post("/v1/auth/logout", json={"refresh_token": "x" * 40})
    assert r.status_code == 204


async def test_health_endpoints(client):
    assert (await client.get("/healthz")).json() == {"status": "ok"}
    assert (await client.get("/readyz")).json() == {"status": "ready"}


async def test_profile_update_and_password_change_revoke_other_sessions(client):
    registration = await register(client, full_name="Initial Name")
    current_tokens = registration.json()["tokens"]
    current_headers = {"Authorization": f"Bearer {current_tokens['access_token']}"}
    second_login = await client.post(
        "/v1/auth/login",
        json={"email": EMAIL, "password": PASSWORD},
    )
    other_tokens = second_login.json()["tokens"]

    updated = await client.patch(
        "/v1/auth/me",
        headers=current_headers,
        json={"full_name": "  Nouveau nom  "},
    )
    assert updated.status_code == 200
    assert updated.json()["full_name"] == "Nouveau nom"
    assert updated.json()["email"] == EMAIL

    mismatch = await client.post(
        "/v1/auth/change-password",
        headers=current_headers,
        json={
            "current_password": PASSWORD,
            "new_password": "Nouveau-passw0rd",
            "confirm_password": "Different-passw0rd",
            "refresh_token": current_tokens["refresh_token"],
        },
    )
    assert mismatch.status_code == 422
    invalid_current = await client.post(
        "/v1/auth/change-password",
        headers=current_headers,
        json={
            "current_password": "wrong-password",
            "new_password": "Nouveau-passw0rd",
            "confirm_password": "Nouveau-passw0rd",
            "refresh_token": current_tokens["refresh_token"],
        },
    )
    assert invalid_current.status_code == 400
    assert invalid_current.json()["error"]["code"] == "invalid_current_password"

    changed = await client.post(
        "/v1/auth/change-password",
        headers=current_headers,
        json={
            "current_password": PASSWORD,
            "new_password": "Nouveau-passw0rd",
            "confirm_password": "Nouveau-passw0rd",
            "refresh_token": current_tokens["refresh_token"],
        },
    )
    assert changed.status_code == 204
    retained = await client.post(
        "/v1/auth/refresh",
        json={"refresh_token": current_tokens["refresh_token"]},
    )
    assert retained.status_code == 200
    revoked = await client.post(
        "/v1/auth/refresh",
        json={"refresh_token": other_tokens["refresh_token"]},
    )
    assert revoked.status_code == 401
    assert (
        await client.post(
            "/v1/auth/login",
            json={"email": EMAIL, "password": PASSWORD},
        )
    ).status_code == 401
    assert (
        await client.post(
            "/v1/auth/login",
            json={"email": EMAIL, "password": "Nouveau-passw0rd"},
        )
    ).status_code == 200
