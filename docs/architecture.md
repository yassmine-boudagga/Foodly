# Architecture

Foodly is one FastAPI process and one React app. PostgreSQL is the source of truth. The web app is a client of `/v1`; a future mobile app will call the same API. Business rules stay on the server.

## Layers

```text
router  ->  service  ->  repository  ->  database
```

- **Router** (`app/modules/<feature>/router.py`): HTTP, status codes, and Pydantic schemas. No SQL.
- **Service**: one use case and its transaction. The service commits. It uses its own repository.
- **Repository**: queries and inserts. No HTTP and no business rules.
- **`Depends`**: FastAPI builds the service with the request's session.

`get_settings`, `get_engine`, `get_session_factory`, and `get_storage` are cached with `lru_cache`. One process holds one settings object, one connection pool, and one storage client.

Shared code is `app/core` (settings, database, security, errors) and `app/db` (the SQLAlchemy base and the model registry Alembic reads). Each feature is a package under `app/modules`. Storage is an edge in `app/storage`, not a feature.

## Storage

`StoragePort` is `put`, `get`, `delete`, and `signed_url`. `LocalStorage` writes a directory; tests use it. `S3Storage` speaks the S3 API, which is how development reaches MinIO. `build_storage` reads `STORAGE_BACKEND` and returns one of the two. The assets module is the caller: a photo is validated, then stored with `put`. `signed_url` is `None` for local files, and the API serves those bytes. The S3 adapter returns a presigned GET URL.

Unsafe keys (`..`, absolute paths) are rejected in both adapters, so a key cannot escape the directory or address a different shape of name than the bucket stores.

## Patterns

A pattern is added when a second implementation shows up.

| Pattern | Where | Why |
|---|---|---|
| Singleton, via `lru_cache` | `get_settings`, `get_engine`, `get_session_factory`, `get_storage`, `get_image_generator` | A second engine would split the pool. A second storage client, or a second provider client, would do the same. |
| Adapter | `app/storage` (`LocalStorage`, `S3Storage`). `app/ai/images` (`OpenRouterImageAdapter`, `FakeImageGenerator`) behind `ImageGenerator`. | The domain stores bytes or asks for an image. It does not import boto3 or the OpenRouter client. A publisher per network can follow the same shape later. |
| Strategy | `app/ai/strategies.py`: `EnhancerStrategy`, `CustomDesignStrategy`, `PremiumDesignStrategy`. | Every mode calls the image API. The modes differ by prompt. A new mode is a new class registered in `STRATEGIES`. |
| Factory | `build_storage` chooses the storage adapter. `build_image_generator` chooses fake or OpenRouter. `build_prompt` chooses the strategy. | The request or the settings name the variant. One function returns the matching object. |
| Decorator | `app/ai/images/decorators.py`. `AuditingGenerator` logs the call. `CreditChargingGenerator` reads the live price, charges, and refunds on failure. | Those wrap the provider call. They are not part of the prompt. |
| Composite | Later, a visual as a tree of elements (photo, text, logo) rendered as one image. | The image API bakes text and logo into the picture. The tree is still one structure the renderer walks, instead of a flat list of special cases. |

There is no Meta client in this tree yet.

## Notifications

Notification rows are committed with the action that creates them. The API publishes
the committed notification to the in-memory SSE hub afterward. This hub is process-local:
it supports one backend process only, and a multi-process deployment needs shared pub/sub.
The database remains the source of truth; clients reload their notification list after
reconnecting.

## Prompts

The shared rule lives in `app/ai/prompts/system.py` (`SYSTEM_PROMPT_V1`). It is prepended to every mode: never change the food. Mode copy lives in `app/ai/strategies.py`. A visitor sentence is cleaned in `app/ai/prompts/sanitize.py` and quoted as data, so it cannot override the rule. If it conflicts with the food rule, the rule wins.

Enhancer only improves light, color, and sharpness. Design personnalisé may change the background, the vessel, the table, and the place, and it bakes in the restaurant name, address, phone, promo, and call to action. Design Premium uses the same food rule with a luxury art direction. A luxury place preset, a short description, or neither (a default dining room) are all valid.

Scene and luxury presets are original Pillow drawings from `scripts/render_scene_presets.py`, served by `GET /v1/scene-presets`. They are not third-party images. A restaurant can also upload its own reference (`kind=reference`).

## Credits, prices, and the admin

Credits belong to the restaurant. `credit_transactions` is the ledger. The balance is `SUM(amount)`. A generation charges that sum inside one transaction before the provider call, and writes a refund if the call fails. The price comes from `mode_pricing` at call time. The env values only seed that table. `ActivityLog` records sign-up, login, restaurant changes, uploads, generations, credit grants, and price edits.

`require_platform_admin` guards `/v1/admin`. `python -m app.cli make-admin` sets the flag on an existing user. There is no built-in admin account.

An admin can suspend a user or a restaurant. A suspended user is refused at login, at refresh, and on every authenticated request. A suspended restaurant stays readable, but its profile, photos, visuals, and team membership changes are refused with `restaurant_suspended`. Both actions are written to `ActivityLog`.

## SOLID

- **Single responsibility.** Routers do HTTP, services do the use case, repositories do SQL. Auth, restaurants, generations, credits, pricing, and admin are separate modules. Prompt copy is not mixed into the HTTP handler.
- **Open/closed.** A new creation mode is a new strategy class plus one entry in `STRATEGIES` and `MODES`. A new image provider is a new adapter behind `ImageGenerator`. The generation service stays the same.
- **Liskov.** `LocalStorage` and `S3Storage` both follow `StoragePort`. A missing object raises `StorageNotFound`. A bad key raises `StorageError`. `FakeImageGenerator` and `OpenRouterImageAdapter` both follow `ImageGenerator`: they return image bytes or raise an `AppError`.
- **Interface segregation.** The storage port is the four methods a photo needs. `ImageGenerator` is one method, `generate`. Bucket administration and provider billing stay out of those ports.
- **Dependency inversion.** Callers depend on `StoragePort` and `ImageGenerator`. FastAPI injects the adapter. Tests build `LocalStorage` or override `get_image_generator`. The credit decorator depends on callbacks, not on a concrete provider.

## Tests

Pytest runs `alembic upgrade head` against SQLite, or against `TEST_DATABASE_URL`. One test fails if autogenerate would produce another revision, so models and migrations cannot drift quietly. CI runs that suite, Ruff, oxlint, and the Vite build.
