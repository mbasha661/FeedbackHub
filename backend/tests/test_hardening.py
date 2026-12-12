"""Post-review hardening: secrets, docs, body limit, headers, rate-limit keys, AI cost caps,
answer claiming, the periodic sweep and the summary input budget."""

from __future__ import annotations

import datetime as dt
import json
import logging
import uuid
from collections.abc import Iterator
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select, update
from starlette.requests import Request

from app.ai import openai_client as oc
from app.config import get_settings
from app.main import create_app
from app.models import Answer, SentimentStatus
from app.security import rate_limit
from app.security.middleware import MAX_BODY_BYTES, BodySizeLimitMiddleware
from app.services import sentiment_service as ss
from tests.conftest import FakeLLM, MakeForm, manage
from tests.test_sentiment import TEXT_FORM, FakeChat, _seed_answers, _statuses

STRONG = "x" * 40


# --------------------------------------------------------------------------- settings / H1


@pytest.mark.parametrize(
    ("admin_key", "salt", "ok"),
    [
        (STRONG, STRONG, True),
        ("change-me" + "x" * 40, STRONG, False),
        (STRONG, "change-me" + "x" * 40, False),
        ("short", STRONG, False),
        (STRONG, "y" * 31, False),
    ],
)
def test_production_requires_strong_secrets(
    monkeypatch: pytest.MonkeyPatch, admin_key: str, salt: str, ok: bool
) -> None:
    monkeypatch.setenv("ENVIRONMENT", "production")
    monkeypatch.setenv("ADMIN_API_KEY", admin_key)
    monkeypatch.setenv("IP_HASH_SALT", salt)
    get_settings.cache_clear()
    if ok:
        assert get_settings().environment == "production"
    else:
        with pytest.raises(RuntimeError, match="at least 32 characters"):
            get_settings()


def test_short_secrets_allowed_outside_production(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ENVIRONMENT", "test")
    monkeypatch.setenv("ADMIN_API_KEY", "short")
    get_settings.cache_clear()
    assert get_settings().admin_api_key == "short"


def test_new_setting_defaults(monkeypatch: pytest.MonkeyPatch) -> None:
    from app.config import Settings

    for name in ("OPENAI_MODEL", "OPENAI_REASONING_EFFORT", "ENVIRONMENT"):
        monkeypatch.delenv(name, raising=False)
    s = Settings(_env_file=None)  # type: ignore[call-arg]
    assert s.environment == "development"
    assert s.openai_model == "gpt-6-luna"
    assert s.openai_reasoning_effort == "none"
    assert (s.db_pool_size, s.db_max_overflow) == (5, 10)
    assert s.public_submit_ip_rate_limit == "30/minute"
    assert s.ai_max_answers_per_response == 10
    assert (s.ai_daily_answer_limit, s.ai_form_daily_answer_limit) == (5000, 1000)


@pytest.mark.parametrize(("environment", "served"), [("development", True), ("test", False)])
def test_docs_only_in_development(
    monkeypatch: pytest.MonkeyPatch, environment: str, served: bool
) -> None:
    monkeypatch.setenv("ENVIRONMENT", environment)
    get_settings.cache_clear()
    app = create_app()
    with TestClient(app) as test_client:
        for path in ("/docs", "/redoc", "/openapi.json"):
            assert (test_client.get(path).status_code == 200) is served
        assert test_client.get("/health").status_code == 200


def test_engine_hides_parameters() -> None:
    from app.database import engine

    assert engine.hide_parameters is True
    assert engine.pool.size() == 5  # type: ignore[attr-defined]


# --------------------------------------------------------------------------- body limit / M2


def test_body_over_limit_by_content_length(client: TestClient, make_form: MakeForm) -> None:
    form, _ = make_form(questions=TEXT_FORM, publish=True)
    body = b'{"answers": [], "website": "' + b"x" * MAX_BODY_BYTES + b'"}'
    res = client.post(
        f"/api/v1/public/forms/{form['slug']}/responses",
        content=body,
        headers={"Content-Type": "application/json"},
    )
    assert res.status_code == 413
    assert res.json() == {"detail": "Request body is too large (limit 256 KB)"}
    assert res.headers["x-content-type-options"] == "nosniff"


def test_body_over_limit_streamed(client: TestClient, make_form: MakeForm) -> None:
    form, _ = make_form(questions=TEXT_FORM, publish=True)

    def chunks() -> Iterator[bytes]:
        yield b'{"answers": [], "website": "'
        for _ in range(40):
            yield b"x" * 10_000
        yield b'"}'

    res = client.post(
        f"/api/v1/public/forms/{form['slug']}/responses",
        content=chunks(),
        headers={"Content-Type": "application/json"},
    )
    assert res.status_code == 413
    assert "too large" in res.json()["detail"]


def test_body_under_limit_passes(client: TestClient, make_form: MakeForm, submit: Any) -> None:
    form, _ = make_form(questions=TEXT_FORM, publish=True)
    assert submit(form["slug"], {form["questions"][2]["id"]: 4}).status_code == 201


async def _call(app: Any, scope: dict, messages: list[dict]) -> list[dict]:
    sent: list[dict] = []
    queue = list(messages)

    async def receive() -> dict:
        return queue.pop(0)

    async def send(message: dict) -> None:
        sent.append(message)

    await app(scope, receive, send)
    return sent


@pytest.mark.anyio
async def test_body_limit_middleware_units() -> None:
    async def echo(scope: Any, receive: Any, send: Any) -> None:
        if scope["type"] == "http":
            while True:
                message = await receive()
                if not message.get("more_body"):
                    break
            await send({"type": "http.response.start", "status": 200, "headers": []})
            await send({"type": "http.response.body", "body": b"ok"})

    mw = BodySizeLimitMiddleware(echo, max_bytes=10)
    # non-http scopes pass straight through
    assert await _call(mw, {"type": "lifespan"}, []) == []
    # a bogus content-length is ignored and the stream is counted instead
    http = {"type": "http", "headers": [(b"content-length", b"abc")]}
    ok = await _call(mw, http, [{"type": "http.request", "body": b"12345"}])
    assert ok[0]["status"] == 200
    big = await _call(
        mw,
        {"type": "http", "headers": []},
        [
            {"type": "http.request", "body": b"123456", "more_body": True},
            {"type": "http.request", "body": b"123456"},
        ],
    )
    assert big[0]["status"] == 413
    assert json.loads(big[1]["body"])["detail"].startswith("Request body is too large")


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"


# --------------------------------------------------------------------------- headers / L7


def test_security_headers(client: TestClient, make_form: MakeForm) -> None:
    form, token = make_form()
    owner = client.get(f"/api/v1/forms/{form['id']}", headers=manage(token))
    assert owner.headers["cache-control"] == "no-store"
    assert owner.headers["x-content-type-options"] == "nosniff"
    assert owner.headers["referrer-policy"] == "no-referrer"
    public = client.get("/api/v1/public/forms/nope")
    assert public.headers["cache-control"] == "no-store"
    admin = client.get("/api/v1/admin/stats")
    assert admin.headers["cache-control"] == "no-store"
    templates = client.get("/api/v1/templates")
    assert "no-store" not in templates.headers.get("cache-control", "")
    assert templates.headers["referrer-policy"] == "no-referrer"
    health = client.get("/health")
    assert health.headers["x-content-type-options"] == "nosniff"


# --------------------------------------------------------------------------- rate-limit keys


def _request(path: str, host: str = "9.9.9.9", path_params: dict | None = None) -> Request:
    scope = {
        "type": "http",
        "method": "POST",
        "path": path,
        "headers": [],
        "client": (host, 1234),
        "query_string": b"",
        "path_params": path_params or {},
    }
    return Request(scope)


@pytest.mark.parametrize(
    ("host", "expected"),
    [
        ("9.9.9.9", "9.9.9.9"),
        ("2001:db8:1:2:3:4:5:6", "2001:db8:1:2::/64"),
        ("::ffff:1.2.3.4", "1.2.3.4"),
        ("testclient", "testclient"),
    ],
)
def test_normalize_ip(host: str, expected: str) -> None:
    assert rate_limit.normalize_ip(host) == expected
    assert rate_limit.client_ip_key(_request("/x", host)) == expected


def test_form_id_key_is_canonical() -> None:
    form_id = uuid.uuid4()
    variants = [str(form_id), str(form_id).upper(), form_id.hex]
    keys = {rate_limit.form_id_key(_request("/x", path_params={"form_id": v})) for v in variants}
    assert keys == {f"form:{form_id}"}
    assert rate_limit.form_id_key(_request("/x", path_params={"form_id": "junk"})) == "form:junk"


def test_summary_limit_not_bypassed_by_uuid_spelling(
    client: TestClient, make_form: MakeForm, fake_llm: FakeLLM
) -> None:
    form, token = make_form()
    spellings = [form["id"], form["id"].upper(), uuid.UUID(form["id"]).hex]
    codes = [
        client.post(
            f"/api/v1/forms/{spellings[i % 3]}/ai-summary", headers=manage(token)
        ).status_code
        for i in range(6)
    ]
    assert codes[:5] == [409] * 5
    assert codes[5] == 429


def test_global_per_ip_submit_limit(
    client: TestClient, make_form: MakeForm, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("PUBLIC_SUBMIT_IP_RATE_LIMIT", "3/minute")
    get_settings.cache_clear()
    forms = [make_form(questions=TEXT_FORM, publish=True)[0] for _ in range(2)]
    body = {"answers": [{"questionId": forms[0]["questions"][2]["id"], "value": 3}]}
    codes = []
    for i in range(4):
        form = forms[i % 2]
        body = {"answers": [{"questionId": form["questions"][2]["id"], "value": 3}]}
        codes.append(
            client.post(f"/api/v1/public/forms/{form['slug']}/responses", json=body).status_code
        )
    assert codes == [201, 201, 201, 429]


# --------------------------------------------------------------------------- OpenAI request


def test_completion_params_and_reasoning_effort() -> None:
    chat = FakeChat(echo_ids=True)
    llm = oc.SentimentLLM(chat, "gpt-6-luna", " none ")  # type: ignore[arg-type]
    llm.classify([{"id": 1, "question": "q", "text": "t"}, {"id": 2, "question": "q", "text": "u"}])
    [request] = chat.requests
    assert request["max_completion_tokens"] == 60 * 2 + 200
    assert request["store"] is False
    assert request["reasoning_effort"] == "none"

    chat2 = FakeChat(json.dumps({"summary": "ok", "themes": []}))
    oc.SentimentLLM(chat2, "m").summarize([{"question": "q", "text": "a"}])  # type: ignore[arg-type]
    [summary_request] = chat2.requests
    assert summary_request["max_completion_tokens"] == 1500
    assert summary_request["store"] is False
    assert "reasoning_effort" not in summary_request  # empty effort is not sent


def test_truncated_output_is_an_error() -> None:
    class Truncated(FakeChat):
        def create(self, **kwargs: Any) -> Any:
            result = super().create(**kwargs)
            result.choices[0].finish_reason = "length"
            return result

    llm = oc.SentimentLLM(Truncated(json.dumps({"results": []})), "m")  # type: ignore[arg-type]
    with pytest.raises(oc.LLMResponseError, match="truncated"):
        llm.classify([{"id": 1, "question": "q", "text": "t"}])


def test_get_llm_passes_reasoning_effort(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("OPENAI_API_KEY", "sk-fake")
    monkeypatch.setenv("OPENAI_REASONING_EFFORT", "low")
    get_settings.cache_clear()
    monkeypatch.setattr(oc, "create_client", lambda key: FakeChat("{}"))
    llm = oc.get_llm()
    assert llm is not None and llm.reasoning_effort == "low"
    assert llm.model == get_settings().openai_model


# --------------------------------------------------------------------------- claiming


def test_claim_is_exclusive_and_stale_claims_are_retaken(db: Any) -> None:
    _, ids = _seed_answers(db, ["one answer", "two answer"])
    assert ss.claim_answers(db, ids) == ids
    assert ss.claim_answers(db, ids) == []  # already claimed
    assert ss.claim_answers(db, []) == []
    stale = dt.datetime.now(dt.UTC) - dt.timedelta(minutes=6)
    db.execute(update(Answer).where(Answer.id == ids[0]).values(sentiment_claimed_at=stale))
    db.commit()
    assert ss.claim_answers(db, ids) == [ids[0]]


def test_analyze_skips_answers_claimed_by_another_worker(db: Any, fake_llm: FakeLLM) -> None:
    _, ids = _seed_answers(db, ["one answer", "two answer"])
    ss.claim_answers(db, [ids[0]])
    ss.analyze_answers(ids)
    assert [len(c) for c in fake_llm.classify_calls] == [1]
    assert _statuses(db) == [SentimentStatus.PENDING, SentimentStatus.DONE]


def test_no_session_is_open_during_classify(
    db: Any, fake_llm: FakeLLM, monkeypatch: pytest.MonkeyPatch
) -> None:
    from app.database import engine

    _, ids = _seed_answers(db, ["one answer"])
    db.close()
    seen: list[int] = []
    original = fake_llm.classify

    def classify(items: list[dict]) -> list[oc.SentimentResult]:
        seen.append(engine.pool.checkedout())  # type: ignore[attr-defined]
        return original(items)

    monkeypatch.setattr(fake_llm, "classify", classify)
    ss.analyze_answers(ids)
    assert seen == [0]


def test_outer_error_marks_claimed_answers_failed(
    db: Any, fake_llm: FakeLLM, monkeypatch: pytest.MonkeyPatch, caplog: Any
) -> None:
    _, ids = _seed_answers(db, ["one answer", "two answer"])

    def boom(batch: Any, results: Any) -> Any:
        raise RuntimeError("write failed")

    monkeypatch.setattr(ss, "_write_batch", boom)
    ss.analyze_answers(ids)
    assert "Sentiment analysis aborted (RuntimeError)" in caplog.text
    assert _statuses(db) == [SentimentStatus.FAILED, SentimentStatus.FAILED]


def test_fail_remaining_survives_db_error(monkeypatch: pytest.MonkeyPatch, caplog: Any) -> None:
    def broken() -> Any:
        raise RuntimeError("no db")

    monkeypatch.setattr(ss, "SessionLocal", broken)
    ss._fail_remaining([1, 2])
    ss._fail_remaining([])
    assert "Could not mark 2 answers failed (RuntimeError)" in caplog.text


def test_retry_rules(db: Any, client: TestClient, fake_llm: FakeLLM) -> None:
    form, ids = _seed_answers(db, ["a fresh one", "a stale one", "a busy one", "an old one"])
    now = dt.datetime.now(dt.UTC)
    db.execute(
        update(Answer)
        .where(Answer.id == ids[1])
        .values(sentiment_claimed_at=now - dt.timedelta(minutes=6))
    )
    db.execute(update(Answer).where(Answer.id == ids[2]).values(sentiment_claimed_at=now))
    db.commit()
    # ids[0] and ids[3] are unclaimed but younger than a minute: not stuck yet
    assert ss.retry_form(db, form) == [ids[1]]
    db.expire_all()
    assert db.get(Answer, ids[1]).sentiment_claimed_at is None


def test_retry_requeues_old_unclaimed_pending(db: Any, fake_llm: FakeLLM) -> None:
    form, ids = _seed_answers(db, ["old one"], age=dt.timedelta(minutes=2))
    assert ss.retry_form(db, form) == ids


# --------------------------------------------------------------------------- cost caps


def test_max_answers_per_response(
    client: TestClient,
    make_form: MakeForm,
    submit: Any,
    fake_llm: FakeLLM,
    db: Any,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("AI_MAX_ANSWERS_PER_RESPONSE", "2")
    get_settings.cache_clear()
    questions = [{"type": "long_text", "label": f"Q{i}"} for i in range(4)]
    form, _ = make_form(questions=questions, publish=True)
    qids = [q["id"] for q in form["questions"]]
    assert submit(form["slug"], {qid: f"answer {qid}" for qid in qids}).status_code == 201
    assert [len(c) for c in fake_llm.classify_calls] == [2]
    statuses = _statuses(db)
    assert statuses.count(SentimentStatus.DONE) == 2
    assert statuses.count(SentimentStatus.SKIPPED) == 2


def test_global_daily_limit(
    db: Any, fake_llm: FakeLLM, monkeypatch: pytest.MonkeyPatch, caplog: Any
) -> None:
    monkeypatch.setenv("AI_DAILY_ANSWER_LIMIT", "3")
    get_settings.cache_clear()
    _, done = _seed_answers(db, ["done today"], status=SentimentStatus.DONE)
    db.execute(
        update(Answer)
        .where(Answer.id.in_(done))
        .values(sentiment_analyzed_at=dt.datetime.now(dt.UTC))
    )
    db.commit()
    _, ids = _seed_answers(db, [f"answer {i}" for i in range(4)])
    caplog.set_level(logging.WARNING)
    ss.analyze_answers(ids)
    assert [len(c) for c in fake_llm.classify_calls] == [2]
    assert _statuses(db)[1:] == [SentimentStatus.DONE] * 2 + [SentimentStatus.SKIPPED] * 2
    assert "Daily AI answer limit reached: 2 answers skipped" in caplog.text
    assert "answer 3" not in caplog.text


def test_per_form_daily_limit_counts_claimed(
    db: Any, fake_llm: FakeLLM, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("AI_FORM_DAILY_ANSWER_LIMIT", "2")
    get_settings.cache_clear()
    _, ids = _seed_answers(db, ["in flight", "answer a", "answer b"])
    ss.claim_answers(db, [ids[0]])  # claimed today by another worker: counts
    _, other = _seed_answers(db, ["other form 1", "other form 2"])
    ss.analyze_answers([*ids, *other])
    db.expire_all()
    status = {a.id: a.sentiment_status for a in db.scalars(select(Answer))}
    assert status[ids[0]] == SentimentStatus.PENDING
    assert status[ids[1]] == SentimentStatus.DONE
    assert status[ids[2]] == SentimentStatus.SKIPPED
    assert [status[i] for i in other] == [SentimentStatus.DONE] * 2


# --------------------------------------------------------------------------- periodic sweep


def test_periodic_sweep_runs_and_stops(
    db: Any, fake_llm: FakeLLM, monkeypatch: pytest.MonkeyPatch
) -> None:
    _seed_answers(db, ["stuck answer"], age=dt.timedelta(minutes=5))
    sweeper = ss.PeriodicSweeper(interval=0.01).start()
    try:
        for _ in range(500):
            if _statuses(db) == [SentimentStatus.DONE]:
                break
            sweeper._stop.wait(0.01)
    finally:
        sweeper.stop()
    assert _statuses(db) == [SentimentStatus.DONE]
    assert not sweeper._thread.is_alive()


def test_start_periodic_sweep(fake_llm: FakeLLM, monkeypatch: pytest.MonkeyPatch) -> None:
    sweeper = ss.start_periodic_sweep()
    assert sweeper is not None
    sweeper.stop()
    monkeypatch.setenv("OPENAI_API_KEY", "")
    get_settings.cache_clear()
    assert ss.start_periodic_sweep() is None


def test_lifespan_starts_and_stops_sweeper(
    fake_llm: FakeLLM, monkeypatch: pytest.MonkeyPatch
) -> None:
    from app.main import app

    events: list[str] = []

    class Recorder:
        def stop(self) -> None:
            events.append("stop")

    monkeypatch.setattr(ss, "start_periodic_sweep", lambda: events.append("start") or Recorder())
    with TestClient(app):
        assert events == ["start"]
    assert events == ["start", "stop"]


def test_startup_sweep_inline(db: Any, fake_llm: FakeLLM) -> None:
    _seed_answers(db, ["stuck answer"], age=dt.timedelta(minutes=5))
    assert ss.startup_sweep(background=False) == 1
    assert _statuses(db) == [SentimentStatus.DONE]


# --------------------------------------------------------------------------- summary budget


def test_summary_budget_cuts_items_and_total() -> None:
    rows = [("Q", "y" * 900)] + [("Q", f"answer {i}") for i in range(5)]
    items = ss._budget_summary_items(rows)
    assert len(items[0]["text"]) == ss.SUMMARY_ITEM_MAX_CHARS
    assert len(items) == 6
    many = [("Q", "z" * 600) for _ in range(200)]
    kept = ss._budget_summary_items(many)
    assert sum(len(i["text"]) + len(i["question"]) for i in kept) <= ss.SUMMARY_TOTAL_MAX_CHARS
    assert len(kept) == ss.SUMMARY_TOTAL_MAX_CHARS // 501


def test_summary_sends_budgeted_items(
    client: TestClient, make_form: MakeForm, submit: Any, fake_llm: FakeLLM
) -> None:
    form, token = make_form(questions=TEXT_FORM, publish=True)
    qid = form["questions"][0]["id"]
    for i in range(3):
        assert submit(form["slug"], {qid: f"{i} " + "w" * 1000}).status_code == 201
    res = client.post(f"/api/v1/forms/{form['id']}/ai-summary", headers=manage(token))
    assert res.status_code == 200
    [items] = fake_llm.summary_calls
    assert all(len(i["text"]) == ss.SUMMARY_ITEM_MAX_CHARS for i in items)
    assert items[0]["text"].startswith("2 ")  # newest first
