"""Response management: /api/v1/forms/{form_id}/responses (+ export.csv), manage token."""

from uuid import UUID

from fastapi import APIRouter, Depends, Query, status
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.dependencies import get_db, require_manage_token
from app.models import Form
from app.schemas.common import Page
from app.schemas.response import ResponseItem
from app.services import csv_export, response_service

router = APIRouter(prefix="/forms", tags=["responses"])


@router.get("/{form_id}/responses", response_model=Page[ResponseItem])
def list_responses(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100, alias="pageSize"),
    form: Form = Depends(require_manage_token),
    db: Session = Depends(get_db),
) -> Page[ResponseItem]:
    """List a form's responses, newest first (`page` >= 1, `pageSize` 1-100, default 20)."""
    rows, total = response_service.list_responses(db, form, page, page_size)
    return Page[ResponseItem](
        items=[response_service.to_item(r) for r in rows],
        total=total,
        page=page,
        page_size=page_size,
    )


# Declared before `/{response_id}` so "export.csv" is never parsed as a UUID.
@router.get(
    "/{form_id}/responses/export.csv",
    response_class=StreamingResponse,
    responses={200: {"content": {"text/csv": {}}, "description": "CSV file (UTF-8 with BOM)"}},
)
def export_responses_csv(form: Form = Depends(require_manage_token)) -> StreamingResponse:
    """Download every response as CSV (`<slug>-responses.csv`)."""
    filename = csv_export.export_filename(form.slug)
    return StreamingResponse(
        csv_export.generate_csv(form.id),
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "Cache-Control": "no-store",
        },
    )


@router.get("/{form_id}/responses/{response_id}", response_model=ResponseItem)
def get_response(
    response_id: UUID,
    form: Form = Depends(require_manage_token),
    db: Session = Depends(get_db),
) -> ResponseItem:
    """Return one response of the form (404 if it belongs to another form)."""
    return response_service.to_item(response_service.get_response(db, form, response_id))


@router.delete("/{form_id}/responses/{response_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_response(
    response_id: UUID,
    form: Form = Depends(require_manage_token),
    db: Session = Depends(get_db),
) -> None:
    """Delete one response and its answers."""
    response_service.delete_response(db, form, response_id)
