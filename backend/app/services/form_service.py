"""Form builder business logic: forms, the publish state machine, questions and ordering."""

from __future__ import annotations

import logging
import secrets
from datetime import UTC, datetime
from uuid import UUID

from fastapi import status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.exceptions import AppError, ConflictError, NotFoundError
from app.models import Answer, Form, FormStatus, Question, Response
from app.schemas.form import (
    CHOICE_TYPES,
    MAX_QUESTIONS_PER_FORM,
    MAX_TITLE_LENGTH,
    CreateFormRequest,
    FormCreated,
    FormOut,
    FormUpdate,
    QuestionCreate,
    QuestionOrder,
    QuestionUpdate,
    validate_options,
)
from app.schemas.question import QuestionOut
from app.security import generate_manage_token
from app.services.templates import get_template

logger = logging.getLogger(__name__)

SLUG_LENGTH = 10
SLUG_MAX_ATTEMPTS = 10
COPY_SUFFIX = " (copy)"


class UnprocessableError(AppError):
    """Input is well-formed but breaks a business rule (422)."""

    status_code = 422  # literal: the starlette constant name differs across versions
    default_detail = "Unprocessable request"


class BadRequestError(AppError):
    """The request does not match the resource (400)."""

    status_code = status.HTTP_400_BAD_REQUEST
    default_detail = "Bad request"


# --------------------------------------------------------------------------- helpers


def _now() -> datetime:
    """Current UTC time (timezone-aware)."""
    return datetime.now(UTC)


def _new_slug(db: Session) -> str:
    """
    Generate a unique 10-char URL-safe slug, retrying on collision.

    Args:
        db: Database session

    Returns:
        A slug not used by any existing form

    Raises:
        RuntimeError: if no free slug is found after several attempts (practically impossible)
    """
    for _ in range(SLUG_MAX_ATTEMPTS):
        slug = secrets.token_urlsafe(8)[:SLUG_LENGTH]
        if db.scalar(select(Form.id).where(Form.slug == slug)) is None:
            return slug
        logger.warning("Slug collision; retrying")
    raise RuntimeError("Could not generate a unique form slug")


def _active_questions(form: Form) -> list[Question]:
    """Return the form's non-deleted questions in position order."""
    return sorted((q for q in form.questions if not q.is_deleted), key=lambda q: q.position)


def _renumber(form: Form, active_order: list[Question]) -> None:
    """
    Give active questions positions 0..n-1 in the given order and park soft-deleted ones after.

    Positions therefore stay unique per form (enforced here, not by a DB constraint).

    Args:
        form: The form whose questions are renumbered
        active_order: Active questions in their desired order
    """
    deleted = sorted((q for q in form.questions if q.is_deleted), key=lambda q: q.position)
    for position, question in enumerate([*active_order, *deleted]):
        question.position = position


def count_responses(db: Session, form_id: UUID) -> int:
    """
    Count a form's responses with a single COUNT query.

    Args:
        db: Database session
        form_id: Form id

    Returns:
        Number of responses
    """
    return db.scalar(select(func.count(Response.id)).where(Response.form_id == form_id)) or 0


def _has_answers(db: Session, question_id: int) -> bool:
    """Return True if at least one answer references the question."""
    stmt = select(Answer.id).where(Answer.question_id == question_id).limit(1)
    return db.scalar(stmt) is not None


def to_form_out(db: Session, form: Form, response_count: int | None = None) -> FormOut:
    """
    Serialize a form with its active questions and response count.

    Args:
        db: Database session
        form: Form to serialize
        response_count: Pre-computed count (skips the COUNT query when given)

    Returns:
        FormOut (never includes the manage token hash)
    """
    if response_count is None:
        response_count = count_responses(db, form.id)
    return FormOut(
        id=form.id,
        slug=form.slug,
        title=form.title,
        description=form.description,
        status=form.status,
        admin_locked=bool(form.admin_locked),
        thank_you_message=form.thank_you_message,
        questions=[QuestionOut.model_validate(q) for q in _active_questions(form)],
        response_count=response_count,
        created_at=form.created_at,
        updated_at=form.updated_at,
        published_at=form.published_at,
        closed_at=form.closed_at,
    )


def _form_created(db: Session, form: Form, token: str) -> FormCreated:
    """Build the one-time `FormCreated` payload with the manage and public URLs."""
    base_url = get_settings().public_base_url
    return FormCreated(
        form=to_form_out(db, form, response_count=0),
        manage_token=token,
        # fragment: browsers never send it to any server (no logs, no Referer)
        manage_url=f"{base_url}/manage/{form.id}#token={token}",
        public_url=f"{base_url}/f/{form.slug}",
    )


def _commit_and_refresh(db: Session, form: Form) -> None:
    """Commit the session and reload the form (server-side timestamps, question order)."""
    db.commit()
    db.refresh(form)


# --------------------------------------------------------------------------- forms


def create_form(db: Session, data: CreateFormRequest) -> FormCreated:
    """
    Create a draft form (optionally pre-filled from a template) and its manage token.

    Args:
        db: Database session
        data: Title, optional description and template id

    Returns:
        FormCreated with the plaintext manage token (shown once; only its hash is stored)

    Raises:
        UnprocessableError: the template id is unknown (422)
    """
    template = get_template(data.template)
    if template is None:
        raise UnprocessableError("Unknown template")

    token, token_hash = generate_manage_token()
    form = Form(
        slug=_new_slug(db),
        manage_token_hash=token_hash,
        title=data.title,
        description=data.description,
        status=FormStatus.DRAFT,
    )
    for position, item in enumerate(template.questions):
        form.questions.append(
            Question(
                type=item.type,
                label=item.label,
                help_text=item.help_text,
                required=item.required,
                options=validate_options(item.type, list(item.options)),
                position=position,
            )
        )
    db.add(form)
    _commit_and_refresh(db, form)
    logger.info("Created form %s from template %s", form.id, template.id)
    return _form_created(db, form, token)


def get_form(db: Session, form: Form) -> FormOut:
    """
    Return a form (already authorized by the manage-token dependency) as FormOut.

    Args:
        db: Database session
        form: The authorized form

    Returns:
        FormOut with active questions and response count
    """
    return to_form_out(db, form)


def update_form(db: Session, form: Form, data: FormUpdate) -> FormOut:
    """
    Update a form's title, description and/or thank-you message (only fields that were sent).

    Args:
        db: Database session
        form: The authorized form
        data: Fields to change

    Returns:
        The updated FormOut
    """
    changes = data.model_dump(exclude_unset=True)
    for field_name in ("title", "description", "thank_you_message"):
        if field_name in changes:
            setattr(form, field_name, changes[field_name])
    _commit_and_refresh(db, form)
    logger.info("Updated form %s", form.id)
    return to_form_out(db, form)


def delete_form(db: Session, form: Form) -> None:
    """
    Delete a form; the DB cascades to questions, responses, answers and summaries.

    Args:
        db: Database session
        form: The authorized form
    """
    form_id = form.id
    db.delete(form)
    db.commit()
    logger.info("Deleted form %s", form_id)


ADMIN_LOCKED_DETAIL = "This form was closed by an administrator"


def publish_form(db: Session, form: Form) -> FormOut:
    """
    Move a draft or closed form to published.

    Args:
        db: Database session
        form: The authorized form

    Returns:
        The published FormOut

    Raises:
        ConflictError: already published, locked by an administrator, or the form has no
            active questions (409)
    """
    if form.status == FormStatus.PUBLISHED:
        raise ConflictError("Form is already published")
    if form.admin_locked:
        raise ConflictError(ADMIN_LOCKED_DETAIL)
    if not _active_questions(form):
        raise ConflictError("Add at least one question before publishing")
    form.status = FormStatus.PUBLISHED
    form.published_at = _now()
    form.closed_at = None
    _commit_and_refresh(db, form)
    logger.info("Published form %s", form.id)
    return to_form_out(db, form)


def close_form(db: Session, form: Form) -> FormOut:
    """
    Move a published form to closed.

    Args:
        db: Database session
        form: The authorized form

    Returns:
        The closed FormOut

    Raises:
        ConflictError: the form is not published (409)
    """
    if form.status != FormStatus.PUBLISHED:
        raise ConflictError("Only published forms can be closed")
    form.status = FormStatus.CLOSED
    form.closed_at = _now()
    _commit_and_refresh(db, form)
    logger.info("Closed form %s", form.id)
    return to_form_out(db, form)


def duplicate_form(db: Session, form: Form) -> FormCreated:
    """
    Copy a form as a new draft with a new slug and manage token (active questions only,
    no responses).

    Args:
        db: Database session
        form: The authorized source form

    Returns:
        FormCreated for the copy, with its plaintext manage token
    """
    token, token_hash = generate_manage_token()
    title = form.title
    if len(title) + len(COPY_SUFFIX) <= MAX_TITLE_LENGTH:
        title = f"{title}{COPY_SUFFIX}"
    copy = Form(
        slug=_new_slug(db),
        manage_token_hash=token_hash,
        title=title,
        description=form.description,
        thank_you_message=form.thank_you_message,
        status=FormStatus.DRAFT,
    )
    for position, question in enumerate(_active_questions(form)):
        copy.questions.append(
            Question(
                type=question.type,
                label=question.label,
                help_text=question.help_text,
                required=question.required,
                options=list(question.options),
                position=position,
            )
        )
    db.add(copy)
    _commit_and_refresh(db, copy)
    logger.info("Duplicated form %s as %s", form.id, copy.id)
    return _form_created(db, copy, token)


# --------------------------------------------------------------------------- questions


def _get_active_question(form: Form, question_id: int) -> Question:
    """
    Find an active question of the form.

    Raises:
        NotFoundError: no such active question on this form (404)
    """
    for question in form.questions:
        if question.id == question_id and not question.is_deleted:
            return question
    raise NotFoundError("Question not found")


def add_question(db: Session, form: Form, data: QuestionCreate) -> QuestionOut:
    """
    Append a question to the end of the form.

    Args:
        db: Database session
        form: The authorized form
        data: Validated question data

    Returns:
        The created question

    Raises:
        UnprocessableError: the form already has 50 active questions (422)
    """
    active = _active_questions(form)
    if len(active) >= MAX_QUESTIONS_PER_FORM:
        raise UnprocessableError(f"A form can have at most {MAX_QUESTIONS_PER_FORM} questions")
    question = Question(
        type=data.type,
        label=data.label,
        help_text=data.help_text,
        required=data.required,
        options=list(data.options),
        position=len(form.questions),
    )
    form.questions.append(question)
    _renumber(form, [*active, question])
    db.commit()
    db.refresh(question)
    logger.info("Added question %s to form %s", question.id, form.id)
    return QuestionOut.model_validate(question)


def update_question(db: Session, form: Form, question_id: int, data: QuestionUpdate) -> QuestionOut:
    """
    Update a question. A type change clears options (non-choice type) or validates them
    (choice type, using the sent options or the existing ones).

    Args:
        db: Database session
        form: The authorized form
        question_id: Question id
        data: Fields to change (only those sent)

    Returns:
        The updated question

    Raises:
        NotFoundError: unknown or deleted question (404)
        ConflictError: changing the type of a question that already has answers (409)
        UnprocessableError: options do not fit the resulting type (422)
    """
    question = _get_active_question(form, question_id)
    changes = data.model_dump(exclude_unset=True)

    new_type = changes.get("type", question.type)
    if new_type != question.type and _has_answers(db, question.id):
        raise ConflictError("Cannot change the type of a question that already has answers")

    type_changed = new_type != question.type
    if type_changed and new_type not in CHOICE_TYPES:
        candidate: list[str] = []  # switching to a non-choice type clears the options
    elif "options" in changes:
        candidate = list(changes["options"])
    else:
        candidate = list(question.options)
    try:
        options = validate_options(new_type, candidate)
    except ValueError as exc:
        raise UnprocessableError(str(exc)) from exc

    question.type = new_type
    question.options = options
    for field_name in ("label", "help_text", "required"):
        if field_name in changes:
            setattr(question, field_name, changes[field_name])
    db.commit()
    db.refresh(question)
    logger.info("Updated question %s on form %s", question.id, form.id)
    return QuestionOut.model_validate(question)


def delete_question(db: Session, form: Form, question_id: int) -> None:
    """
    Delete a question: hard delete if it has no answers, otherwise soft delete (is_deleted).

    Remaining active questions are renumbered 0..n-1.

    Args:
        db: Database session
        form: The authorized form
        question_id: Question id

    Raises:
        NotFoundError: unknown or already deleted question (404)
    """
    question = _get_active_question(form, question_id)
    if _has_answers(db, question.id):
        question.is_deleted = True
        mode = "soft"
    else:
        form.questions.remove(question)  # delete-orphan cascade removes the row
        mode = "hard"
    _renumber(form, _active_questions(form))
    db.commit()
    logger.info("Deleted question %s on form %s (%s)", question_id, form.id, mode)


def reorder_questions(db: Session, form: Form, data: QuestionOrder) -> list[QuestionOut]:
    """
    Reorder the form's active questions.

    Args:
        db: Database session
        form: The authorized form
        data: Every active question id exactly once, in the new order

    Returns:
        The active questions in their new order

    Raises:
        BadRequestError: the ids are not exactly the form's active questions (400)
    """
    active = _active_questions(form)
    by_id = {q.id: q for q in active}
    ids = data.question_ids
    if len(ids) != len(set(ids)) or set(ids) != set(by_id):
        raise BadRequestError("questionIds must list each active question of the form exactly once")
    ordered = [by_id[qid] for qid in ids]
    _renumber(form, ordered)
    db.commit()
    logger.info("Reordered %d questions on form %s", len(ordered), form.id)
    return [QuestionOut.model_validate(q) for q in ordered]
