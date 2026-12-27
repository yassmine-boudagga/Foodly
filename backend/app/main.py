from fastapi import FastAPI, Request
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from app.ai.presets.router import router as presets_router
from app.core.config import get_settings
from app.core.db import get_engine
from app.core.errors import AppError
from app.modules.admin.router import router as admin_router
from app.modules.assets.router import router as assets_router
from app.modules.auth.router import router as auth_router
from app.modules.credits.router import router as credits_router
from app.modules.generations.router import public_router as public_generations_router
from app.modules.generations.router import router as generations_router
from app.modules.notifications.router import router as notifications_router
from app.modules.pricing.router import router as pricing_router
from app.modules.restaurants.router import router as restaurants_router
from app.modules.restaurants.router import team_router


def create_app() -> FastAPI:
    settings = get_settings()
    is_prod = settings.env == "prod"

    app = FastAPI(
        title="Foodly API",
        version="0.1.0",
        docs_url=None if is_prod else "/docs",
        redoc_url=None,
        openapi_url=None if is_prod else "/openapi.json",
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
        allow_headers=["Authorization", "Content-Type", "Accept"],
    )

    @app.exception_handler(AppError)
    async def handle_app_error(_: Request, exc: AppError):
        headers = {"WWW-Authenticate": "Bearer"} if exc.status_code == 401 else None
        error = {"code": exc.code, "message": exc.message}
        if hasattr(exc, "reason"):
            error["reason"] = exc.reason
        return JSONResponse(
            status_code=exc.status_code,
            content={"error": error},
            headers=headers,
        )

    @app.exception_handler(RequestValidationError)
    async def handle_validation_error(_: Request, exc: RequestValidationError):
        details = jsonable_encoder(exc.errors(), custom_encoder={Exception: str})
        return JSONResponse(
            status_code=422,
            content={"error": {"code": "validation_error", "message": "Invalid request.",
                               "details": details}},
        )

    app.include_router(auth_router, prefix="/v1")
    app.include_router(restaurants_router, prefix="/v1")
    app.include_router(team_router, prefix="/v1")
    app.include_router(assets_router, prefix="/v1")
    app.include_router(credits_router, prefix="/v1")
    app.include_router(generations_router, prefix="/v1")
    app.include_router(notifications_router, prefix="/v1")
    app.include_router(public_generations_router, prefix="/v1")
    app.include_router(pricing_router, prefix="/v1")
    app.include_router(presets_router, prefix="/v1")
    app.include_router(admin_router, prefix="/v1")

    @app.get("/healthz", tags=["ops"])
    async def healthz():
        return {"status": "ok"}

    @app.get("/readyz", tags=["ops"])
    async def readyz():
        try:
            async with get_engine().connect() as conn:
                await conn.execute(text("SELECT 1"))
        except SQLAlchemyError:
            return JSONResponse(status_code=503, content={"status": "database_unavailable"})
        return {"status": "ready"}

    return app


app = create_app()
