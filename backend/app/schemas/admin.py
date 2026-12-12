"""Admin panel schemas (match the frontend `AdminStats` and `AdminFormRow` types)."""

from datetime import datetime
from uuid import UUID

from app.models import FormStatus
from app.schemas.common import CamelModel


class AdminStats(CamelModel):
    """Platform-wide counters for the admin dashboard."""

    total_forms: int
    published_forms: int
    total_responses: int
    responses_last_7_days: int


class AdminFormRow(CamelModel):
    """One form in the admin list (never includes token data)."""

    id: UUID
    slug: str
    title: str
    status: FormStatus
    admin_locked: bool
    response_count: int
    created_at: datetime
