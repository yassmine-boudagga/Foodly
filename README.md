# Foodly

Foodly turns a restaurant photo into a marketing visual and, later, publishes it to Facebook and Instagram. The web app is React. The API is FastAPI, and it is the contract a future mobile client will call.

What runs today:

- accounts: register, login, refresh, logout, and `GET /v1/auth/me`
- restaurants: create, list, read, update, and soft-delete, with owner and member roles
- a storage port with a local filesystem adapter and an S3 adapter (MinIO in development)
- restaurant photos: upload, list, read, and delete JPEG, PNG, and WebP files. An owner can set one photo as the restaurant logo. A reference image uses the same upload with `kind=reference`
- three creation modes (Enhancer, Design personnalisé, Design Premium) that call an image provider, or a watermarked demo when no key is set
- a per-restaurant credit ledger, and a platform admin console for stats, users, restaurants, credits, prices, and the activity log

Scheduling and Meta publishing are not built yet. Layers, and where each design pattern lives, are in [docs/architecture.md](docs/architecture.md).

## Run locally on Windows

Prerequisites: [Docker Desktop](https://www.docker.com/products/docker-desktop/), Python 3.12 or newer, and Node.js 22. Open PowerShell in the repository folder.

Start Postgres, Redis, and MinIO:

```powershell
docker compose up -d
```

The Compose file uses the Chainguard MinIO image for local S3-compatible storage instead of the unavailable `minio/minio` Docker Hub image.

Backend, in a second window. `JWT_SECRET` in the copied `.env` must be at least 32 characters. Set `OPENROUTER_API_KEY` and `IMAGE_MODEL` in that file for a real generation, or leave `OPENROUTER_API_KEY` empty to keep the demo generator.

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements-dev.txt
Copy-Item .env.example .env
alembic upgrade head
uvicorn app.main:app --reload
```

If Windows blocks the activate script, run this once in that window and then activate again:

```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
```

Create an account in the app, then promote it. There is no built-in admin password. Run this from `backend` with the virtual environment activated:

```powershell
python -m app.cli make-admin owner@restaurant.com
```

Frontend, in a third window:

```powershell
cd frontend
npm install
npm run dev
```

Open the app at http://localhost:5173 and the API docs at http://localhost:8000/docs. After `make-admin`, sign in again and open http://localhost:5173/admin. MinIO's console is at http://localhost:9001 (user `foodly`, password `foodly-dev-password` unless you override `MINIO_ROOT_USER` and `MINIO_ROOT_PASSWORD`).

## API

Requires Python 3.12+.

```bash
docker compose up -d postgres
cd backend
python -m venv .venv
source .venv/bin/activate
pip install -r requirements-dev.txt
cp .env.example .env          # set JWT_SECRET to a long random value
alembic upgrade head
uvicorn app.main:app --reload
```

To try a real generation, set `OPENROUTER_API_KEY` and `IMAGE_MODEL` in `.env` (for example `IMAGE_MODEL=openai/gpt-image-2.6-sunburst`), then restart the API. Leave the key empty to keep the demo generator, which returns the photo with a DEMO band.

By default the API calls OpenRouter's `POST /api/v1/images` (`IMAGE_API=images`), which every image model serves. The source photo, the logo, and the scene references are sent as `input_references`, in the same order as the "Image 1, Image 2, ..." lines of the prompt. Photos larger than 2048 px or 4 MB are downscaled first. Custom and Premium use `IMAGE_ASPECT_RATIO` (default `4:5`, an Instagram portrait). Enhancer keeps the closest ratio to the original photo. `IMAGE_QUALITY` defaults to `high`. Set `IMAGE_API=chat` to use chat completions instead; only models that also output text (Gemini image models, `openai/gpt-5-image`) work there. List the models with `GET https://openrouter.ai/api/v1/models?output_modalities=image`.

`CREDITS_PER_GENERATION` (default 1) and `CREDITS_PER_PREMIUM_GENERATION` (default 2) only seed a new database. After that, change prices in the admin console under Tarifs. `SIGNUP_FREE_CREDITS` (default 5) is granted when a restaurant is created.

Promote an existing account. There is no built-in admin password:

```bash
cd backend
python -m app.cli make-admin owner@restaurant.com
```

Interactive docs: http://localhost:8000/docs

`docker compose up -d` also starts Redis and MinIO. The API does not use Redis yet. MinIO needs `MINIO_ROOT_USER` and `MINIO_ROOT_PASSWORD`. If you do not set them, Compose uses the local placeholders `foodly` and `foodly-dev-password`. Do not reuse those values outside a laptop. The matching `S3_*` variables are in `backend/.env.example`.

## Web

```bash
cd frontend
npm ci
npm run dev
```

Vite proxies `/api` to `http://localhost:8000`. The account page loads the signed-in user from `GET /v1/auth/me`.

## Checks

```bash
cd backend && ruff check . && pytest
cd frontend && npm run lint && npm run build
```

Pytest applies the Alembic migrations to a SQLite file. To use PostgreSQL instead, create a throwaway database and set `TEST_DATABASE_URL`:

```bash
TEST_DATABASE_URL=postgresql+asyncpg://foodly:foodly@localhost:55432/foodly_test pytest
```

GitHub Actions runs the same Ruff, pytest, oxlint, and Vite build commands on pull requests.

## Endpoints

| Method | Path | Purpose |
|---|---|---|
| POST | /v1/auth/register | Sign up, returns the user and tokens |
| POST | /v1/auth/login | Sign in, returns the user and tokens |
| POST | /v1/auth/refresh | Rotate the refresh token |
| POST | /v1/auth/logout | Revoke this login session |
| GET | /v1/auth/me | Current user (Bearer access token) |
| GET | /v1/restaurants/ | Restaurants the current user belongs to |
| POST | /v1/restaurants/ | Create a restaurant; the caller becomes owner |
| GET | /v1/restaurants/{id} | Read one restaurant the caller belongs to |
| PATCH | /v1/restaurants/{id} | Update a restaurant (owner) |
| DELETE | /v1/restaurants/{id} | Soft-delete a restaurant (owner) |
| POST | /v1/restaurants/{id}/logo | Set or clear `logo_asset_id` (owner). Body: `{"asset_id": "<uuid>" \| null}` |
| GET | /v1/restaurants/{id}/assets | List photos for a restaurant the caller belongs to |
| POST | /v1/restaurants/{id}/assets | Upload a JPEG, PNG, or WebP (member). Max size is `MAX_UPLOAD_BYTES` |
| GET | /v1/restaurants/{id}/assets/{asset_id} | One photo. `url` is presigned on S3, or the content route for local storage |
| GET | /v1/restaurants/{id}/assets/{asset_id}/content | The bytes, when storage is local (member) |
| DELETE | /v1/restaurants/{id}/assets/{asset_id} | Delete a photo (owner or the uploader) |
| GET | /v1/restaurants/{id}/credits | Shared credit balance |
| POST | /v1/restaurants/{id}/generations | Generate a visual. Body: `asset_id`, `mode` (`enhancer`, `custom`, `premium`), optional `image_format` (`original`, `story` 9:16, `square` 1:1, `landscape` 16:9; default `original` for Enhancer, `square` otherwise), `user_prompt`, `promo_message`, `cta`, `premium_description`, `references` |
| GET | /v1/restaurants/{id}/generations | Recent generations |
| GET | /v1/restaurants/{id}/generations/{gid} | One generation |
| DELETE | /v1/restaurants/{id}/generations/{gid} | Delete a visual, its image and its share link (owner or its creator) |
| GET | /v1/pricing | Current credit cost of each mode |
| GET | /v1/scene-presets | Built-in scene and luxury-place references |
| GET | /v1/scene-presets/{preset_id}/image | The preset PNG |
| GET | /v1/admin/stats | Platform stats (admin) |
| GET | /v1/admin/users | Users, with `q`, `limit`, `offset` |
| GET | /v1/admin/users/{id} | User, restaurants, recent activity |
| PUT | /v1/admin/users/{id}/status | Suspend or reactivate a user. Body: `status` (`active` or `suspended`). Admins cannot be suspended |
| GET | /v1/admin/restaurants | Restaurants and balances |
| GET | /v1/admin/restaurants/{id} | Restaurant, members, generations, ledger, activity |
| PUT | /v1/admin/restaurants/{id}/status | Suspend or reactivate a restaurant. Body: `status` |
| POST | /v1/admin/restaurants/{id}/credits | Grant or remove credits. Body: `amount`, `note` |
| GET | /v1/admin/pricing | Mode prices |
| PUT | /v1/admin/pricing/{mode} | Set a mode price, 0 to 100 credits |
| GET | /v1/admin/activity | Activity feed. Filters: `action`, `restaurant_id`, `actor_user_id` |
| GET | /healthz, /readyz | Liveness and database readiness |

## Changing the schema

1. Edit a model in `app/modules/<module>/models.py`. Import new model modules from `app/db/registry.py`.
2. `alembic revision --autogenerate -m "describe the change"`
3. Read the generated file. Autogenerate misses partial indexes, some defaults, and data moves.
4. `alembic upgrade head`

The test suite upgrades to head and fails if the models and the migrations disagree.
