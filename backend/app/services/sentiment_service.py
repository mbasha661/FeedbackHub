"""AI sentiment analysis and theme summaries (OpenAI).

Public interface (other modules depend on these exact names/signatures):

- initial_status(question_type, value) -> SentimentStatus | None
    Status to store when an answer is first saved: None for non-text questions, SKIPPED if AI
    is disabled or the text is shorter than 3 chars, otherwise PENDING.
- schedule_analysis(background_tasks, answer_ids) -> None
    Queue background analysis for the given answer ids (no-op for an empty list or AI disabled).
- analyze_answers(answer_ids) -> None
    Runs in the background with its own DB session; writes sentiment results.
- startup_sweep() -> int
    Called at app startup (and every 10 minutes by ``start_periodic_sweep``); re-queues stuck
    PENDING answers. Returns the number queued.
- claim_answers(db, ids) -> list[int]
    Atomically claim pending answers (``sentiment_claimed_at``); only claimed ids are analysed.
- retry_form(db, form) -> list[int]
- get_summary(db, form) -> AiSummary
- generate_summary(db, form) -> AiSummary

Logging never includes feedback text, prompts or model output: only counts and error classes.
"""

from __future__ import annotations

import logging
import threading
import uuid
from collections.abc import Sequence
from datetime import UTC, datetime, timedelta
from typing import Any, NamedTuple

from fastapi import BackgroundTasks, HTTPException, status
from sqlalchemy import and_, func, literal_column, or_, select, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from app.ai import openai_client
from app.config import get_settings
from app.database import SessionLocal
from app.exceptions import ConflictError, NotFoundError
from app.models import (
    Answer,
    Form,
    FormSummary,
    Question,
    QuestionType,
    Response,
    Sentiment,
    SentimentStatus,
)
from app.schemas.ai import AiSummary, AiTheme

logger = logging.getLogger(__name__)

TEXT_TYPES = frozenset({QuestionType.SHORT_TEXT, QuestionType.LONG_TEXT})
MIN_TEXT_LENGTH = 3
BATCH_SIZE = 20
MAX_QUEUE = 500
SWEEP_MIN_AGE = timedelta(minutes=1)
CLAIM_TIMEOUT = timedelta(minutes=5)
SWEEP_INTERVAL_SECONDS = 600.0
SUMMARY_MAX_ANSWERS = 200
SUMMARY_MIN_ANSWERS = 3
SUMMARY_ITEM_MAX_CHARS = 500
SUMMARY_TOTAL_MAX_CHARS = 60_000

AI_DISABLED_DETAIL = "AI features are not configured"
AI_FAILED_DETAIL = "AI summary generation failed; please try again later"


class _WorkItem(NamedTuple):
    """An answer to classify, copied out of the ORM so no session is needed later."""

    id: int
    label: str
    text: str
    form_id: uuid.UUID


class AIDisabledError(HTTPException):
    """AI features are switched off or not configured (503)."""

    def __init__(self) -> None:
        super().__init__(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=AI_DISABLED_DETAIL)


class AIServiceError(HTTPException):
    """The OpenAI request failed or returned unusable output (502)."""

    def __init__(self) -> None:
        super().__init__(status_code=status.HTTP_502_BAD_GATEWAY, detail=AI_FAILED_DETAIL)


# --------------------------------------------------------------------------- answer analysis


def initial_status(question_type: QuestionType, value: Any) -> SentimentStatus | None:
    """Return the sentiment status to store for a newly saved answer."""
    if question_type not in TEXT_TYPES:
        return None
    if not get_settings().ai_enabled:
        return SentimentStatus.SKIPPED
    if not isinstance(value, str) or len(value.strip()) < MIN_TEXT_LENGTH:
        return SentimentStatus.SKIPPED
    return SentimentStatus.PENDING


def schedule_analysis(background_tasks: BackgroundTasks, answer_ids: Sequence[int]) -> None:
    """Queue background sentiment analysis for the given answers."""
    if answer_ids and get_settings().ai_enabled:
        background_tasks.add_task(analyze_answers, list(answer_ids))


def _set_status_by_id(db: Session, ids: Sequence[int], new_status: SentimentStatus) -> None:
    """Set a status on answers by id without touching their sentiment fields (no commit)."""
    if ids:
        db.execute(
            update(Answer)
            .where(Answer.id.in_(list(ids)))
            .values(sentiment_status=new_status)
            .execution_options(synchronize_session=False)
        )


def claim_answers(db: Session, answer_ids: Sequence[int]) -> list[int]:
    """
    Atomically claim pending answers for analysis (commits).

    An answer can be claimed when it is pending and either unclaimed or claimed more than
    ``CLAIM_TIMEOUT`` ago (its worker presumably died). Concurrent workers therefore never
    analyse the same answer twice.

    Args:
        db: Database session
        answer_ids: Candidate answer ids

    Returns:
        The ids this caller now owns, in ascending order
    """
    if not answer_ids:
        return []
    now = func.now()
    claimed = db.scalars(
        update(Answer)
        .where(
            Answer.id.in_(list(answer_ids)),
            Answer.sentiment_status == SentimentStatus.PENDING,
            or_(
                Answer.sentiment_claimed_at.is_(None),
                Answer.sentiment_claimed_at < now - CLAIM_TIMEOUT,
            ),
        )
        .values(sentiment_claimed_at=now)
        .returning(Answer.id)
        .execution_options(synchronize_session=False)
    ).all()
    db.commit()
    return sorted(claimed)


def _utc_midnight() -> datetime:
    """Start of the current UTC day."""
    return datetime.now(UTC).replace(hour=0, minute=0, second=0, microsecond=0)


def _used_today(db: Session) -> tuple[int, dict[uuid.UUID, int]]:
    """
    Count answers sent to the AI today (UTC): analysed today plus pending ones claimed today.

    Returns:
        (global count, count per form id)
    """
    since = _utc_midnight()
    used = or_(
        Answer.sentiment_analyzed_at >= since,
        and_(
            Answer.sentiment_status == SentimentStatus.PENDING,
            Answer.sentiment_claimed_at >= since,
        ),
    )
    rows = db.execute(
        select(Response.form_id, func.count(Answer.id))
        .join(Response, Answer.response_id == Response.id)
        .where(used)
        .group_by(Response.form_id)
    ).all()
    per_form = {form_id: int(count) for form_id, count in rows}
    return sum(per_form.values()), per_form


def _apply_daily_limits(
    work: list[_WorkItem], used: tuple[int, dict[uuid.UUID, int]]
) -> tuple[list[_WorkItem], list[int]]:
    """
    Split work into what fits today's global and per-form AI budgets and what does not.

    Args:
        work: Claimed answers, in order
        used: ``_used_today`` counts taken before the claim

    Returns:
        (work within budget, ids over budget)
    """
    settings = get_settings()
    used_total, used_per_form = used[0], dict(used[1])
    remaining_total = settings.ai_daily_answer_limit - used_total
    kept: list[_WorkItem] = []
    over: list[int] = []
    for item in work:
        form_used = used_per_form.get(item.form_id, 0)
        if remaining_total <= 0 or form_used >= settings.ai_form_daily_answer_limit:
            over.append(item.id)
            continue
        kept.append(item)
        remaining_total -= 1
        used_per_form[item.form_id] = form_used + 1
    return kept, over


def _classify_batch(
    llm: openai_client.SentimentLLM, batch: list[_WorkItem]
) -> tuple[dict[int, openai_client.SentimentResult], bool]:
    """
    Classify one batch without any database connection held.

    Returns:
        (results by answer id, whether the request itself failed)
    """
    items: list[openai_client.ClassifyItem] = [
        {"id": item.id, "question": item.label, "text": item.text} for item in batch
    ]
    try:
        results = llm.classify(items)
    except Exception as exc:  # any API/validation failure fails the whole batch
        logger.warning("Sentiment batch of %d failed (%s)", len(batch), type(exc).__name__)
        return {}, True
    wanted = {item.id for item in batch}
    by_id: dict[int, openai_client.SentimentResult] = {}
    for result in results:
        if result.id in wanted and result.id not in by_id:  # ignore unknown/duplicate ids
            by_id[result.id] = result
    return by_id, False


def _write_batch(
    batch: list[_WorkItem], results: dict[int, openai_client.SentimentResult]
) -> tuple[int, int]:
    """
    Persist one batch's results in a fresh session (commits). Answers without a result fail.

    Returns:
        (done, failed) counts
    """
    now = datetime.now(UTC)
    with SessionLocal() as db:
        for answer_id, result in results.items():
            db.execute(
                update(Answer)
                .where(Answer.id == answer_id)
                .values(
                    sentiment=Sentiment(result.sentiment),
                    sentiment_score=result.score,
                    sentiment_status=SentimentStatus.DONE,
                    sentiment_analyzed_at=now,
                )
                .execution_options(synchronize_session=False)
            )
        missing = [item.id for item in batch if item.id not in results]
        _set_status_by_id(db, missing, SentimentStatus.FAILED)
        db.commit()
    return len(results), len(missing)


def _prepare_work(answer_ids: list[int]) -> list[_WorkItem] | None:
    """
    Load, filter, budget-check and claim the answers to analyse; commits and closes its session.

    Returns:
        The claimed work as plain values, or None when AI is disabled (answers marked skipped)
    """
    with SessionLocal() as db:
        rows = db.execute(
            select(Answer.id, Answer.value, Question.label, Response.form_id)
            .join(Question, Answer.question_id == Question.id)
            .join(Response, Answer.response_id == Response.id)
            .where(
                Answer.id.in_(answer_ids),
                Answer.sentiment_status == SentimentStatus.PENDING,
                Question.type.in_(TEXT_TYPES),
            )
            .order_by(Answer.id)
        ).all()
        if not rows:
            return []

        if openai_client.get_llm() is None:
            _set_status_by_id(db, [row.id for row in rows], SentimentStatus.SKIPPED)
            db.commit()
            logger.info("AI disabled: marked %d answers skipped", len(rows))
            return None

        work: list[_WorkItem] = []
        too_short: list[int] = []
        for row in rows:
            value = row.value
            if isinstance(value, str) and len(value.strip()) >= MIN_TEXT_LENGTH:
                work.append(_WorkItem(row.id, row.label, value, row.form_id))
            else:
                too_short.append(row.id)
        _set_status_by_id(db, too_short, SentimentStatus.SKIPPED)
        db.commit()

        used = _used_today(db)  # before claiming, so this call's own claims are not counted
        db.commit()
        claimed = set(claim_answers(db, [item.id for item in work]))
        work = [item for item in work if item.id in claimed]

        work, over = _apply_daily_limits(work, used)
        if over:
            _set_status_by_id(db, over, SentimentStatus.SKIPPED)
            db.commit()
            logger.warning("Daily AI answer limit reached: %d answers skipped", len(over))
        return work


def _fail_remaining(ids: Sequence[int]) -> None:
    """Best effort: mark claimed-but-unwritten answers failed after an unexpected error."""
    if not ids:
        return
    try:
        with SessionLocal() as db:
            db.execute(
                update(Answer)
                .where(Answer.id.in_(list(ids)), Answer.sentiment_status == SentimentStatus.PENDING)
                .values(sentiment_status=SentimentStatus.FAILED)
                .execution_options(synchronize_session=False)
            )
            db.commit()
    except Exception as exc:
        logger.error("Could not mark %d answers failed (%s)", len(ids), type(exc).__name__)


def analyze_answers(answer_ids: list[int]) -> None:
    """
    Analyze text answers with OpenAI and persist the results.

    Runs as a background task (or a sweep thread). No database connection is held while the
    model is called: the answers are read and claimed in one short session, each batch is
    classified with no session open, and its results are written in a new session.

    Only pending answers that this call manages to claim are processed (see
    ``claim_answers``), so concurrent workers never duplicate work. Answers over today's AI
    budget are marked skipped. Answers are sent in batches of up to 20; an answer that gets
    no matching result is marked failed, and a batch whose request fails is marked failed as a
    whole. With AI disabled the answers are marked skipped. On an unexpected error the
    remaining claimed answers are marked failed. Never raises.

    Args:
        answer_ids: Ids of answers to analyze
    """
    if not answer_ids:
        return
    remaining: list[int] = []
    try:
        work = _prepare_work(list(answer_ids))
        llm = openai_client.get_llm()
        if not work or llm is None:
            return
        remaining = [item.id for item in work]

        done = failed = 0
        for start in range(0, len(work), BATCH_SIZE):
            batch = work[start : start + BATCH_SIZE]
            results, request_failed = _classify_batch(llm, batch)
            if request_failed:
                results = {}
            batch_done, batch_failed = _write_batch(batch, results)
            done += batch_done
            failed += batch_failed
            written = {item.id for item in batch}
            remaining = [answer_id for answer_id in remaining if answer_id not in written]
        logger.info("Sentiment analysis finished: %d done, %d failed", done, failed)
    except Exception as exc:  # background work must never crash the worker
        logger.error("Sentiment analysis aborted (%s)", type(exc).__name__)
        _fail_remaining(remaining)


def _form_text_answers(form: Form) -> Any:
    """Base select of a form's text-answer ids (joined to response and question)."""
    return (
        select(Answer.id)
        .join(Response, Answer.response_id == Response.id)
        .join(Question, Answer.question_id == Question.id)
        .where(Response.form_id == form.id, Question.type.in_(TEXT_TYPES))
    )


def _requeueable() -> Any:
    """
    Answers that may be (re-)queued: failed ones, pending ones whose claim is stale, and
    pending ones never claimed whose response is older than ``SWEEP_MIN_AGE``.

    Needs ``Response`` joined.
    """
    now = func.now()
    return or_(
        Answer.sentiment_status == SentimentStatus.FAILED,
        and_(
            Answer.sentiment_status == SentimentStatus.PENDING,
            or_(
                Answer.sentiment_claimed_at < now - CLAIM_TIMEOUT,
                and_(
                    Answer.sentiment_claimed_at.is_(None),
                    Response.submitted_at < now - SWEEP_MIN_AGE,
                ),
            ),
        ),
    )


def retry_form(db: Session, form: Form) -> list[int]:
    """
    Re-queue a form's failed text answers and its stuck pending ones.

    Stuck means claimed more than 5 minutes ago, or never claimed and older than one minute;
    answers being analysed right now are left alone. The selected answers are reset to
    pending with no claim. Returns [] when AI is disabled.

    Args:
        db: Database session
        form: The form (already authorized)

    Returns:
        Up to 500 answer ids to analyze
    """
    if not get_settings().ai_enabled:
        return []
    ids = list(
        db.scalars(
            _form_text_answers(form).where(_requeueable()).order_by(Answer.id).limit(MAX_QUEUE)
        )
    )
    if ids:
        db.execute(
            update(Answer)
            .where(Answer.id.in_(ids))
            .values(sentiment_status=SentimentStatus.PENDING, sentiment_claimed_at=None)
            .execution_options(synchronize_session=False)
        )
    db.commit()
    logger.info("Sentiment retry queued %d answers", len(ids))
    return ids


def startup_sweep(*, background: bool = True) -> int:
    """
    Re-queue pending answers left over from a restart or a crashed worker.

    Picks up to 500 pending text answers that are stuck by the retry rule (claimed more than
    5 minutes ago, or never claimed and older than one minute) and analyzes them, in a daemon
    thread when ``background`` is true. Failed answers are left for an explicit retry.
    No-op when AI is disabled or the database is unreachable.

    Args:
        background: Run the analysis in a daemon thread (True) or inline (False)

    Returns:
        Number of answers queued
    """
    if not get_settings().ai_enabled:
        return 0
    try:
        with SessionLocal() as db:
            ids = list(
                db.scalars(
                    select(Answer.id)
                    .join(Response, Answer.response_id == Response.id)
                    .join(Question, Answer.question_id == Question.id)
                    .where(
                        Answer.sentiment_status == SentimentStatus.PENDING,
                        Question.type.in_(TEXT_TYPES),
                        _requeueable(),
                    )
                    .order_by(Answer.id)
                    .limit(MAX_QUEUE)
                )
            )
    except Exception as exc:
        logger.warning("Sentiment startup sweep skipped (%s)", type(exc).__name__)
        return 0
    if ids:
        if background:
            threading.Thread(
                target=analyze_answers, args=(ids,), name="sentiment-sweep", daemon=True
            ).start()
        else:
            analyze_answers(ids)
    return len(ids)


class PeriodicSweeper:
    """Daemon thread that runs ``startup_sweep`` every ``interval`` seconds until stopped."""

    def __init__(self, interval: float = SWEEP_INTERVAL_SECONDS) -> None:
        self.interval = interval
        self._stop = threading.Event()
        self._thread = threading.Thread(target=self._run, name="sentiment-sweeper", daemon=True)

    def start(self) -> PeriodicSweeper:
        """Start the loop and return self."""
        self._thread.start()
        return self

    def _run(self) -> None:
        while not self._stop.wait(self.interval):
            try:
                queued = startup_sweep(background=False)
                if queued:
                    logger.info("Periodic sweep analysed %d stuck answers", queued)
            except Exception as exc:  # pragma: no cover - startup_sweep never raises
                logger.warning("Periodic sweep failed (%s)", type(exc).__name__)

    def stop(self, timeout: float = 5.0) -> None:
        """Signal the loop to stop and wait briefly for it."""
        self._stop.set()
        if self._thread.is_alive():
            self._thread.join(timeout)


def start_periodic_sweep() -> PeriodicSweeper | None:
    """
    Start the 10-minute sweep loop, or return None when AI is disabled.

    Returns:
        The running sweeper (call ``stop()`` at shutdown), or None
    """
    if not get_settings().ai_enabled:
        return None
    return PeriodicSweeper().start()


# --------------------------------------------------------------------------- theme summary


def _response_count(db: Session, form: Form) -> int:
    """Current number of responses for a form."""
    return int(db.scalar(select(func.count(Response.id)).where(Response.form_id == form.id)) or 0)


def _to_schema(row: FormSummary, current_responses: int) -> AiSummary:
    """Build the API schema from a stored summary."""
    return AiSummary(
        summary=row.summary,
        themes=[AiTheme.model_validate(theme) for theme in (row.themes or [])],
        response_count=row.response_count,
        model=row.model,
        generated_at=row.generated_at,
        stale=current_responses > row.response_count,
    )


def get_summary(db: Session, form: Form) -> AiSummary:
    """
    Return the cached theme summary.

    Args:
        db: Database session
        form: The form (already authorized)

    Returns:
        The summary, with `stale` computed against the current response count

    Raises:
        NotFoundError: no summary has been generated yet (404)
    """
    row = db.scalar(select(FormSummary).where(FormSummary.form_id == form.id))
    if row is None:
        raise NotFoundError("No AI summary has been generated yet")
    return _to_schema(row, _response_count(db, form))


def _budget_summary_items(rows: Sequence[Any]) -> list[openai_client.SummaryItem]:
    """
    Cut each answer to 500 chars and keep the newest ones while the total stays ≤ 60,000.

    Args:
        rows: (question label, text) pairs, newest first

    Returns:
        The items to send
    """
    items: list[openai_client.SummaryItem] = []
    total = 0
    for label, text in rows:
        clipped = str(text).strip()[:SUMMARY_ITEM_MAX_CHARS]
        size = len(clipped) + len(label)
        if total + size > SUMMARY_TOTAL_MAX_CHARS:
            break
        total += size
        items.append({"question": label, "text": clipped})
    return items


def generate_summary(db: Session, form: Form) -> AiSummary:
    """
    Generate (or refresh) the theme summary from the latest ≤ 200 text answers.

    Only non-empty answers to active (not deleted) text questions are used; each is cut to
    500 characters and the newest are kept while the total stays within 60,000 characters.
    The request's session is committed (connection released) before the model is called, and
    the result is written in a new session.

    Args:
        db: Database session
        form: The form (already authorized)

    Returns:
        The stored summary

    Raises:
        AIDisabledError: AI is not configured (503)
        ConflictError: fewer than 3 text answers (409)
        AIServiceError: the OpenAI request failed (502)
    """
    llm = openai_client.get_llm()
    if llm is None:
        raise AIDisabledError()
    form_id = form.id

    text_value = Answer.value.op("#>>")(literal_column("'{}'::text[]"))
    rows = db.execute(
        select(Question.label, text_value)
        .join(Answer, Answer.question_id == Question.id)
        .join(Response, Answer.response_id == Response.id)
        .where(
            Response.form_id == form_id,
            Question.is_deleted.is_(False),
            Question.type.in_(TEXT_TYPES),
            func.jsonb_typeof(Answer.value) == "string",
            func.length(func.btrim(text_value)) > 0,
        )
        .order_by(Response.submitted_at.desc(), Answer.id.desc())
        .limit(SUMMARY_MAX_ANSWERS)
    ).all()
    response_count = _response_count(db, form)
    db.commit()  # end the transaction: no connection is held during the LLM call

    items = _budget_summary_items(rows)
    if len(items) < SUMMARY_MIN_ANSWERS:
        raise ConflictError(
            f"At least {SUMMARY_MIN_ANSWERS} text answers are needed to generate a summary"
        )

    try:
        result = llm.summarize(items)
    except Exception as exc:
        logger.warning("AI summary failed (%s)", type(exc).__name__)
        raise AIServiceError() from exc

    themes = [theme.model_dump() for theme in result.themes[: openai_client.MAX_THEMES]]
    values = {
        "summary": result.summary.strip(),
        "themes": themes,
        "response_count": response_count,
        "model": llm.model[:100],
        "generated_at": func.now(),
    }
    with SessionLocal() as write_db:
        write_db.execute(
            pg_insert(FormSummary)
            .values(form_id=form_id, **values)
            .on_conflict_do_update(index_elements=[FormSummary.form_id], set_=values)
        )
        write_db.commit()
        row = write_db.scalar(select(FormSummary).where(FormSummary.form_id == form_id))
        if row is None:  # pragma: no cover - just upserted (unless the form was deleted)
            raise NotFoundError("No AI summary has been generated yet")
        summary = _to_schema(row, response_count)
    logger.info("AI summary generated from %d answers", len(items))
    return summary
