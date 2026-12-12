"""Initial schema: forms, questions, responses, answers.

Revision ID: 0001
Revises:
Create Date: 2026-12-12

"""
from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0001"
down_revision: str | Sequence[str] | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

form_status = postgresql.ENUM(
    "draft", "published", "closed", name="form_status", create_type=False
)
question_type = postgresql.ENUM(
    "short_text",
    "long_text",
    "multiple_choice",
    "checkboxes",
    "rating",
    "yes_no",
    name="question_type",
    create_type=False,
)


def _timestamps() -> list[sa.Column]:
    return [
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
    ]


def upgrade() -> None:
    """Create enum types, tables, indexes and constraints."""
    bind = op.get_bind()
    form_status.create(bind, checkfirst=True)
    question_type.create(bind, checkfirst=True)

    op.create_table(
        "forms",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("slug", sa.String(length=16), nullable=False),
        sa.Column("manage_token_hash", sa.String(length=64), nullable=False),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("status", form_status, server_default="draft", nullable=False),
        sa.Column("thank_you_message", sa.String(length=500), nullable=True),
        sa.Column("published_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("closed_at", sa.DateTime(timezone=True), nullable=True),
        *_timestamps(),
        sa.PrimaryKeyConstraint("id", name="pk_forms"),
    )
    op.create_index("ix_forms_slug", "forms", ["slug"], unique=True)
    op.create_index("ix_forms_status", "forms", ["status"])

    op.create_table(
        "questions",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("form_id", sa.UUID(), nullable=False),
        sa.Column("type", question_type, nullable=False),
        sa.Column("label", sa.String(length=500), nullable=False),
        sa.Column("help_text", sa.String(length=500), nullable=True),
        sa.Column("required", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column(
            "options",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'[]'::jsonb"),
            nullable=False,
        ),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.Column("is_deleted", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        *_timestamps(),
        sa.ForeignKeyConstraint(
            ["form_id"], ["forms.id"], name="fk_questions_form_id_forms", ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id", name="pk_questions"),
    )
    op.create_index("ix_questions_form_id", "questions", ["form_id"])
    op.create_index("ix_questions_form_id_position", "questions", ["form_id", "position"])

    op.create_table(
        "responses",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("form_id", sa.UUID(), nullable=False),
        sa.Column(
            "submitted_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("ip_hash", sa.String(length=64), nullable=True),
        sa.Column("user_agent", sa.String(length=300), nullable=True),
        sa.ForeignKeyConstraint(
            ["form_id"], ["forms.id"], name="fk_responses_form_id_forms", ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id", name="pk_responses"),
    )
    op.create_index(
        "ix_responses_form_id_submitted_at", "responses", ["form_id", "submitted_at"]
    )

    op.create_table(
        "answers",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("response_id", sa.UUID(), nullable=False),
        sa.Column("question_id", sa.Integer(), nullable=False),
        sa.Column("value", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.ForeignKeyConstraint(
            ["response_id"],
            ["responses.id"],
            name="fk_answers_response_id_responses",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["question_id"],
            ["questions.id"],
            name="fk_answers_question_id_questions",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_answers"),
        sa.UniqueConstraint(
            "response_id", "question_id", name="uq_answers_response_id_question_id"
        ),
    )
    op.create_index("ix_answers_response_id", "answers", ["response_id"])
    op.create_index("ix_answers_question_id", "answers", ["question_id"])


def downgrade() -> None:
    """Drop tables (children first), then the enum types."""
    op.drop_index("ix_answers_question_id", table_name="answers")
    op.drop_index("ix_answers_response_id", table_name="answers")
    op.drop_table("answers")

    op.drop_index("ix_responses_form_id_submitted_at", table_name="responses")
    op.drop_table("responses")

    op.drop_index("ix_questions_form_id_position", table_name="questions")
    op.drop_index("ix_questions_form_id", table_name="questions")
    op.drop_table("questions")

    op.drop_index("ix_forms_status", table_name="forms")
    op.drop_index("ix_forms_slug", table_name="forms")
    op.drop_table("forms")

    bind = op.get_bind()
    question_type.drop(bind, checkfirst=True)
    form_status.drop(bind, checkfirst=True)
