"""CSV export: headers, BOM, deleted columns, checkbox join, injection escaping, sentiment."""

import csv
import io
from datetime import UTC, datetime, timedelta, timezone
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from app.models import Answer, Sentiment, SentimentStatus
from app.services import csv_export
from tests.conftest import ALL_TYPES_QUESTIONS, MakeForm, manage


def _export(client: TestClient, form: dict, token: str) -> tuple[Any, list[list[str]]]:
    res = client.get(f"/api/v1/forms/{form['id']}/responses/export.csv", headers=manage(token))
    assert res.status_code == 200
    raw = res.content
    assert raw.startswith(b"\xef\xbb\xbf")
    rows = list(csv.reader(io.StringIO(raw.decode("utf-8-sig"))))
    return res, rows


def test_export_headers_and_rows(client: TestClient, make_form: MakeForm, submit: Any) -> None:
    form, token = make_form(questions=ALL_TYPES_QUESTIONS, publish=True)
    ids = {q["type"]: q["id"] for q in form["questions"]}
    submit(
        form["slug"],
        {ids["short_text"]: "Ann", ids["checkboxes"]: ["Music", "Food"], ids["rating"]: 4},
    )
    submit(form["slug"], {ids["yes_no"]: "no", ids["multiple_choice"]: "Takeaway"})

    res, rows = _export(client, form, token)
    assert res.headers["content-type"].startswith("text/csv")
    assert (
        res.headers["content-disposition"] == f'attachment; filename="{form["slug"]}-responses.csv"'
    )
    assert res.headers["cache-control"] == "no-store"
    assert rows[0] == [
        "Submitted At",
        "Name",
        "Comments",
        "Visit",
        "Liked",
        "Overall",
        "Again?",
        "Overall sentiment",
    ]
    assert len(rows) == 3  # header + one row per response
    first, second = rows[1], rows[2]  # oldest first
    assert first[1] == "Ann"
    assert first[4] == "Food; Music"
    assert first[5] == "4"
    assert first[2] == "" and first[6] == ""
    assert second[3] == "Takeaway" and second[6] == "no"
    assert first[0].endswith("Z") and "T" in first[0]
    assert first[-1] == ""


def test_export_empty_form(client: TestClient, make_form: MakeForm) -> None:
    form, token = make_form()
    _, rows = _export(client, form, token)
    assert rows == [["Submitted At", "Overall sentiment"]]


def test_export_deleted_question_labelled(
    client: TestClient, make_form: MakeForm, submit: Any
) -> None:
    form, token = make_form(questions=ALL_TYPES_QUESTIONS[:3], publish=True)
    ids = [q["id"] for q in form["questions"]]
    submit(form["slug"], {ids[0]: "first", ids[1]: "kept"})
    client.delete(f"/api/v1/forms/{form['id']}/questions/{ids[0]}", headers=manage(token))
    client.post(
        f"/api/v1/forms/{form['id']}/questions",
        json={"type": "rating", "label": "Added later"},
        headers=manage(token),
    )
    _, rows = _export(client, form, token)
    assert rows[0] == [
        "Submitted At",
        "Comments",
        "Visit",
        "Added later",
        "Name (deleted)",
        "Overall sentiment",
    ]
    assert rows[1][1:5] == ["kept", "", "", "first"]


@pytest.mark.parametrize("payload", ["=1+1", "+SUM(A1)", "-2", "@cmd"])
def test_export_injection_escaped(
    client: TestClient, make_form: MakeForm, submit: Any, payload: str
) -> None:
    form, token = make_form(questions=[{"type": "long_text", "label": "=Label"}], publish=True)
    qid = form["questions"][0]["id"]
    assert submit(form["slug"], {qid: payload}).status_code == 201
    _, rows = _export(client, form, token)
    assert rows[0][1] == "'=Label"
    assert rows[1][1] == "'" + payload


@pytest.mark.parametrize("payload", ["\tx", "\rx", "=cmd|' /C calc'!A0"])
def test_export_injection_escaped_raw_values(
    client: TestClient, make_form: MakeForm, submit: Any, db: Any, payload: str
) -> None:
    """Tab/CR prefixes are stripped on submit, so store them directly to test the exporter."""
    form, token = make_form(
        questions=[{"type": "checkboxes", "label": "C", "options": ["a", "b"]}], publish=True
    )
    qid = form["questions"][0]["id"]
    assert submit(form["slug"], {qid: ["a"]}).status_code == 201
    answer = db.scalar(select(Answer))
    answer.value = [payload, "b"]
    db.commit()
    _, rows = _export(client, form, token)
    assert rows[1][1] == "'" + payload + "; b"


def test_escape_cell_unit() -> None:
    assert csv_export.escape_cell("=HYPERLINK()") == "'=HYPERLINK()"
    assert csv_export.escape_cell("\tx") == "'\tx"
    assert csv_export.escape_cell("\rx") == "'\rx"
    assert csv_export.escape_cell("safe = fine") == "safe = fine"
    assert csv_export.escape_cell("") == ""


def test_format_helpers() -> None:
    assert csv_export.format_value(None) == ""
    assert csv_export.format_value(["a", "b"]) == "a; b"
    assert csv_export.format_value(3) == "3"
    naive = datetime(2026, 1, 2, 3, 4, 5, 999)
    assert csv_export.format_timestamp(naive) == "2026-01-02T03:04:05Z"
    plus2 = datetime(2026, 1, 2, 5, 4, 5, tzinfo=timezone(timedelta(hours=2)))
    assert csv_export.format_timestamp(plus2) == "2026-01-02T03:04:05Z"
    assert csv_export.export_filename("abc") == "abc-responses.csv"


def test_export_quotes_commas_and_newlines(
    client: TestClient, make_form: MakeForm, submit: Any
) -> None:
    form, token = make_form(
        questions=[{"type": "long_text", "label": "Q, with comma"}], publish=True
    )
    qid = form["questions"][0]["id"]
    submit(form["slug"], {qid: 'He said "hi",\nthen left'})
    _, rows = _export(client, form, token)
    assert rows[0][1] == "Q, with comma"
    assert rows[1][1] == 'He said "hi",\nthen left'


def test_export_overall_sentiment_column(
    client: TestClient, make_form: MakeForm, submit: Any, db: Any
) -> None:
    form, token = make_form(questions=[{"type": "long_text", "label": "Q"}], publish=True)
    qid = form["questions"][0]["id"]
    submit(form["slug"], {qid: "great"})
    answer = db.scalar(select(Answer))
    answer.sentiment = Sentiment.POSITIVE
    answer.sentiment_score = 0.9
    answer.sentiment_status = SentimentStatus.DONE
    db.commit()
    _, rows = _export(client, form, token)
    assert rows[1][-1] == "positive"


def test_export_batches(
    client: TestClient, make_form: MakeForm, submit: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(csv_export, "BATCH_SIZE", 2)
    form, token = make_form(questions=[{"type": "rating", "label": "R"}], publish=True)
    qid = form["questions"][0]["id"]
    for value in (1, 2, 3, 4, 5):
        assert submit(form["slug"], {qid: value}).status_code == 201
    _, rows = _export(client, form, token)
    assert [r[1] for r in rows[1:]] == ["1", "2", "3", "4", "5"]

    monkeypatch.setattr(csv_export, "BATCH_SIZE", 5)  # exact multiple -> extra empty query
    _, rows = _export(client, form, token)
    assert len(rows) == 6


def test_export_excludes_other_forms(client: TestClient, make_form: MakeForm, submit: Any) -> None:
    a, token_a = make_form(questions=[{"type": "short_text", "label": "A"}], publish=True)
    b, _ = make_form(questions=[{"type": "short_text", "label": "B"}], publish=True)
    submit(a["slug"], {a["questions"][0]["id"]: "mine"})
    submit(b["slug"], {b["questions"][0]["id"]: "theirs"})
    _, rows = _export(client, a, token_a)
    assert len(rows) == 2 and rows[1][1] == "mine"
    assert datetime.now(UTC)  # sanity
