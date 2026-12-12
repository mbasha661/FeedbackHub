"""Insights aggregation for one form, computed in SQL (GROUP BY), never per response in Python.

Query budget per call (independent of the number of responses):
totals, daily counts, active questions, choice counts, checkbox "answered" counts,
rating stats, text counts, text latest-50 (window function), text sentiment counts,
sentiment status counts, sentiment average and sentiment daily counts.
"""

from __future__ import annotations

import datetime as dt
import logging
from collections import defaultdict
from collections.abc import Sequence
from decimal import ROUND_HALF_UP, Decimal
from typing import Any
from uuid import UUID

from sqlalchemy import Numeric, Text, and_, case, cast, func, literal_column, select
from sqlalchemy.orm import Session
from sqlalchemy.sql.elements import ColumnElement

from app.config import get_settings
from app.models import Answer, Form, Question, QuestionType, Response, SentimentStatus
from app.schemas.insights import (
    ChoiceQuestionInsight,
    DailyCount,
    Insights,
    OptionCount,
    QuestionInsight,
    RatingBucket,
    RatingQuestionInsight,
    SentimentCounts,
    SentimentDaily,
    SentimentInsights,
    TextAnswerItem,
    TextQuestionInsight,
)

logger = logging.getLogger(__name__)

DAILY_WINDOW_DAYS = 30
LATEST_TEXT_LIMIT = 50
RATING_VALUES: tuple[int, ...] = (1, 2, 3, 4, 5)
YES_NO_OPTIONS: tuple[str, ...] = ("yes", "no")

TEXT_TYPES = frozenset({QuestionType.SHORT_TEXT, QuestionType.LONG_TEXT})
SINGLE_CHOICE_TYPES = frozenset({QuestionType.MULTIPLE_CHOICE, QuestionType.YES_NO})

# `value #>> '{}'`: a JSONB scalar as text (literal, not a bind, so PG types the text[] path).
_VALUE_TEXT: ColumnElement[str] = Answer.value.op("#>>", return_type=Text)(literal_column("'{}'"))
_VALUE_KIND: ColumnElement[str] = func.jsonb_typeof(Answer.value)


def _round(value: Decimal | float, places: int) -> float:
    """Round half-up to `places` decimals (avoids float banker's rounding surprises)."""
    quantum = Decimal(1).scaleb(-places)
    return float(Decimal(str(value)).quantize(quantum, rounding=ROUND_HALF_UP))


def _percent(count: int, answered: int) -> float:
    """Share of `answered` as a percentage with 1 decimal place (0.0 when nothing answered)."""
    if answered <= 0:
        return 0.0
    return _round(Decimal(count) * 100 / Decimal(answered), 1)


def _utc_day(column: Any) -> ColumnElement[dt.datetime]:
    """`date_trunc('day', ts AT TIME ZONE 'UTC')`: the UTC day, independent of session TZ."""
    return func.date_trunc("day", func.timezone("UTC", column))


def _window(today: dt.date) -> tuple[list[dt.date], dt.datetime]:
    """Return the 30 UTC days ending today (oldest first) and the UTC start of the first day."""
    days = [today - dt.timedelta(days=offset) for offset in range(DAILY_WINDOW_DAYS - 1, -1, -1)]
    start = dt.datetime.combine(days[0], dt.time.min, tzinfo=dt.UTC)
    return days, start


def _as_date(value: dt.datetime | dt.date) -> dt.date:
    """Normalize a date_trunc result (naive timestamp) to a date."""
    return value.date() if isinstance(value, dt.datetime) else value


def _response_totals(
    db: Session, form_id: UUID
) -> tuple[int, dt.datetime | None, dt.datetime | None]:
    """Count the form's responses and find the first/last submission time."""
    row = db.execute(
        select(
            func.count(Response.id),
            func.min(Response.submitted_at),
            func.max(Response.submitted_at),
        ).where(Response.form_id == form_id)
    ).one()
    return int(row[0]), row[1], row[2]


def _daily_counts(
    db: Session, form_id: UUID, days: list[dt.date], start: dt.datetime
) -> list[DailyCount]:
    """Responses per UTC day over the window, zero-filled, oldest to newest."""
    day = _utc_day(Response.submitted_at).label("day")
    rows = db.execute(
        select(day, func.count(Response.id))
        .where(Response.form_id == form_id, Response.submitted_at >= start)
        .group_by(day)
    ).all()
    by_day = {_as_date(row[0]): int(row[1]) for row in rows}
    return [DailyCount(date=d, count=by_day.get(d, 0)) for d in days]


def _choice_insights(
    db: Session, questions: Sequence[Question]
) -> dict[int, ChoiceQuestionInsight]:
    """Option counts: multiple_choice / yes_no by GROUP BY value, checkboxes by array element."""
    if not questions:
        return {}
    single_ids = [q.id for q in questions if q.type in SINGLE_CHOICE_TYPES]
    checkbox_ids = [q.id for q in questions if q.type == QuestionType.CHECKBOXES]
    counts: dict[int, dict[str, int]] = defaultdict(dict)
    answered: dict[int, int] = {}

    if single_ids:
        rows = db.execute(
            select(Answer.question_id, _VALUE_TEXT.label("v"), func.count(Answer.id))
            .where(Answer.question_id.in_(single_ids), _VALUE_KIND == "string")
            .group_by(Answer.question_id, _VALUE_TEXT)
        ).all()
        for qid, value, count in rows:
            counts[qid][value] = int(count)

    if checkbox_ids:
        # Guard the set-returning function against non-array values.
        array_value = case(
            (_VALUE_KIND == "array", Answer.value), else_=literal_column("'[]'::jsonb")
        )
        element = func.jsonb_array_elements_text(array_value).table_valued("value").alias("el")
        rows = db.execute(
            select(Answer.question_id, element.c.value, func.count(func.distinct(Answer.id)))
            .select_from(Answer)
            .join(element, literal_column("true"))
            .where(Answer.question_id.in_(checkbox_ids))
            .group_by(Answer.question_id, element.c.value)
        ).all()
        for qid, value, count in rows:
            counts[qid][value] = int(count)

        # "answered" = answers that picked at least one option still defined on the question.
        valid = func.jsonb_array_elements_text(array_value).table_valued("value").alias("vel")
        answered_rows = db.execute(
            select(Answer.question_id, func.count(func.distinct(Answer.id)))
            .select_from(Answer)
            .join(Question, Question.id == Answer.question_id)
            .join(valid, literal_column("true"))
            .where(
                Answer.question_id.in_(checkbox_ids),
                Question.options.has_key(valid.c.value),
            )
            .group_by(Answer.question_id)
        ).all()
        answered.update({qid: int(count) for qid, count in answered_rows})

    result: dict[int, ChoiceQuestionInsight] = {}
    for q in questions:
        options = list(YES_NO_OPTIONS) if q.type == QuestionType.YES_NO else list(q.options)
        per_option = counts.get(q.id, {})
        if q.type == QuestionType.CHECKBOXES:
            total = answered.get(q.id, 0)
        else:  # values no longer in the options are ignored entirely
            total = sum(per_option.get(option, 0) for option in options)
        result[q.id] = ChoiceQuestionInsight(
            question_id=q.id,
            type=q.type.value,
            answered=total,
            options=[
                OptionCount(
                    option=option,
                    count=per_option.get(option, 0),
                    percent=_percent(per_option.get(option, 0), total),
                )
                for option in options
            ],
        )
    return result


def _rating_insights(
    db: Session, questions: Sequence[Question]
) -> dict[int, RatingQuestionInsight]:
    """Rating distribution (GROUP BY value) and AVG over valid 1-5 ratings."""
    if not questions:
        return {}
    ids = [q.id for q in questions]
    # CASE guards the cast: PG does not promise to evaluate the jsonb_typeof filter first.
    rating = case((_VALUE_KIND == "number", cast(Answer.value, Numeric)), else_=None)
    valid = and_(Answer.question_id.in_(ids), rating.in_(RATING_VALUES))
    dist: dict[int, dict[int, int]] = defaultdict(dict)
    for qid, value, count in db.execute(
        select(Answer.question_id, rating.label("r"), func.count(Answer.id))
        .where(valid)
        .group_by(Answer.question_id, rating)
    ).all():
        dist[qid][int(value)] = int(count)
    averages: dict[int, Decimal] = {
        qid: avg
        for qid, avg in db.execute(
            select(Answer.question_id, func.avg(rating)).where(valid).group_by(Answer.question_id)
        ).all()
    }

    result: dict[int, RatingQuestionInsight] = {}
    for q in questions:
        buckets = dist.get(q.id, {})
        avg = averages.get(q.id)
        result[q.id] = RatingQuestionInsight(
            question_id=q.id,
            type="rating",
            answered=sum(buckets.values()),
            average=_round(avg, 2) if avg is not None else None,
            distribution=[RatingBucket(rating=r, count=buckets.get(r, 0)) for r in RATING_VALUES],
        )
    return result


def _text_insights(db: Session, questions: Sequence[Question]) -> dict[int, TextQuestionInsight]:
    """Answer counts, per-label sentiment counts and the latest 50 answers (window function)."""
    if not questions:
        return {}
    ids = [q.id for q in questions]
    is_text = and_(Answer.question_id.in_(ids), _VALUE_KIND == "string")

    answered: dict[int, int] = {
        qid: int(count)
        for qid, count in db.execute(
            select(Answer.question_id, func.count(Answer.id))
            .where(is_text)
            .group_by(Answer.question_id)
        ).all()
    }

    sentiment_counts: dict[int, dict[str, int]] = defaultdict(dict)
    for qid, label, count in db.execute(
        select(Answer.question_id, Answer.sentiment, func.count(Answer.id))
        .where(
            is_text,
            Answer.sentiment_status == SentimentStatus.DONE,
            Answer.sentiment.is_not(None),
        )
        .group_by(Answer.question_id, Answer.sentiment)
    ).all():
        sentiment_counts[qid][str(label)] = int(count)

    row_number = (
        func.row_number()
        .over(
            partition_by=Answer.question_id,
            order_by=(Response.submitted_at.desc(), Answer.id.desc()),
        )
        .label("rn")
    )
    ranked = (
        select(
            Answer.question_id.label("question_id"),
            Answer.response_id.label("response_id"),
            _VALUE_TEXT.label("value"),
            Response.submitted_at.label("submitted_at"),
            Answer.sentiment.label("sentiment"),
            Answer.sentiment_score.label("sentiment_score"),
            Answer.id.label("answer_id"),
            row_number,
        )
        .join(Response, Response.id == Answer.response_id)
        .where(is_text)
        .subquery()
    )
    latest: dict[int, list[TextAnswerItem]] = defaultdict(list)
    for row in db.execute(
        select(
            ranked.c.question_id,
            ranked.c.response_id,
            ranked.c.value,
            ranked.c.submitted_at,
            ranked.c.sentiment,
            ranked.c.sentiment_score,
        )
        .where(ranked.c.rn <= LATEST_TEXT_LIMIT)
        .order_by(ranked.c.question_id, ranked.c.rn)
    ).all():
        latest[row.question_id].append(
            TextAnswerItem(
                response_id=row.response_id,
                value=row.value,
                submitted_at=row.submitted_at,
                sentiment=row.sentiment,
                sentiment_score=row.sentiment_score,
            )
        )

    return {
        q.id: TextQuestionInsight(
            question_id=q.id,
            type=q.type.value,
            answered=answered.get(q.id, 0),
            sentiment_counts=SentimentCounts(**sentiment_counts.get(q.id, {})),
            latest=latest.get(q.id, []),
        )
        for q in questions
    }


def _sentiment_insights(
    db: Session, text_question_ids: list[int], days: list[dt.date], start: dt.datetime
) -> SentimentInsights:
    """Form-wide sentiment status/label counts, average score and daily per-label counts."""
    enabled = get_settings().ai_enabled
    if not text_question_ids:
        return SentimentInsights(
            enabled=enabled,
            analyzed=0,
            pending=0,
            failed=0,
            counts=SentimentCounts(),
            average_score=None,
            daily=[SentimentDaily(date=d) for d in days],
        )

    in_scope = Answer.question_id.in_(text_question_ids)
    done = and_(in_scope, Answer.sentiment_status == SentimentStatus.DONE)

    status_counts: dict[str, int] = {}
    label_counts: dict[str, int] = {}
    for status, label, count in db.execute(
        select(Answer.sentiment_status, Answer.sentiment, func.count(Answer.id))
        .where(in_scope, Answer.sentiment_status.is_not(None))
        .group_by(Answer.sentiment_status, Answer.sentiment)
    ).all():
        status_key = str(status)
        status_counts[status_key] = status_counts.get(status_key, 0) + int(count)
        if status_key == SentimentStatus.DONE.value and label is not None:
            label_key = str(label)
            label_counts[label_key] = label_counts.get(label_key, 0) + int(count)

    average = db.execute(
        select(func.avg(Answer.sentiment_score)).where(done, Answer.sentiment_score.is_not(None))
    ).scalar_one()

    day = _utc_day(Response.submitted_at).label("day")
    daily: dict[dt.date, dict[str, int]] = defaultdict(dict)
    for day_value, label, count in db.execute(
        select(day, Answer.sentiment, func.count(Answer.id))
        .join(Response, Response.id == Answer.response_id)
        .where(done, Answer.sentiment.is_not(None), Response.submitted_at >= start)
        .group_by(day, Answer.sentiment)
    ).all():
        daily[_as_date(day_value)][str(label)] = int(count)

    return SentimentInsights(
        enabled=enabled,
        analyzed=status_counts.get(SentimentStatus.DONE.value, 0),
        pending=status_counts.get(SentimentStatus.PENDING.value, 0),
        failed=status_counts.get(SentimentStatus.FAILED.value, 0),
        counts=SentimentCounts(**label_counts),
        average_score=_round(average, 2) if average is not None else None,
        daily=[SentimentDaily(date=d, **daily.get(d, {})) for d in days],
    )


def get_insights(db: Session, form: Form, today: dt.date | None = None) -> Insights:
    """
    Build the insights payload for a form.

    Args:
        db: Database session
        form: The form (already access-checked)
        today: UTC date that ends the 30-day window (defaults to the current UTC date; for tests)

    Returns:
        Insights with zeroed stats when the form has no responses
    """
    today = today or dt.datetime.now(dt.UTC).date()
    days, start = _window(today)

    total, first_at, last_at = _response_totals(db, form.id)
    daily = _daily_counts(db, form.id, days, start)

    questions = list(
        db.scalars(
            select(Question)
            .where(Question.form_id == form.id, Question.is_deleted.is_(False))
            .order_by(Question.position, Question.id)
        ).all()
    )
    choice_qs = [q for q in questions if q.type in SINGLE_CHOICE_TYPES | {QuestionType.CHECKBOXES}]
    rating_qs = [q for q in questions if q.type == QuestionType.RATING]
    text_qs = [q for q in questions if q.type in TEXT_TYPES]

    by_id: dict[int, QuestionInsight] = {}
    by_id.update(_choice_insights(db, choice_qs))
    by_id.update(_rating_insights(db, rating_qs))
    by_id.update(_text_insights(db, text_qs))

    sentiment = _sentiment_insights(db, [q.id for q in text_qs], days, start)
    logger.info(
        "Insights computed for form %s (%d responses, %d questions)",
        form.id,
        total,
        len(questions),
    )
    return Insights(
        total_responses=total,
        first_response_at=first_at,
        last_response_at=last_at,
        daily=daily,
        questions=[by_id[q.id] for q in questions if q.id in by_id],
        sentiment=sentiment,
    )
