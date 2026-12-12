"""Shared FastAPI dependencies."""

import hashlib
import hmac
from uuid import UUID

from fastapi import Depends, Header, Request
from sqlalchemy.orm import Session

from app.config import get_settings
from app.database import get_db
from app.exceptions import ForbiddenError, NotFoundError, UnauthorizedError
from app.models import Form
from app.security.admin_key import require_admin
from app.security.manage_token import verify_token
from app.security.rate_limit import normalize_ip

__all__ = ["get_db", "get_ip_hash", "require_admin", "require_manage_token"]


def require_manage_token(
    form_id: UUID,
    x_manage_token: str | None = Header(default=None),
    db: Session = Depends(get_db),
) -> Form:
    """
    Load a form and check the caller's `X-Manage-Token` header.

    Args:
        form_id: Form id from the path
        x_manage_token: Plaintext manage token from the header
        db: Database session

    Returns:
        The Form the token controls

    Raises:
        NotFoundError: the form does not exist (404)
        UnauthorizedError: no token supplied (401)
        ForbiddenError: the token is wrong (403)
    """
    form = db.get(Form, form_id)
    if form is None:
        raise NotFoundError("Form not found")
    if not x_manage_token:
        raise UnauthorizedError("Manage token required")
    if not verify_token(x_manage_token, form.manage_token_hash):
        raise ForbiddenError("Invalid manage token")
    return form


def get_ip_hash(request: Request) -> str:
    """
    Return a keyed hash of the client IP (the raw IP is never stored).

    IPv6 addresses are truncated to their /64 network first.

    Args:
        request: Incoming request

    Returns:
        Hex digest of HMAC-SHA256(key=IP_HASH_SALT, msg=normalized client host)
    """
    host = normalize_ip(request.client.host) if request.client else "unknown"
    key = get_settings().ip_hash_salt.encode()
    return hmac.new(key, host.encode(), hashlib.sha256).hexdigest()
