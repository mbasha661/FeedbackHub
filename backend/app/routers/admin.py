"""Admin endpoints: /api/v1/admin (X-Admin-Key on every route)."""

import logging
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.orm import Session

from app.dependencies import get_db
from app.models import FormStatus
from app.schemas.admin import AdminFormRow, AdminStats
from app.schemas.common import Page
from app.security.admin_key import require_admin
from app.security.rate_limit import admin_rate_limit
from app.services import admin_service

logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/admin",
    tags=["admin"],
    # the rate limit runs first, so failed admin-key guesses are limited too (30/minute per IP)
    dependencies=[Depends(admin_rate_limit), Depends(require_admin)],
)


@router.get("/stats", response_model=AdminStats, summary="Platform-wide counters")
def get_stats(db: Session = Depends(get_db)) -> AdminStats:
    """Return total/published forms, total responses and responses in the last 7 days."""
    return admin_service.get_stats(db)


@router.get("/forms", response_model=Page[AdminFormRow], summary="List and search all forms")
def list_forms(
    q: str | None = Query(default=None, max_length=200, description="Search title or slug"),
    form_status: FormStatus | None = Query(default=None, alias="status"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100, alias="pageSize"),
    db: Session = Depends(get_db),
) -> Page[AdminFormRow]:
    """List any form, newest first, optionally filtered by search text and status."""
    return admin_service.list_forms(db, q, form_status, page, page_size)


@router.post(
    "/forms/{form_id}/close",
    response_model=AdminFormRow,
    summary="Force-close a published form",
)
def close_form(form_id: UUID, db: Session = Depends(get_db)) -> AdminFormRow:
    """Close a published form and lock it so the owner cannot re-publish it (409 if it is
    draft or already closed)."""
    return admin_service.close_form(db, form_id)


@router.post(
    "/forms/{form_id}/unlock",
    response_model=AdminFormRow,
    summary="Remove the admin lock from a form",
)
def unlock_form(form_id: UUID, db: Session = Depends(get_db)) -> AdminFormRow:
    """Clear the admin lock so the owner may publish again; the status stays unchanged."""
    return admin_service.unlock_form(db, form_id)


@router.delete(
    "/forms/{form_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
    summary="Delete any form",
)
def delete_form(form_id: UUID, db: Session = Depends(get_db)) -> Response:
    """Delete a form and everything attached to it (cascade)."""
    admin_service.delete_form(db, form_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
