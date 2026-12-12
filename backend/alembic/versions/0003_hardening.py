"""Hardening: sentiment claims, admin lock, forms.created_at index.

Revision ID: 0003
Revises: 0002
Create Date: 2026-12-12

"""
from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0003"
down_revision: str | Sequence[str] | None = "0002"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "answers",
        sa.Column("sentiment_claimed_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "forms",
        sa.Column("admin_locked", sa.Boolean(), server_default=sa.false(), nullable=False),
    )
    op.create_index("ix_forms_created_at", "forms", ["created_at"])


def downgrade() -> None:
    op.drop_index("ix_forms_created_at", table_name="forms")
    op.drop_column("forms", "admin_locked")
    op.drop_column("answers", "sentiment_claimed_at")
