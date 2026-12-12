"""Response collection: answer validation, submission, listing, retrieval and deletion."""

from __future__ import annotations

import logging
from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from typing import Any
from uuid import UUID

from fastapi.exceptions import RequestValidationError
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.config import get_settings
from app.exceptions import ConflictError, NotFoundError
from app.models import (
    Answer,
    Form,
    FormStatus,
    Question,
    QuestionType,
    Response,
    Sentiment,
    SentimentStatus,
)
from app.schemas.response import AnswerIn, AnswerOut, ResponseItem
from app.services import sentiment_service

logger = logging.getLogger(__name__)

SHORT_TEXT_MAX = 500
LONG_TEXT_MAX = 5_000
RATING_MIN, RATING_MAX = 1, 5
YES_NO_VALUES = frozenset({"yes", "no"})
USER_AGENT_MAX = 300

POSITIVE_THRESHOLD = 0.25
NEGATIVE_THRESHOLD = -0.25

AnswerValue = str | list[str] | int


@dataclass(frozen=True)
class ValidAnswer:
    """An answer that passed validation and will be stored."""

    question: Question
    value: AnswerValue


# --------------------------------------------------------------------------- helpers


def active_questions(form: Form) -> list[Question]:
    """
    Return a form's non-deleted questions in position order.

    Args:
        form: Form whose `questions` relationship is loaded (or lazily loadable)

    Returns:
        Active questions sorted by position
    """
    return sorted((q for q in form.questions if not q.is_deleted), key=lambda q: q.position)


def overall_sentiment(scores: Iterable[float]) -> Sentiment | None:
    """
    Map the mean of analyzed sentiment scores to a label.

    Args:
        scores: Scores (-1..1) of answers whose sentiment_status is `done`

    Returns:
        positive if mean > 0.25, negative if mean < -0.25, neutral otherwise; None if no scores
    """
    values = list(scores)
    if not values:
        return None
    mean = sum(values) / len(values)
    if mean > POSITIVE_THRESHOLD:
        return Sentiment.POSITIVE
    if mean < NEGATIVE_THRESHOLD:
        return Sentiment.NEGATIVE
    return Sentiment.NEUTRAL


def done_scores(answers: Iterable[Answer]) -> list[float]:
    """Return the sentiment scores of answers whose analysis is done."""
    return [
        a.sentiment_score
        for a in answers
        if a.sentiment_status == SentimentStatus.DONE and a.sentiment_score is not None
    ]


def to_item(response: Response) -> ResponseItem:
    """
    Convert a Response (answers loaded) into its API representation.

    Args:
        response: Response with `answers` eagerly loaded

    Returns:
        ResponseItem with per-answer sentiment and the overall sentiment
    """
    answers = sorted(response.answers, key=lambda a: a.id)
    return ResponseItem(
        id=response.id,
        submitted_at=response.submitted_at,
        overall_sentiment=overall_sentiment(done_scores(answers)),
        answers=[
            AnswerOut(
                question_id=a.question_id,
                value=a.value,
                sentiment=a.sentiment,
                sentiment_score=a.sentiment_score,
                sentiment_status=a.sentiment_status,
            )
            for a in answers
        ],
    )


def _is_empty(value: Any) -> bool:
    """True for a missing answer: None, a blank string or an empty list."""
    if value is None:
        return True
    if isinstance(value, str):
        return value.strip() == ""
    if isinstance(value, list):
        return len(value) == 0
    return False


def _check_value(question: Question, value: Any) -> tuple[AnswerValue | None, str | None]:
    """
    Validate a non-empty value against its question's type rules.

    Returns:
        (normalized value, None) if valid, otherwise (None, error message)
    """
    qtype = question.type
    if qtype in (QuestionType.SHORT_TEXT, QuestionType.LONG_TEXT):
        if not isinstance(value, str):
            return None, "Expected text"
        text = value.strip()
        limit = SHORT_TEXT_MAX if qtype == QuestionType.SHORT_TEXT else LONG_TEXT_MAX
        if len(text) > limit:
            return None, f"Answer must be at most {limit} characters"
        return text, None

    if qtype == QuestionType.RATING:
        if not isinstance(value, int) or isinstance(value, bool):
            return None, "Rating must be a whole number from 1 to 5"
        if not RATING_MIN <= value <= RATING_MAX:
            return None, "Rating must be a whole number from 1 to 5"
        return value, None

    if qtype == QuestionType.YES_NO:
        if not isinstance(value, str) or value not in YES_NO_VALUES:
            return None, 'Answer must be "yes" or "no"'
        return value, None

    if qtype == QuestionType.MULTIPLE_CHOICE:
        if not isinstance(value, str) or value not in question.options:
            return None, "Answer must be one of the question's options"
        return value, None

    if qtype == QuestionType.CHECKBOXES:
        if not isinstance(value, list) or not all(isinstance(v, str) for v in value):
            return None, "Expected a list of options"
        if len(set(value)) != len(value):
            return None, "Options must not be repeated"
        chosen = set(value)
        if not chosen.issubset(question.options):
            return None, "Every selection must be one of the question's options"
        # Store selections in the question's option order for stable display/export.
        return [o for o in question.options if o in chosen], None

    return None, "Unsupported question type"  # pragma: no cover - enum is exhaustive


# --------------------------------------------------------------------------- validation


def validate_answers(
    questions: Sequence[Question], answers: Sequence[AnswerIn]
) -> list[ValidAnswer]:
    """
    Validate submitted answers against a form's active questions.

    Rules: every required question needs a non-empty answer; text length limits
    (short 500 / long 5,000); rating int 1-5; yes_no in {"yes","no"}; multiple_choice in
    options; checkboxes a duplicate-free subset of options. Answers to unknown or deleted
    question ids are ignored; empty optional answers are dropped.

    Args:
        questions: The form's active (non-deleted) questions
        answers: Submitted answers

    Returns:
        The answers to store, in question position order

    Raises:
        RequestValidationError: 422 with `detail=[{loc: ["answers", questionId], msg, type}]`
    """
    by_id = {q.id: q for q in questions}
    submitted: dict[int, Any] = {}
    errors: list[dict[str, Any]] = []

    for answer in answers:
        if answer.question_id not in by_id:
            continue  # unknown or deleted question: ignored
        if answer.question_id in submitted:
            errors.append(_error(answer.question_id, "Question answered more than once"))
            continue
        submitted[answer.question_id] = answer.value

    valid: list[ValidAnswer] = []
    for question in sorted(questions, key=lambda q: q.position):
        value = submitted.get(question.id)
        if _is_empty(value):
            if question.required:
                errors.append(_error(question.id, "This question is required"))
            continue
        normalized, message = _check_value(question, value)
        if message is not None or normalized is None:
            errors.append(_error(question.id, message or "Invalid answer"))
            continue
        valid.append(ValidAnswer(question=question, value=normalized))

    if errors:
        raise RequestValidationError(errors)
    return valid


def _error(question_id: int, message: str) -> dict[str, Any]:
    """Build one ApiError-style validation entry for a question."""
    return {"loc": ["answers", question_id], "msg": message, "type": "value_error"}


# --------------------------------------------------------------------------- public side


def get_public_form(db: Session, slug: str) -> Form:
    """
    Load a form by slug for respondents (questions eagerly loaded).

    Args:
        db: Database session
        slug: Public form slug

    Returns:
        The form (published or closed)

    Raises:
        NotFoundError: unknown slug, or the form is still a draft (404)
    """
    form = db.scalar(select(Form).where(Form.slug == slug).options(selectinload(Form.questions)))
    if form is None or form.status == FormStatus.DRAFT:
        raise NotFoundError("Form not found")
    return form


def get_form_for_submission(db: Session, slug: str) -> Form:
    """
    Load a form that is about to receive a submission.

    Raises:
        NotFoundError: unknown slug (404)
        ConflictError: the form is not published (409)
    """
    form = db.scalar(select(Form).where(Form.slug == slug).options(selectinload(Form.questions)))
    if form is None:
        raise NotFoundError("Form not found")
    if form.status != FormStatus.PUBLISHED:
        raise ConflictError("This form is not accepting responses")
    return form


def create_response(
    db: Session,
    form: Form,
    answers: Sequence[AnswerIn],
    ip_hash: str | None,
    user_agent: str | None,
) -> tuple[Response, list[int]]:
    """
    Validate and store a submission. Commits the transaction.

    Args:
        db: Database session
        form: Published form (questions loaded)
        answers: Submitted answers
        ip_hash: Salted hash of the client IP (never the raw IP)
        user_agent: Raw User-Agent header (truncated to 300 chars)

    Returns:
        (the stored Response, ids of answers queued for sentiment analysis)

    Raises:
        RequestValidationError: if any answer is invalid (422)
    """
    valid = validate_answers(active_questions(form), answers)

    response = Response(
        form_id=form.id,
        ip_hash=ip_hash,
        user_agent=user_agent[:USER_AGENT_MAX] if user_agent else None,
    )
    max_ai = get_settings().ai_max_answers_per_response
    queued = 0
    for item in valid:
        initial = sentiment_service.initial_status(item.question.type, item.value)
        if initial == SentimentStatus.PENDING:
            if queued >= max_ai:  # AI cost cap: extra text answers are not analysed
                initial = SentimentStatus.SKIPPED
            else:
                queued += 1
        response.answers.append(
            Answer(question_id=item.question.id, value=item.value, sentiment_status=initial)
        )
    db.add(response)
    db.commit()

    pending = [a.id for a in response.answers if a.sentiment_status == SentimentStatus.PENDING]
    logger.info(
        "Response %s stored for form %s (%d answers, %d queued for sentiment)",
        response.id,
        form.id,
        len(response.answers),
        len(pending),
    )
    return response, pending


# --------------------------------------------------------------------------- manage side


def list_responses(
    db: Session, form: Form, page: int, page_size: int
) -> tuple[list[Response], int]:
    """
    Return one page of a form's responses, newest first, with answers eagerly loaded.

    Args:
        db: Database session
        form: The form
        page: 1-based page number
        page_size: Items per page

    Returns:
        (responses on this page, total number of responses)
    """
    total = db.scalar(select(func.count(Response.id)).where(Response.form_id == form.id)) or 0
    rows = db.scalars(
        select(Response)
        .where(Response.form_id == form.id)
        .order_by(Response.submitted_at.desc(), Response.id.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
        .options(selectinload(Response.answers))
    ).all()
    return list(rows), total


def get_response(db: Session, form: Form, response_id: UUID) -> Response:
    """
    Load one of the form's responses with its answers.

    Raises:
        NotFoundError: the response does not exist or belongs to another form (404)
    """
    response = db.scalar(
        select(Response)
        .where(Response.id == response_id, Response.form_id == form.id)
        .options(selectinload(Response.answers))
    )
    if response is None:
        raise NotFoundError("Response not found")
    return response


def delete_response(db: Session, form: Form, response_id: UUID) -> None:
    """
    Delete one of the form's responses (answers cascade). Commits the transaction.

    Raises:
        NotFoundError: the response does not exist or belongs to another form (404)
    """
    response = get_response(db, form, response_id)
    db.delete(response)
    db.commit()
    logger.info("Response %s deleted from form %s", response_id, form.id)
