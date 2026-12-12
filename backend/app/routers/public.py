"""Public respondent endpoints: /api/v1/public/forms/{slug} (no credentials)."""

import logging
import uuid

from fastapi import APIRouter, BackgroundTasks, Depends, Request, status
from sqlalchemy.orm import Session

from app.config import get_settings
from app.dependencies import get_db, get_ip_hash
from app.schemas.question import QuestionOut
from app.schemas.response import PublicForm, SubmitResponse, SubmitResult
from app.security.rate_limit import client_ip_and_path_key, client_ip_key, limiter
from app.services import response_service, sentiment_service

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/public", tags=["public"])

SUBMIT_RATE_LIMIT = "10/minute"  # per IP per form


def _submit_ip_limit() -> str:
    """Global per-IP submit limit across all forms (PUBLIC_SUBMIT_IP_RATE_LIMIT)."""
    return get_settings().public_submit_ip_rate_limit


@router.get("/forms/{slug}", response_model=PublicForm)
def get_public_form(slug: str, db: Session = Depends(get_db)) -> PublicForm:
    """
    Return a form for respondents.

    Only active questions are included, and no token data is exposed. Unknown slugs and
    draft forms return 404; closed forms are returned with `status: "closed"` so the UI can
    show a closed notice.
    """
    form = response_service.get_public_form(db, slug)
    return PublicForm(
        slug=form.slug,
        title=form.title,
        description=form.description,
        status=form.status,
        thank_you_message=form.thank_you_message,
        questions=[QuestionOut.model_validate(q) for q in response_service.active_questions(form)],
    )


@router.post(
    "/forms/{slug}/responses",
    response_model=SubmitResult,
    status_code=status.HTTP_201_CREATED,
    responses={
        404: {"description": "Unknown form"},
        409: {"description": "Form is not published"},
        422: {"description": "Invalid answers; `detail` lists `{loc: ['answers', id], msg}`"},
        413: {"description": "Request body over 256 KB"},
        429: {"description": "Rate limited (10/minute per IP per form, 30/minute per IP)"},
    },
)
@limiter.shared_limit(_submit_ip_limit, scope="public-submit-ip", key_func=client_ip_key)
@limiter.limit(SUBMIT_RATE_LIMIT, key_func=client_ip_and_path_key)
def submit_response(
    request: Request,
    slug: str,
    payload: SubmitResponse,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
) -> SubmitResult:
    """
    Submit a response to a published form.

    A filled honeypot (`website`) gets a fake 201 and nothing is saved. Text answers are
    stored with a pending/skipped sentiment status and analysed in a background task, so this
    request never waits on the AI provider.
    """
    form = response_service.get_form_for_submission(db, slug)

    if payload.website and payload.website.strip():
        logger.info("Honeypot triggered on form %s; submission discarded", form.id)
        return SubmitResult(id=uuid.uuid4())

    response, pending_ids = response_service.create_response(
        db,
        form,
        payload.answers,
        ip_hash=get_ip_hash(request),
        user_agent=request.headers.get("user-agent"),
    )
    sentiment_service.schedule_analysis(background_tasks, pending_ids)
    return SubmitResult(id=response.id)
