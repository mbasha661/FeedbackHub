"""Streaming CSV export of a form's responses.

Layout: `Submitted At, <active question labels by position>, <deleted labels + " (deleted)">,
Overall sentiment`. One row per response, oldest first. Checkbox answers are joined with
"; ". Cells starting with = + - @ TAB or CR get a leading `'` (CSV/formula injection).
The stream starts with a UTF-8 BOM so Excel detects the encoding.

The generator opens its own DB session, so it does not depend on the request-scoped session
still being open while the body streams.
"""

from __future__ import annotations

import csv
import io
import logging
from collections.abc import Iterator, Sequence
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any
from uuid import UUID

from sqlalchemy import select, tuple_
from sqlalchemy.orm import Session

from app.database import SessionLocal
from app.models import Answer, Question, Response, SentimentStatus
from app.services.response_service import overall_sentiment

logger = logging.getLogger(__name__)

BOM = "﻿"
BATCH_SIZE = 500
CHECKBOX_SEPARATOR = "; "
INJECTION_PREFIXES = ("=", "+", "-", "@", "\t", "\r")
OVERALL_SENTIMENT_HEADER = "Overall sentiment"


@dataclass(frozen=True)
class CsvColumn:
    """One question column in the export."""

    question_id: int
    header: str


def export_filename(slug: str) -> str:
    """Return the download filename for a form's export."""
    return f"{slug}-responses.csv"


def escape_cell(value: str) -> str:
    """
    Neutralise spreadsheet formula injection.

    Args:
        value: Cell text

    Returns:
        The text with a leading `'` if it starts with = + - @ TAB or CR
    """
    if value.startswith(INJECTION_PREFIXES):
        return "'" + value
    return value


def format_value(value: Any) -> str:
    """Render a stored answer value (str, list[str] or int) as cell text (unescaped)."""
    if value is None:
        return ""
    if isinstance(value, list):
        return CHECKBOX_SEPARATOR.join(str(v) for v in value)
    return str(value)


def format_timestamp(value: datetime) -> str:
    """Render a timestamp as ISO-8601 UTC, e.g. `2026-12-12T09:30:00Z`."""
    if value.tzinfo is None:
        value = value.replace(tzinfo=UTC)
    return value.astimezone(UTC).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def load_columns(db: Session, form_id: UUID) -> list[CsvColumn]:
    """
    Build the question columns: active questions by position, then deleted ones.

    Args:
        db: Database session
        form_id: Form id

    Returns:
        Columns in export order
    """
    rows = db.execute(
        select(Question.id, Question.label, Question.is_deleted)
        .where(Question.form_id == form_id)
        .order_by(Question.is_deleted, Question.position, Question.id)
    ).all()
    return [
        CsvColumn(question_id=qid, header=f"{label} (deleted)" if deleted else label)
        for qid, label, deleted in rows
    ]


def _write_row(cells: Sequence[str]) -> str:
    """Serialise one CSV row (cells are escaped here)."""
    buffer = io.StringIO()
    csv.writer(buffer).writerow([escape_cell(c) for c in cells])
    return buffer.getvalue()


def _response_batches(db: Session, form_id: UUID) -> Iterator[list[tuple[UUID, datetime]]]:
    """Yield (response id, submitted_at) batches, oldest first, using keyset pagination."""
    last: tuple[datetime, UUID] | None = None
    while True:
        query = (
            select(Response.id, Response.submitted_at)
            .where(Response.form_id == form_id)
            .order_by(Response.submitted_at, Response.id)
            .limit(BATCH_SIZE)
        )
        if last is not None:
            query = query.where(tuple_(Response.submitted_at, Response.id) > tuple_(*last))
        batch = [(rid, ts) for rid, ts in db.execute(query).all()]
        if not batch:
            return
        yield batch
        last = (batch[-1][1], batch[-1][0])
        if len(batch) < BATCH_SIZE:
            return


def generate_csv(form_id: UUID) -> Iterator[str]:
    """
    Stream the CSV export for a form.

    Args:
        form_id: Form id (access must already have been checked by the caller)

    Yields:
        The BOM, the header row, then one chunk of rows per batch of responses
    """
    with SessionLocal() as db:
        columns = load_columns(db, form_id)
        yield BOM
        yield _write_row(["Submitted At", *(c.header for c in columns), OVERALL_SENTIMENT_HEADER])

        exported = 0
        for batch in _response_batches(db, form_id):
            ids = [rid for rid, _ in batch]
            answers: dict[UUID, dict[int, Any]] = {rid: {} for rid in ids}
            scores: dict[UUID, list[float]] = {rid: [] for rid in ids}
            for response_id, question_id, value, status, score in db.execute(
                select(
                    Answer.response_id,
                    Answer.question_id,
                    Answer.value,
                    Answer.sentiment_status,
                    Answer.sentiment_score,
                ).where(Answer.response_id.in_(ids))
            ):
                answers[response_id][question_id] = value
                if status == SentimentStatus.DONE and score is not None:
                    scores[response_id].append(score)

            chunk = io.StringIO()
            for rid, submitted_at in batch:
                overall = overall_sentiment(scores[rid])
                row = [
                    format_timestamp(submitted_at),
                    *(format_value(answers[rid].get(c.question_id)) for c in columns),
                    overall.value if overall else "",
                ]
                chunk.write(_write_row(row))
            exported += len(batch)
            yield chunk.getvalue()

        logger.info("CSV export for form %s: %d responses", form_id, exported)
