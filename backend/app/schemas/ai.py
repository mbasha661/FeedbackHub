"""Schemas for the AI endpoints (sentiment retry, theme summary)."""

from datetime import datetime

from app.models import Sentiment
from app.schemas.common import CamelModel


class AiTheme(CamelModel):
    """One recurring theme: `{theme, sentiment, mentions}`."""

    theme: str
    sentiment: Sentiment
    mentions: int


class AiSummary(CamelModel):
    """Cached AI theme summary. `stale` = new responses arrived since it was generated."""

    summary: str
    themes: list[AiTheme]
    response_count: int
    model: str
    generated_at: datetime
    stale: bool


class SentimentRetryResult(CamelModel):
    """Result of re-queuing sentiment analysis: `{queued}`."""

    queued: int
