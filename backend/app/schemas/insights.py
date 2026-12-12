"""Insights schemas: match the frontend `Insights`, `QuestionInsight` and `SentimentInsights`."""

import datetime as dt
from typing import Annotated, Literal
from uuid import UUID

from pydantic import Field

from app.models import Sentiment
from app.schemas.common import CamelModel


class DailyCount(CamelModel):
    """Responses submitted on one UTC day."""

    date: dt.date
    count: int


class SentimentCounts(CamelModel):
    """Number of analyzed answers per sentiment label."""

    positive: int = 0
    neutral: int = 0
    negative: int = 0


class SentimentDaily(CamelModel):
    """Analyzed answers per sentiment label on one UTC day (by response submission time)."""

    date: dt.date
    positive: int = 0
    neutral: int = 0
    negative: int = 0


class SentimentInsights(CamelModel):
    """Form-wide AI sentiment breakdown for text answers."""

    enabled: bool
    analyzed: int
    pending: int
    failed: int
    counts: SentimentCounts
    average_score: float | None
    daily: list[SentimentDaily]


class OptionCount(CamelModel):
    """How many answers picked one option, and the share of `answered`."""

    option: str
    count: int
    percent: float


class ChoiceQuestionInsight(CamelModel):
    """Insight for multiple_choice, checkboxes and yes_no questions."""

    question_id: int
    type: Literal["multiple_choice", "checkboxes", "yes_no"]
    answered: int
    options: list[OptionCount]


class RatingBucket(CamelModel):
    """Number of answers with one rating value."""

    rating: Literal[1, 2, 3, 4, 5]
    count: int


class RatingQuestionInsight(CamelModel):
    """Insight for rating questions (1-5)."""

    question_id: int
    type: Literal["rating"]
    answered: int
    average: float | None
    distribution: list[RatingBucket]


class TextAnswerItem(CamelModel):
    """One recent text answer with its sentiment (if analyzed)."""

    response_id: UUID
    value: str
    submitted_at: dt.datetime
    sentiment: Sentiment | None
    sentiment_score: float | None


class TextQuestionInsight(CamelModel):
    """Insight for short_text and long_text questions."""

    question_id: int
    type: Literal["short_text", "long_text"]
    answered: int
    sentiment_counts: SentimentCounts
    latest: list[TextAnswerItem]


QuestionInsight = Annotated[
    ChoiceQuestionInsight | RatingQuestionInsight | TextQuestionInsight,
    Field(discriminator="type"),
]


class Insights(CamelModel):
    """Aggregated analytics for one form."""

    total_responses: int
    first_response_at: dt.datetime | None
    last_response_at: dt.datetime | None
    daily: list[DailyCount]
    questions: list[QuestionInsight]
    sentiment: SentimentInsights
