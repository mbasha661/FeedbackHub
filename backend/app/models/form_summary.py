"""FormSummary model: cached AI theme summary for a form (one per form)."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import TYPE_CHECKING, Any

from sqlalchemy import DateTime, ForeignKey, Integer, String, Text, func
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base

if TYPE_CHECKING:
    from app.models.form import Form


class FormSummary(Base):
    """AI-generated overview + themes for a form's text feedback."""

    __tablename__ = "form_summaries"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    form_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("forms.id", ondelete="CASCADE"),
        unique=True,
        nullable=False,
    )
    summary: Mapped[str] = mapped_column(Text, nullable=False)
    # [{"theme": str, "sentiment": "positive"|"neutral"|"negative", "mentions": int}]
    themes: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, nullable=False, default=list)
    response_count: Mapped[int] = mapped_column(Integer, nullable=False)
    model: Mapped[str] = mapped_column(String(100), nullable=False)
    generated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    form: Mapped[Form] = relationship(back_populates="summary")

    def __repr__(self) -> str:
        return f"<FormSummary form_id={self.form_id} responses={self.response_count}>"
