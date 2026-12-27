async def test_preflight_allows_only_known_methods_and_headers(client):
    response = await client.options(
        "/v1/auth/login",
        headers={
            "Origin": "http://localhost:5173",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "authorization,content-type",
        },
    )
    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == "http://localhost:5173"
    assert response.headers["access-control-allow-credentials"] == "true"

    methods = {part.strip() for part in response.headers["access-control-allow-methods"].split(",")}
    headers = {
        part.strip().lower()
        for part in response.headers["access-control-allow-headers"].split(",")
    }
    assert methods == {"GET", "POST", "PUT", "PATCH", "DELETE"}
    assert {"authorization", "content-type"} <= headers
    assert "*" not in methods
    assert "*" not in headers


async def test_preflight_rejects_an_unknown_method(client):
    response = await client.options(
        "/v1/auth/login",
        headers={
            "Origin": "http://localhost:5173",
            "Access-Control-Request-Method": "TRACE",
        },
    )
    assert response.status_code == 400
    assert response.text == "Disallowed CORS method"
    methods = {part.strip() for part in response.headers["access-control-allow-methods"].split(",")}
    assert "TRACE" not in methods


async def test_preflight_rejects_an_unknown_header(client):
    response = await client.options(
        "/v1/auth/login",
        headers={
            "Origin": "http://localhost:5173",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "X-Custom",
        },
    )
    assert response.status_code == 400
    assert response.text == "Disallowed CORS headers"


async def test_unknown_origin_is_not_reflected(client):
    response = await client.get("/healthz", headers={"Origin": "https://evil.example"})
    assert response.status_code == 200
    assert "access-control-allow-origin" not in response.headers
