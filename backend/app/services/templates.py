"""Static form templates (not stored in the DB).

A template pre-fills a new form's questions. Definitions follow the PRP "Templates" table.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass, field
from typing import Literal

from app.models import QuestionType

logger = logging.getLogger(__name__)

TemplateId = Literal["blank", "customer_review", "restaurant", "service", "event"]


@dataclass(frozen=True, slots=True)
class TemplateQuestion:
    """One question a template adds to a new form."""

    type: QuestionType
    label: str
    required: bool = False
    options: tuple[str, ...] = ()
    help_text: str | None = None


@dataclass(frozen=True, slots=True)
class Template:
    """A named, static set of questions used to pre-fill a new form."""

    id: TemplateId
    name: str
    description: str
    questions: tuple[TemplateQuestion, ...] = field(default_factory=tuple)

    @property
    def question_count(self) -> int:
        """Number of questions the template adds."""
        return len(self.questions)


_TEMPLATES: tuple[Template, ...] = (
    Template(
        id="blank",
        name="Blank",
        description="Start from scratch and add your own questions.",
    ),
    Template(
        id="customer_review",
        name="Customer review",
        description="A quick star rating, a written review and a recommendation question.",
        questions=(
            TemplateQuestion(QuestionType.RATING, "Overall rating", required=True),
            TemplateQuestion(
                QuestionType.LONG_TEXT, "Tell us about your experience", required=True
            ),
            TemplateQuestion(QuestionType.YES_NO, "Would you recommend us?"),
        ),
    ),
    Template(
        id="restaurant",
        name="Restaurant feedback",
        description="Rate food, service, ambience and value, plus visit type and comments.",
        questions=(
            TemplateQuestion(QuestionType.RATING, "Food", required=True),
            TemplateQuestion(QuestionType.RATING, "Service"),
            TemplateQuestion(QuestionType.RATING, "Ambience"),
            TemplateQuestion(QuestionType.RATING, "Value for money"),
            TemplateQuestion(
                QuestionType.MULTIPLE_CHOICE,
                "Visit type",
                options=("Dine-in", "Takeaway", "Delivery"),
            ),
            TemplateQuestion(QuestionType.LONG_TEXT, "Comments"),
        ),
    ),
    Template(
        id="service",
        name="Service feedback",
        description="Overall satisfaction, what went well, what to improve and repeat intent.",
        questions=(
            TemplateQuestion(QuestionType.RATING, "Overall satisfaction", required=True),
            TemplateQuestion(QuestionType.LONG_TEXT, "What did we do well?"),
            TemplateQuestion(QuestionType.LONG_TEXT, "What could we improve?"),
            TemplateQuestion(QuestionType.YES_NO, "Would you use us again?"),
        ),
    ),
    Template(
        id="event",
        name="Event feedback",
        description="Overall rating, favourite parts of the event and ideas for next time.",
        questions=(
            TemplateQuestion(QuestionType.RATING, "Overall rating", required=True),
            TemplateQuestion(
                QuestionType.CHECKBOXES,
                "Favourite parts",
                options=("Talks", "Networking", "Venue", "Food", "Organisation"),
            ),
            TemplateQuestion(QuestionType.LONG_TEXT, "What should we change next time?"),
        ),
    ),
)

_BY_ID: dict[str, Template] = {template.id: template for template in _TEMPLATES}


def list_templates() -> list[Template]:
    """
    Return every template in display order.

    Returns:
        All static templates, "blank" first
    """
    return list(_TEMPLATES)


def get_template(template_id: str) -> Template | None:
    """
    Look up a template by id.

    Args:
        template_id: Template id such as "restaurant"

    Returns:
        The Template, or None if the id is unknown
    """
    template = _BY_ID.get(template_id)
    if template is None:
        logger.debug("Unknown template id requested")
    return template
