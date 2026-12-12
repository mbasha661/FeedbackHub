"""AI endpoints: /api/v1/forms/{id}/sentiment/retry and /ai-summary (manage token)."""

import logging

from fastapi import APIRouter, BackgroundTasks, Depends, Request, status
from sqlalchemy.orm import Session

from app.dependencies import get_db, require_manage_token
from app.models import Form
from app.schemas.ai import AiSummary, SentimentRetryResult
from app.security.rate_limit import client_ip_and_form_key, form_id_key, limiter
from app.services import sentiment_service

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/forms", tags=["ai"])


@router.post(
    "/{form_id}/sentiment/retry",
    response_model=SentimentRetryResult,
    status_code=status.HTTP_202_ACCEPTED,
)
@limiter.shared_limit("5/minute", scope="sentiment-retry", key_func=client_ip_and_form_key)
def retry_sentiment(
    request: Request,
    background_tasks: BackgroundTasks,
    form: Form = Depends(require_manage_token),
    db: Session = Depends(get_db),
) -> SentimentRetryResult:
    """
    Re-queue the form's pending/failed text answers for sentiment analysis.

    Returns `{queued: 0}` when AI is disabled.
    """
    answer_ids = sentiment_service.retry_form(db, form)
    sentiment_service.schedule_analysis(background_tasks, answer_ids)
    return SentimentRetryResult(queued=len(answer_ids))


@router.get("/{form_id}/ai-summary", response_model=AiSummary)
def get_ai_summary(
    form: Form = Depends(require_manage_token),
    db: Session = Depends(get_db),
) -> AiSummary:
    """Return the cached AI theme summary (404 if none has been generated yet)."""
    return sentiment_service.get_summary(db, form)


@router.post("/{form_id}/ai-summary", response_model=AiSummary)
@limiter.shared_limit("5/hour", scope="ai-summary", key_func=form_id_key)
def generate_ai_summary(
    request: Request,
    form: Form = Depends(require_manage_token),
    db: Session = Depends(get_db),
) -> AiSummary:
    """
    Generate or refresh the AI theme summary from the latest ≤ 200 text answers.

    503 if AI is not configured, 409 if there are fewer than 3 text answers,
    502 if the OpenAI request fails. Rate limit: 5/hour per form.
    """
    return sentiment_service.generate_summary(db, form)
