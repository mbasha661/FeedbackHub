"""Admin API key dependency (`X-Admin-Key` header)."""

import secrets

from fastapi import Header

from app.config import get_settings
from app.exceptions import UnauthorizedError


def require_admin(x_admin_key: str | None = Header(default=None)) -> None:
    """
    Require a valid `X-Admin-Key` header.

    Raises:
        UnauthorizedError: if the header is missing or does not match ADMIN_API_KEY (401)
    """
    if not x_admin_key:
        raise UnauthorizedError("Admin key required")
    expected = get_settings().admin_api_key
    if not secrets.compare_digest(x_admin_key.encode("utf-8"), expected.encode("utf-8")):
        raise UnauthorizedError("Invalid admin key")
