"""Shared question output schema (used by forms, public and insights routers).

Owned by the orchestrator: module agents import from here but do not edit it.
"""

from app.models import QuestionType
from app.schemas.common import CamelModel


class QuestionOut(CamelModel):
    """A question as returned by the API (matches the frontend `Question` type)."""

    id: int
    type: QuestionType
    label: str
    help_text: str | None
    required: bool
    options: list[str]
    position: int
