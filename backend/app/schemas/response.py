"""Schemas for the Responses module: public form, submission, and response listing."""

from __future__ import annotations

from datetime import datetime
from typing import Annotated
from uuid import UUID

from pydantic import Field, StrictInt, StrictStr

from app.models import FormStatus, Sentiment, SentimentStatus
from app.schemas.common import CamelModel
from app.schemas.question import QuestionOut

# Hard caps at the schema level. Per-type rules (short_text <= 500, long_text <= 5,000,
# rating 1-5, options, ...) are enforced in `response_service.validate_answers`, which reports
# them per question (`loc: ["answers", questionId]`). This cap is deliberately looser so those
# per-question errors are reachable; the 256 KB body limit bounds the request as a whole.
MAX_TEXT_LENGTH = 20_000
MAX_OPTION_LENGTH = 200
MAX_CHECKBOX_SELECTIONS = 20
MAX_ANSWERS = 100
MAX_HONEYPOT_LENGTH = 2_000

TextValue = Annotated[StrictStr, Field(max_length=MAX_TEXT_LENGTH)]
CheckboxValue = Annotated[
    list[Annotated[StrictStr, Field(max_length=MAX_OPTION_LENGTH)]],
    Field(max_length=MAX_CHECKBOX_SELECTIONS),
]

# Wire type `AnswerValue = string | string[] | number`. Strict types so `true` is not read as 1
# and `"5"` is not read as a rating.
AnswerValue = TextValue | CheckboxValue | StrictInt


class PublicForm(CamelModel):
    """A form as respondents see it: active questions only, no ids or token data."""

    slug: str
    title: str
    description: str | None
    status: FormStatus
    thank_you_message: str | None
    questions: list[QuestionOut]


class AnswerIn(CamelModel):
    """One submitted answer. `null` is accepted and treated as "not answered"."""

    question_id: int
    value: AnswerValue | None = None


class SubmitResponse(CamelModel):
    """Body of `POST /public/forms/{slug}/responses`. `website` is a honeypot (must be empty)."""

    answers: list[AnswerIn] = Field(default_factory=list, max_length=MAX_ANSWERS)
    website: str | None = Field(default=None, max_length=MAX_HONEYPOT_LENGTH)


class SubmitResult(CamelModel):
    """Result of a submission: the new response id."""

    id: UUID


class AnswerOut(CamelModel):
    """A stored answer with its AI sentiment fields."""

    question_id: int
    value: str | list[str] | int
    sentiment: Sentiment | None
    sentiment_score: float | None
    sentiment_status: SentimentStatus | None


class ResponseItem(CamelModel):
    """A response as shown to the form owner."""

    id: UUID
    submitted_at: datetime
    overall_sentiment: Sentiment | None
    answers: list[AnswerOut]
