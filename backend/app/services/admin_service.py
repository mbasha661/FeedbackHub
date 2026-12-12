"""Admin panel queries and actions (stats, list/search, force-close, delete any form)."""

from __future__ import annotations

import datetime as dt
import logging
from typing import Any
from uuid import UUID

from sqlalchemy import Select, delete, func, or_, select
from sqlalchemy.orm import Session

from app.exceptions import ConflictError, NotFoundError
from app.models import Form, FormStatus, Response
from app.schemas.admin import AdminFormRow, AdminStats
from app.schemas.common import Page

logger = logging.getLogger(__name__)

LIKE_ESCAPE = "\\"


def escape_like(term: str) -> str:
    """
    Escape LIKE/ILIKE wildcards so user input matches literally.

    Args:
        term: Raw search text

    Returns:
        The text with `\\`, `%` and `_` escaped using a backslash
    """
    return (
        term.replace(LIKE_ESCAPE, LIKE_ESCAPE * 2)
        .replace("%", LIKE_ESCAPE + "%")
        .replace("_", LIKE_ESCAPE + "_")
    )


def get_stats(db: Session, now: dt.datetime | None = None) -> AdminStats:
    """
    Compute platform-wide counters in one round trip.

    Args:
        db: Database session
        now: Reference time for the 7-day window (defaults to the current UTC time)

    Returns:
        AdminStats
    """
    now = now or dt.datetime.now(dt.UTC)
    since = now - dt.timedelta(days=7)
    row = db.execute(
        select(
            select(func.count(Form.id)).scalar_subquery(),
            select(func.count(Form.id))
            .where(Form.status == FormStatus.PUBLISHED)
            .scalar_subquery(),
            select(func.count(Response.id)).scalar_subquery(),
            select(func.count(Response.id)).where(Response.submitted_at >= since).scalar_subquery(),
        )
    ).one()
    return AdminStats(
        total_forms=int(row[0]),
        published_forms=int(row[1]),
        total_responses=int(row[2]),
        responses_last_7_days=int(row[3]),
    )


def _rows_query() -> Select[UUID, str, str, FormStatus, bool, Any, dt.datetime]:
    """Base SELECT of admin rows; the response count is a correlated scalar subquery."""
    response_count = (
        select(func.count(Response.id))
        .where(Response.form_id == Form.id)
        .correlate(Form)
        .scalar_subquery()
    )
    return select(
        Form.id,
        Form.slug,
        Form.title,
        Form.status,
        Form.admin_locked,
        response_count.label("response_count"),
        Form.created_at,
    )


def _to_row(row: Any) -> AdminFormRow:
    """Build an AdminFormRow from a `_rows_query` result row."""
    return AdminFormRow(
        id=row.id,
        slug=row.slug,
        title=row.title,
        status=row.status,
        admin_locked=bool(row.admin_locked),
        response_count=int(row.response_count),
        created_at=row.created_at,
    )


def list_forms(
    db: Session,
    q: str | None,
    status: FormStatus | None,
    page: int,
    page_size: int,
) -> Page[AdminFormRow]:
    """
    List any form, newest first, with optional title/slug search and status filter.

    Args:
        db: Database session
        q: Case-insensitive search on title or slug (wildcards in it are matched literally)
        status: Only forms with this status
        page: 1-based page number
        page_size: Rows per page (1-100)

    Returns:
        Page of AdminFormRow
    """
    filters = []
    term = (q or "").strip()
    if term:
        pattern = f"%{escape_like(term)}%"
        filters.append(
            or_(
                Form.title.ilike(pattern, escape=LIKE_ESCAPE),
                Form.slug.ilike(pattern, escape=LIKE_ESCAPE),
            )
        )
    if status is not None:
        filters.append(Form.status == status)

    total = db.execute(select(func.count(Form.id)).where(*filters)).scalar_one()
    rows = db.execute(
        _rows_query()
        .where(*filters)
        .order_by(Form.created_at.desc(), Form.id.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()
    items = [_to_row(row) for row in rows]
    return Page[AdminFormRow](items=items, total=int(total), page=page, page_size=page_size)


def get_form_row(db: Session, form_id: UUID) -> AdminFormRow:
    """
    Load one admin row.

    Raises:
        NotFoundError: the form does not exist (404)
    """
    row = db.execute(_rows_query().where(Form.id == form_id)).one_or_none()
    if row is None:
        raise NotFoundError("Form not found")
    return _to_row(row)


def close_form(db: Session, form_id: UUID) -> AdminFormRow:
    """
    Force-close a published form and set its admin lock (the owner cannot re-publish it).

    Args:
        db: Database session
        form_id: Form to close

    Returns:
        The updated AdminFormRow

    Raises:
        NotFoundError: the form does not exist (404)
        ConflictError: the form is not published (409)
    """
    form = db.get(Form, form_id, with_for_update=True)
    if form is None:
        raise NotFoundError("Form not found")
    if form.status != FormStatus.PUBLISHED:
        raise ConflictError(f"Only published forms can be closed (status is {form.status.value})")
    form.status = FormStatus.CLOSED
    form.closed_at = dt.datetime.now(dt.UTC)
    form.admin_locked = True
    db.commit()
    logger.info("Admin closed form %s", form_id)
    return get_form_row(db, form_id)


def unlock_form(db: Session, form_id: UUID) -> AdminFormRow:
    """
    Clear a form's admin lock. The status is left unchanged (a closed form stays closed).

    Args:
        db: Database session
        form_id: Form to unlock

    Returns:
        The updated AdminFormRow

    Raises:
        NotFoundError: the form does not exist (404)
    """
    form = db.get(Form, form_id, with_for_update=True)
    if form is None:
        raise NotFoundError("Form not found")
    form.admin_locked = False
    db.commit()
    logger.info("Admin unlocked form %s", form_id)
    return get_form_row(db, form_id)


def delete_form(db: Session, form_id: UUID) -> None:
    """
    Delete any form; the database cascades to questions, responses, answers and summaries.

    Raises:
        NotFoundError: the form does not exist (404)
    """
    deleted = db.execute(delete(Form).where(Form.id == form_id).returning(Form.id)).first()
    if deleted is None:
        db.rollback()
        raise NotFoundError("Form not found")
    db.commit()
    logger.info("Admin deleted form %s", form_id)
