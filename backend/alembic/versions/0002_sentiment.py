"""AI sentiment: answer sentiment columns + form_summaries.

Revision ID: 0002
Revises: 0001
Create Date: 2026-12-12

"""
from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0002"
down_revision: str | Sequence[str] | None = "0001"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

sentiment_label = postgresql.ENUM(
    "positive", "neutral", "negative", name="sentiment_label", create_type=False
)
sentiment_status = postgresql.ENUM(
    "pending", "done", "failed", "skipped", name="sentiment_status", create_type=False
)


def upgrade() -> None:
    bind = op.get_bind()
    sentiment_label.create(bind, checkfirst=True)
    sentiment_status.create(bind, checkfirst=True)

    op.add_column("answers", sa.Column("sentiment", sentiment_label, nullable=True))
    op.add_column("answers", sa.Column("sentiment_score", sa.Float(), nullable=True))
    op.add_column("answers", sa.Column("sentiment_status", sentiment_status, nullable=True))
    op.add_column(
        "answers",
        sa.Column("sentiment_analyzed_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index("ix_answers_sentiment_status", "answers", ["sentiment_status"])

    op.create_table(
        "form_summaries",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("form_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("summary", sa.Text(), nullable=False),
        sa.Column("themes", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("response_count", sa.Integer(), nullable=False),
        sa.Column("model", sa.String(length=100), nullable=False),
        sa.Column(
            "generated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["form_id"],
            ["forms.id"],
            name="fk_form_summaries_form_id_forms",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_form_summaries"),
        sa.UniqueConstraint("form_id", name="uq_form_summaries_form_id"),
    )


def downgrade() -> None:
    op.drop_table("form_summaries")
    op.drop_index("ix_answers_sentiment_status", table_name="answers")
    op.drop_column("answers", "sentiment_analyzed_at")
    op.drop_column("answers", "sentiment_status")
    op.drop_column("answers", "sentiment_score")
    op.drop_column("answers", "sentiment")
    bind = op.get_bind()
    sentiment_status.drop(bind, checkfirst=True)
    sentiment_label.drop(bind, checkfirst=True)
