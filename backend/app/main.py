"""FastAPI application factory and entrypoint (`uvicorn app.main:app`)."""

import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.config import get_settings
from app.dependencies import get_db
from app.exceptions import register_exception_handlers
from app.logging_config import setup_logging
from app.routers import admin, ai, forms, insights, public, responses, templates
from app.security.middleware import BodySizeLimitMiddleware, SecurityHeadersMiddleware
from app.security.rate_limit import limiter
from app.services import sentiment_service

logger = logging.getLogger(__name__)

API_PREFIX = "/api/v1"


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    """Startup/shutdown hook. Re-applies logging so uvicorn's own handlers get the filter."""
    setup_logging(get_settings().log_level)
    logger.info("FeedbackHub API starting")
    try:
        queued = sentiment_service.startup_sweep()
        if queued:
            logger.info("Re-queued %d pending sentiment analyses", queued)
    except Exception as exc:  # never block startup on the sweep
        logger.warning("Sentiment startup sweep failed (%s)", type(exc).__name__)
    sweeper = sentiment_service.start_periodic_sweep()
    try:
        yield
    finally:
        if sweeper is not None:
            sweeper.stop()
        logger.info("FeedbackHub API stopping")


def create_app() -> FastAPI:
    """
    Build the FastAPI application.

    Returns:
        Configured FastAPI instance with CORS, rate limiting, error handlers and routers
    """
    settings = get_settings()
    setup_logging(settings.log_level)

    docs = settings.docs_enabled  # interactive docs and the schema only in development
    app = FastAPI(
        title="FeedbackHub API",
        version="1.1.0",
        lifespan=lifespan,
        docs_url="/docs" if docs else None,
        redoc_url="/redoc" if docs else None,
        openapi_url="/openapi.json" if docs else None,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=False,
        allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
        allow_headers=["Content-Type", "X-Manage-Token", "X-Admin-Key"],
        expose_headers=["Content-Disposition"],
    )
    app.add_middleware(BodySizeLimitMiddleware)
    app.add_middleware(SecurityHeadersMiddleware)  # outermost: also covers 413 and CORS replies

    app.state.limiter = limiter
    register_exception_handlers(app)  # AppError -> {detail}, RateLimitExceeded -> 429

    @app.get("/health", tags=["health"])
    def health(db: Session = Depends(get_db)) -> JSONResponse:
        """Liveness check plus a `SELECT 1` database ping. Returns 503 if the DB is down."""
        try:
            db.execute(text("SELECT 1"))
        except Exception as exc:
            logger.warning("Health check: database ping failed (%s)", type(exc).__name__)
            return JSONResponse(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                content={"status": "ok", "database": "error"},
            )
        return JSONResponse(content={"status": "ok", "database": "ok"})

    for router_module in (forms, responses, insights, ai, templates, public, admin):
        app.include_router(router_module.router, prefix=API_PREFIX)

    return app


app = create_app()
