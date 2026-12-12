"""Seed a demo published form. Run with: python -m app.seed"""

import hashlib
import logging
import secrets
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.database import SessionLocal
from app.logging_config import setup_logging
from app.models import Form, FormStatus, Question, QuestionType

logger = logging.getLogger("app.seed")

DEMO_QUESTIONS: list[dict] = [
    {"type": QuestionType.SHORT_TEXT, "label": "What is your name?", "required": False},
    {
        "type": QuestionType.LONG_TEXT,
        "label": "What could we improve?",
        "help_text": "Be as detailed as you like.",
    },
    {
        "type": QuestionType.MULTIPLE_CHOICE,
        "label": "How did you hear about the event?",
        "required": True,
        "options": ["Social media", "A friend", "Email newsletter", "Other"],
    },
    {
        "type": QuestionType.CHECKBOXES,
        "label": "Which sessions did you attend?",
        "options": ["Keynote", "Workshop A", "Workshop B", "Panel"],
    },
    {
        "type": QuestionType.RATING,
        "label": "How would you rate the event overall?",
        "required": True,
    },
    {"type": QuestionType.YES_NO, "label": "Would you attend again?", "required": True},
]


def _unique_slug(db: Session) -> str:
    """Return a 10-char URL-safe slug not already used by a form."""
    while True:
        slug = secrets.token_urlsafe(8)[:10]
        if db.scalar(select(Form.id).where(Form.slug == slug)) is None:
            return slug


def seed() -> tuple[Form, str]:
    """Create the demo form and return it with its plaintext manage token."""
    token = secrets.token_urlsafe(32)
    with SessionLocal() as db:
        form = Form(
            slug=_unique_slug(db),
            manage_token_hash=hashlib.sha256(token.encode()).hexdigest(),
            title="Demo: Event Feedback",
            description="A sample form showing every question type.",
            status=FormStatus.PUBLISHED,
            thank_you_message="Thanks for your feedback!",
            published_at=datetime.now(UTC),
        )
        for position, q in enumerate(DEMO_QUESTIONS):
            form.questions.append(
                Question(
                    type=q["type"],
                    label=q["label"],
                    help_text=q.get("help_text"),
                    required=q.get("required", False),
                    options=q.get("options", []),
                    position=position,
                )
            )
        db.add(form)
        db.commit()
        db.refresh(form)
        return form, token


def main() -> None:
    """Entry point for `python -m app.seed`. Logs (never prints) the result."""
    setup_logging(get_settings().log_level)
    form, token = seed()
    base_url = get_settings().public_base_url
    logger.info(
        "Demo form created: id=%s slug=%s (public page /f/%s)", form.id, form.slug, form.slug
    )
    # The manage link is the only way to administer the demo form, so it is logged exactly
    # once. It sits in the URL fragment, which the log redaction filter does not rewrite.
    logger.warning(
        "SECRET - keep this manage link private, it is shown only once: %s/manage/%s#token=%s",
        base_url,
        form.id,
        token,
    )


if __name__ == "__main__":
    main()
