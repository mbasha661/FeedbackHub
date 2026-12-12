"""Model reprs, schema helpers and the demo seed script."""

from typing import Any

import pytest
from fastapi.testclient import TestClient

from app import seed as seed_module
from app.models import Answer, Form, FormSummary, Question, QuestionType, Response
from app.schemas.form import _blank_to_none, validate_options
from tests.conftest import manage


def test_reprs_do_not_include_secrets() -> None:
    form = Form(slug="abc", manage_token_hash="f" * 64, title="t", status="draft")
    assert "abc" in repr(form) and "f" * 64 not in repr(form)
    assert "type=" in repr(Question(form_id=None, type=QuestionType.RATING, label="x"))
    assert "Response" in repr(Response())
    assert "Answer" in repr(Answer(question_id=1))
    assert "FormSummary" in repr(FormSummary(response_count=2))


def test_schema_helpers() -> None:
    assert _blank_to_none(None) is None
    assert _blank_to_none("  ") is None
    assert _blank_to_none(" x ") == "x"
    with pytest.raises(ValueError, match="at most 200"):
        validate_options(QuestionType.CHECKBOXES, ["a", "b" * 201])
    assert validate_options(QuestionType.RATING, []) == []


def test_seed_creates_published_demo_form(
    client: TestClient, capsys: Any, caplog: Any, monkeypatch: Any
) -> None:
    monkeypatch.setattr(seed_module, "setup_logging", lambda level: None)  # keep caplog's handler
    caplog.set_level("INFO", logger="app.seed")
    seed_module.main()
    assert capsys.readouterr().out == ""  # nothing is printed
    [secret] = [r for r in caplog.records if "manage link" in r.getMessage()]
    assert secret.levelname == "WARNING"
    link = secret.getMessage().rsplit(" ", 1)[1]
    assert link.startswith("http://localhost:5173/manage/") and "#token=" in link
    path, token = link.split("#token=")
    form_id = path.rsplit("/", 1)[1]
    form = client.get(f"/api/v1/forms/{form_id}", headers=manage(token)).json()
    assert form["status"] == "published"
    assert {q["type"] for q in form["questions"]} == {t.value for t in QuestionType}
    assert client.get(f"/api/v1/public/forms/{form['slug']}").status_code == 200
