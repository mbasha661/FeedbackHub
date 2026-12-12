"""Insights endpoint: /api/v1/forms/{id}/insights (manage token)."""

import logging

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.dependencies import get_db, require_manage_token
from app.models import Form
from app.schemas.insights import Insights
from app.services import insights_service

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/forms", tags=["insights"])


@router.get(
    "/{form_id}/insights",
    response_model=Insights,
    summary="Per-question analytics, 30-day trend and sentiment breakdown",
)
def get_form_insights(
    form: Form = Depends(require_manage_token),
    db: Session = Depends(get_db),
) -> Insights:
    """
    Return aggregated insights for a form (requires `X-Manage-Token`).

    Args:
        form: Form resolved and access-checked from the path id
        db: Database session

    Returns:
        Insights (zeroed for a form without responses)
    """
    return insights_service.get_insights(db, form)
