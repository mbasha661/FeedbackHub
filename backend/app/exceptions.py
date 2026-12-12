"""Application exceptions and their FastAPI handlers (all return `{"detail": "..."}`)."""

from fastapi import FastAPI, Request, status
from fastapi.responses import JSONResponse
from slowapi.errors import RateLimitExceeded


class AppError(Exception):
    """Base class for expected, client-facing errors."""

    status_code: int = status.HTTP_400_BAD_REQUEST
    default_detail: str = "Bad request"

    def __init__(self, detail: str | None = None, headers: dict[str, str] | None = None) -> None:
        self.detail = detail or self.default_detail
        self.headers = headers
        super().__init__(self.detail)


class NotFoundError(AppError):
    """Resource does not exist (404)."""

    status_code = status.HTTP_404_NOT_FOUND
    default_detail = "Not found"


class ConflictError(AppError):
    """Request conflicts with the current resource state (409)."""

    status_code = status.HTTP_409_CONFLICT
    default_detail = "Conflict"


class ForbiddenError(AppError):
    """Credential was supplied but is wrong (403)."""

    status_code = status.HTTP_403_FORBIDDEN
    default_detail = "Forbidden"


class RateLimitError(AppError):
    """Too many requests (429)."""

    status_code = status.HTTP_429_TOO_MANY_REQUESTS
    default_detail = "Rate limit exceeded"


class UnauthorizedError(AppError):
    """Credential is missing or invalid (401)."""

    status_code = status.HTTP_401_UNAUTHORIZED
    default_detail = "Unauthorized"


async def app_error_handler(request: Request, exc: Exception) -> JSONResponse:
    """Convert an AppError into a JSON response with its status code."""
    if not isinstance(exc, AppError):  # pragma: no cover - registered only for AppError
        raise exc
    return JSONResponse(
        status_code=exc.status_code,
        content={"detail": exc.detail},
        headers=exc.headers,
    )


async def rate_limit_exceeded_handler(request: Request, exc: Exception) -> JSONResponse:
    """Return 429 with `{"detail": "..."}` (slowapi's default body uses `error`)."""
    limit = exc.detail if isinstance(exc, RateLimitExceeded) else "rate limit"
    return JSONResponse(
        status_code=status.HTTP_429_TOO_MANY_REQUESTS,
        content={"detail": f"Rate limit exceeded: {limit}"},
    )


def register_exception_handlers(app: FastAPI) -> None:
    """Attach the application's exception handlers (AppError, RateLimitExceeded)."""
    app.add_exception_handler(AppError, app_error_handler)
    app.add_exception_handler(RateLimitExceeded, rate_limit_exceeded_handler)
