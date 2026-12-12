"""Answer model (one question's value within a response)."""

from __future__ import annotations

import enum
import uuid
from datetime import datetime
from typing import TYPE_CHECKING, Any

from sqlalchemy import DateTime, Enum, Float, ForeignKey, Integer, UniqueConstraint
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base

if TYPE_CHECKING:
    from app.models.question import Question
    from app.models.response import Response


class Sentiment(enum.StrEnum):
    """AI sentiment label for a text answer."""

    POSITIVE = "positive"
    NEUTRAL = "neutral"
    NEGATIVE = "negative"


class SentimentStatus(enum.StrEnum):
    """Lifecycle of AI sentiment analysis for a text answer."""

    PENDING = "pending"
    DONE = "done"
    FAILED = "failed"
    SKIPPED = "skipped"


class Answer(Base):
    """An answer value: str, list[str] (checkboxes) or int 1-5 (rating)."""

    __tablename__ = "answers"
    __table_args__ = (
        UniqueConstraint("response_id", "question_id", name="uq_answers_response_id_question_id"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    response_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("responses.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    question_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("questions.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    value: Mapped[Any] = mapped_column(JSONB, nullable=False)

    # AI sentiment (text answers only; NULL for other question types)
    sentiment: Mapped[Sentiment | None] = mapped_column(
        Enum(Sentiment, name="sentiment_label", values_callable=lambda e: [m.value for m in e]),
        nullable=True,
    )
    sentiment_score: Mapped[float | None] = mapped_column(Float, nullable=True)
    sentiment_status: Mapped[SentimentStatus | None] = mapped_column(
        Enum(
            SentimentStatus,
            name="sentiment_status",
            values_callable=lambda e: [m.value for m in e],
        ),
        index=True,
        nullable=True,
    )
    sentiment_analyzed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    # Set atomically by the worker that takes the answer; stale claims (> 5 min) can be retaken.
    sentiment_claimed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    response: Mapped[Response] = relationship(back_populates="answers")
    question: Mapped[Question] = relationship(back_populates="answers")

    def __repr__(self) -> str:
        return f"<Answer id={self.id} question_id={self.question_id}>"
