"""Shared pytest fixtures.

Safety rules enforced here:
- The app always talks to the TEST database (TEST_DATABASE_URL, default `feedback_forms_test`).
  The URL must name a database ending in `_test`, otherwise the run aborts.
- OPENAI_API_KEY is cleared for every test; AI tests inject a fake LLM (`fake_llm`).
- Any attempt to build a real `openai.OpenAI` client or to send an HTTP request to
  api.openai.com fails the test immediately.
"""

from __future__ import annotations

import os
import subprocess
import sys
from collections.abc import Callable, Iterator
from pathlib import Path
from typing import Any

import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1]
DEFAULT_TEST_DB = "postgresql+psycopg://ffg:ffg@localhost:5432/feedback_forms_test"
TEST_DATABASE_URL = os.environ.get("TEST_DATABASE_URL") or DEFAULT_TEST_DB

if not TEST_DATABASE_URL.rsplit("/", 1)[-1].split("?", 1)[0].endswith("_test"):
    raise RuntimeError(f"Refusing to run tests against a non-test database: {TEST_DATABASE_URL}")

ADMIN_KEY = "test-admin-key-0123456789"
FAKE_OPENAI_KEY = "sk-test-fake-key-never-sent"

# Must happen before anything imports `app` (the engine is built at import time).
os.environ["DATABASE_URL"] = TEST_DATABASE_URL
os.environ["ADMIN_API_KEY"] = ADMIN_KEY
os.environ["IP_HASH_SALT"] = "test-ip-salt"
os.environ["PUBLIC_BASE_URL"] = "http://localhost:5173"
os.environ["CORS_ORIGINS"] = "http://localhost:5173"
os.environ["OPENAI_API_KEY"] = ""
os.environ["SENTIMENT_ENABLED"] = "true"
os.environ["LOG_LEVEL"] = "INFO"

import httpx  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import text  # noqa: E402

from app.ai import openai_client  # noqa: E402
from app.config import get_settings  # noqa: E402

get_settings.cache_clear()

from app.database import SessionLocal, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.security.rate_limit import limiter  # noqa: E402

TABLES = ("form_summaries", "answers", "responses", "questions", "forms")


def run_alembic(*args: str) -> subprocess.CompletedProcess[str]:
    """Run alembic in a subprocess against the test DB (keeps its logging config out of ours)."""
    env = {**os.environ, "DATABASE_URL": TEST_DATABASE_URL, "OPENAI_API_KEY": ""}
    result = subprocess.run(  # noqa: S603 - fixed argv
        [sys.executable, "-m", "alembic", *args],
        cwd=BACKEND_DIR,
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )
    if result.returncode != 0:
        raise RuntimeError(f"alembic {' '.join(args)} failed:\n{result.stdout}\n{result.stderr}")
    return result


def reset_schema() -> None:
    """Drop everything in the test DB's public schema."""
    with engine.begin() as conn:
        conn.execute(text("DROP SCHEMA public CASCADE"))
        conn.execute(text("CREATE SCHEMA public"))


# --------------------------------------------------------------------------- session setup


@pytest.fixture(scope="session", autouse=True)
def _database() -> Iterator[None]:
    """Build the schema from scratch with `alembic upgrade head` (tests the migrations)."""
    assert engine.url.database and engine.url.database.endswith("_test")
    engine.dispose()
    reset_schema()
    run_alembic("upgrade", "head")
    yield
    engine.dispose()


# --------------------------------------------------------------------------- per-test isolation


@pytest.fixture(autouse=True)
def _isolate(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    """Clean tables, limiter state, settings and AI caches around every test."""
    monkeypatch.setenv("OPENAI_API_KEY", "")
    monkeypatch.setenv("SENTIMENT_ENABLED", "true")
    get_settings.cache_clear()
    openai_client._cached_llm.cache_clear()
    limiter.reset()
    with engine.begin() as conn:
        # DELETE is much faster than TRUNCATE for the handful of rows a test leaves behind.
        for table in TABLES:
            conn.execute(text(f"DELETE FROM {table}"))  # noqa: S608 - fixed table names
    yield
    get_settings.cache_clear()
    openai_client._cached_llm.cache_clear()
    app.dependency_overrides.clear()


@pytest.fixture(autouse=True)
def _block_openai_network(monkeypatch: pytest.MonkeyPatch) -> None:
    """Fail loudly on any real OpenAI client construction or request to api.openai.com."""

    def _refuse_client(*args: Any, **kwargs: Any) -> Any:
        pytest.fail("A real OpenAI client was constructed in a test")

    monkeypatch.setattr(openai_client, "create_client", _refuse_client)
    try:
        import openai  # noqa: PLC0415

        monkeypatch.setattr(openai.OpenAI, "__init__", _refuse_client)
    except ImportError:  # pragma: no cover
        pass

    real_send = httpx.Client.send
    real_async_send = httpx.AsyncClient.send

    def _guard(request: httpx.Request) -> None:
        if "openai.com" in (request.url.host or ""):
            pytest.fail(f"Test tried to reach {request.url.host}")

    def send(self: httpx.Client, request: httpx.Request, *args: Any, **kwargs: Any) -> Any:
        _guard(request)
        return real_send(self, request, *args, **kwargs)

    async def async_send(
        self: httpx.AsyncClient, request: httpx.Request, *args: Any, **kwargs: Any
    ) -> Any:
        _guard(request)
        return await real_async_send(self, request, *args, **kwargs)

    monkeypatch.setattr(httpx.Client, "send", send)
    monkeypatch.setattr(httpx.AsyncClient, "send", async_send)

    try:  # the TestClient in this starlette version is built on `httpx2`
        import httpx2  # noqa: PLC0415
    except ImportError:  # pragma: no cover
        return
    real_send2 = httpx2.Client.send

    def send2(self: Any, request: Any, *args: Any, **kwargs: Any) -> Any:
        _guard(request)
        return real_send2(self, request, *args, **kwargs)

    monkeypatch.setattr(httpx2.Client, "send", send2)


# --------------------------------------------------------------------------- core fixtures


@pytest.fixture
def client() -> Iterator[TestClient]:
    """A TestClient that runs the app lifespan."""
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture
def db() -> Iterator[Any]:
    """A plain session on the test DB (for direct assertions and seeding)."""
    session = SessionLocal()
    try:
        yield session
    finally:
        session.close()


@pytest.fixture
def admin_headers() -> dict[str, str]:
    """Valid admin headers."""
    return {"X-Admin-Key": ADMIN_KEY}


def manage(token: str) -> dict[str, str]:
    """Manage-token header for a form."""
    return {"X-Manage-Token": token}


ALL_TYPES_QUESTIONS: list[dict[str, Any]] = [
    {"type": "short_text", "label": "Name"},
    {"type": "long_text", "label": "Comments"},
    {"type": "multiple_choice", "label": "Visit", "options": ["Dine-in", "Takeaway"]},
    {"type": "checkboxes", "label": "Liked", "options": ["Food", "Staff", "Music"]},
    {"type": "rating", "label": "Overall"},
    {"type": "yes_no", "label": "Again?"},
]

MakeForm = Callable[..., tuple[dict[str, Any], str]]


@pytest.fixture
def make_form(client: TestClient) -> MakeForm:
    """
    Factory: create a form through the API and return `(form_json, token)`.

    Args (keyword): title, template, questions (list of QuestionCreate dicts), publish (bool)
    """

    def _make(
        *,
        title: str = "Test form",
        template: str = "blank",
        questions: list[dict[str, Any]] | None = None,
        publish: bool = False,
        description: str | None = None,
    ) -> tuple[dict[str, Any], str]:
        body: dict[str, Any] = {"title": title, "template": template}
        if description is not None:
            body["description"] = description
        created = client.post("/api/v1/forms", json=body)
        assert created.status_code == 201, created.text
        payload = created.json()
        token = payload["manageToken"]
        form_id = payload["form"]["id"]
        for question in questions or []:
            res = client.post(
                f"/api/v1/forms/{form_id}/questions", json=question, headers=manage(token)
            )
            assert res.status_code == 201, res.text
        if publish:
            res = client.post(f"/api/v1/forms/{form_id}/publish", headers=manage(token))
            assert res.status_code == 200, res.text
        form = client.get(f"/api/v1/forms/{form_id}", headers=manage(token)).json()
        return form, token

    return _make


@pytest.fixture
def submit(client: TestClient) -> Callable[..., httpx.Response]:
    """Submit answers `{question_id: value}` to a public form slug."""

    def _submit(slug: str, answers: dict[int, Any], **extra: Any) -> httpx.Response:
        body = {"answers": [{"questionId": k, "value": v} for k, v in answers.items()], **extra}
        return client.post(f"/api/v1/public/forms/{slug}/responses", json=body)

    return _submit


# --------------------------------------------------------------------------- fake LLM


class FakeLLM:
    """Deterministic stand-in for `SentimentLLM`. Records every call."""

    model = "fake-model"

    def __init__(self) -> None:
        self.mode = "ok"
        self.classify_calls: list[list[dict[str, Any]]] = []
        self.summary_calls: list[list[dict[str, Any]]] = []
        self.summary_result: openai_client.SummaryResult | None = None

    def classify(self, items: list[dict[str, Any]]) -> list[openai_client.SentimentResult]:
        self.classify_calls.append(list(items))
        if self.mode == "raise":
            raise RuntimeError("simulated OpenAI failure")
        results = []
        for index, item in enumerate(items):
            if self.mode == "mismatch" and index == 0:
                results.append(
                    openai_client.SentimentResult(id=987654321, sentiment="positive", score=0.5)
                )
                continue
            negative = "bad" in item["text"].lower()
            results.append(
                openai_client.SentimentResult(
                    id=item["id"],
                    sentiment="negative" if negative else "positive",
                    score=-0.8 if negative else 0.9,
                )
            )
        return results

    def summarize(self, items: list[dict[str, Any]]) -> openai_client.SummaryResult:
        self.summary_calls.append(list(items))
        if self.mode == "raise":
            raise RuntimeError("simulated OpenAI failure")
        return self.summary_result or openai_client.SummaryResult(
            summary="Customers like the food.",
            themes=[
                openai_client.SummaryTheme(theme="Food quality", sentiment="positive", mentions=2),
                openai_client.SummaryTheme(theme="Wait time", sentiment="negative", mentions=1),
            ],
        )


@pytest.fixture
def fake_llm(monkeypatch: pytest.MonkeyPatch) -> FakeLLM:
    """Enable AI (fake key) and route every LLM call to a FakeLLM."""
    fake = FakeLLM()
    monkeypatch.setenv("OPENAI_API_KEY", FAKE_OPENAI_KEY)
    get_settings.cache_clear()
    monkeypatch.setattr(openai_client, "get_llm", lambda: fake)
    return fake
