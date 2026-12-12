"""Form builder endpoints: /api/v1/forms (manage token, except create).

The /responses, /insights, /sentiment and /ai-summary sub-paths live in their own routers.
"""

import logging

from fastapi import APIRouter, Depends, Request, Response, status
from sqlalchemy.orm import Session

from app.dependencies import get_db, require_manage_token
from app.models import Form
from app.schemas.form import (
    CreateFormRequest,
    FormCreated,
    FormOut,
    FormUpdate,
    QuestionCreate,
    QuestionOrder,
    QuestionUpdate,
)
from app.schemas.question import QuestionOut
from app.security import limiter
from app.services import form_service

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/forms", tags=["forms"])


@router.post("", response_model=FormCreated, status_code=status.HTTP_201_CREATED)
@limiter.limit("20/hour")
def create_form(
    request: Request,
    data: CreateFormRequest,
    db: Session = Depends(get_db),
) -> FormCreated:
    """Create a draft form (optionally from a template). Returns the manage token once."""
    return form_service.create_form(db, data)


@router.get("/{form_id}", response_model=FormOut)
def get_form(
    form: Form = Depends(require_manage_token),
    db: Session = Depends(get_db),
) -> FormOut:
    """Get a form with its active questions and response count."""
    return form_service.get_form(db, form)


@router.put("/{form_id}", response_model=FormOut)
def update_form(
    data: FormUpdate,
    form: Form = Depends(require_manage_token),
    db: Session = Depends(get_db),
) -> FormOut:
    """Update the title, description and/or thank-you message."""
    return form_service.update_form(db, form, data)


@router.delete("/{form_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_form(
    form: Form = Depends(require_manage_token),
    db: Session = Depends(get_db),
) -> Response:
    """Delete a form and everything that belongs to it."""
    form_service.delete_form(db, form)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/{form_id}/publish", response_model=FormOut)
def publish_form(
    form: Form = Depends(require_manage_token),
    db: Session = Depends(get_db),
) -> FormOut:
    """Publish a draft or closed form (409 if already published or it has no questions)."""
    return form_service.publish_form(db, form)


@router.post("/{form_id}/close", response_model=FormOut)
def close_form(
    form: Form = Depends(require_manage_token),
    db: Session = Depends(get_db),
) -> FormOut:
    """Close a published form (409 otherwise)."""
    return form_service.close_form(db, form)


@router.post(
    "/{form_id}/duplicate", response_model=FormCreated, status_code=status.HTTP_201_CREATED
)
def duplicate_form(
    form: Form = Depends(require_manage_token),
    db: Session = Depends(get_db),
) -> FormCreated:
    """Copy the form as a new draft with a new slug and manage token (no responses)."""
    return form_service.duplicate_form(db, form)


@router.post(
    "/{form_id}/questions", response_model=QuestionOut, status_code=status.HTTP_201_CREATED
)
def add_question(
    data: QuestionCreate,
    form: Form = Depends(require_manage_token),
    db: Session = Depends(get_db),
) -> QuestionOut:
    """Append a question to the end of the form."""
    return form_service.add_question(db, form, data)


# Declared before /questions/{question_id} so "order" is not parsed as a question id.
@router.put("/{form_id}/questions/order", response_model=list[QuestionOut])
def reorder_questions(
    data: QuestionOrder,
    form: Form = Depends(require_manage_token),
    db: Session = Depends(get_db),
) -> list[QuestionOut]:
    """Reorder questions; the ids must be exactly the form's active questions (else 400)."""
    return form_service.reorder_questions(db, form, data)


@router.put("/{form_id}/questions/{question_id}", response_model=QuestionOut)
def update_question(
    question_id: int,
    data: QuestionUpdate,
    form: Form = Depends(require_manage_token),
    db: Session = Depends(get_db),
) -> QuestionOut:
    """Update a question (a type change clears or validates its options)."""
    return form_service.update_question(db, form, question_id, data)


@router.delete("/{form_id}/questions/{question_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_question(
    question_id: int,
    form: Form = Depends(require_manage_token),
    db: Session = Depends(get_db),
) -> Response:
    """Delete a question (hard delete, or soft delete if it already has answers)."""
    form_service.delete_question(db, form, question_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
