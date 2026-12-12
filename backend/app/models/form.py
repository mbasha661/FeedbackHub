"""Form model."""

from __future__ import annotations

import enum
import uuid
from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import Boolean, DateTime, Enum, Index, String, Text, false
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin

if TYPE_CHECKING:
    from app.models.form_summary import FormSummary
    from app.models.question import Question
    from app.models.response import Response


class FormStatus(enum.StrEnum):
    """Lifecycle state of a form."""

    DRAFT = "draft"
    PUBLISHED = "published"
    CLOSED = "closed"


class Form(TimestampMixin, Base):
    """A feedback form, owned by whoever holds its manage token."""

    __tablename__ = "forms"
    __table_args__ = (Index("ix_forms_created_at", "created_at"),)  # admin list ordering

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    slug: Mapped[str] = mapped_column(String(16), unique=True, index=True, nullable=False)
    manage_token_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[FormStatus] = mapped_column(
        Enum(
            FormStatus,
            name="form_status",
            values_callable=lambda e: [m.value for m in e],
        ),
        default=FormStatus.DRAFT,
        server_default=FormStatus.DRAFT.value,
        nullable=False,
        index=True,
    )
    thank_you_message: Mapped[str | None] = mapped_column(String(500), nullable=True)
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    closed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # Set when an administrator force-closes the form; blocks owner re-publishing.
    admin_locked: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default=false(), nullable=False
    )

    questions: Mapped[list[Question]] = relationship(
        back_populates="form",
        order_by="Question.position",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    responses: Mapped[list[Response]] = relationship(
        back_populates="form",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )

    summary: Mapped[FormSummary | None] = relationship(
        back_populates="form",
        cascade="all, delete-orphan",
        passive_deletes=True,
        uselist=False,
    )

    def __repr__(self) -> str:
        return f"<Form id={self.id} slug={self.slug!r} status={self.status}>"
