"""Insights: exact counts, percentages, averages, 30-day trend, sentiment aggregates."""

import datetime as dt
import uuid
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select, update

from app.models import Answer, Form, Response, Sentiment, SentimentStatus
from app.services import insights_service
from tests.conftest import MakeForm, manage

QUESTIONS = [
    {"type": "multiple_choice", "label": "Visit", "options": ["Dine-in", "Takeaway"]},
    {"type": "checkboxes", "label": "Liked", "options": ["Food", "Staff", "Music"]},
    {"type": "rating", "label": "Overall"},
    {"type": "yes_no", "label": "Again?"},
    {"type": "long_text", "label": "Comments"},
]


@pytest.fixture
def seeded(make_form: MakeForm, submit: Any) -> tuple[dict, str, dict[str, int]]:
    form, token = make_form(questions=QUESTIONS, publish=True)
    ids = {q["type"]: q["id"] for q in form["questions"]}
    rows = [
        {
            ids["multiple_choice"]: "Dine-in",
            ids["checkboxes"]: ["Food", "Staff"],
            ids["rating"]: 5,
            ids["yes_no"]: "yes",
            ids["long_text"]: "great food",
        },
        {
            ids["multiple_choice"]: "Dine-in",
            ids["checkboxes"]: ["Food"],
            ids["rating"]: 4,
            ids["yes_no"]: "no",
            ids["long_text"]: "bad wait",
        },
        {ids["multiple_choice"]: "Takeaway", ids["rating"]: 2, ids["yes_no"]: "yes"},
    ]
    for answers in rows:
        assert submit(form["slug"], answers).status_code == 201
    return form, token, ids


def _insights(client: TestClient, form: dict, token: str) -> dict:
    res = client.get(f"/api/v1/forms/{form['id']}/insights", headers=manage(token))
    assert res.status_code == 200, res.text
    return res.json()


def _by_qid(data: dict) -> dict[int, dict]:
    return {q["questionId"]: q for q in data["questions"]}


def test_exact_numbers(client: TestClient, seeded: Any) -> None:
    form, token, ids = seeded
    data = _insights(client, form, token)
    assert data["totalResponses"] == 3
    assert data["firstResponseAt"] is not None and data["lastResponseAt"] is not None
    assert len(data["daily"]) == 30
    assert data["daily"][-1] == {"date": dt.datetime.now(dt.UTC).date().isoformat(), "count": 3}
    assert sum(d["count"] for d in data["daily"]) == 3

    q = _by_qid(data)
    assert [x["questionId"] for x in data["questions"]] == [ids[t["type"]] for t in QUESTIONS]

    mc = q[ids["multiple_choice"]]
    assert mc["type"] == "multiple_choice" and mc["answered"] == 3
    assert mc["options"] == [
        {"option": "Dine-in", "count": 2, "percent": 66.7},
        {"option": "Takeaway", "count": 1, "percent": 33.3},
    ]

    cb = q[ids["checkboxes"]]
    assert cb["answered"] == 2
    assert cb["options"] == [
        {"option": "Food", "count": 2, "percent": 100.0},
        {"option": "Staff", "count": 1, "percent": 50.0},
        {"option": "Music", "count": 0, "percent": 0.0},
    ]

    rating = q[ids["rating"]]
    assert rating["answered"] == 3
    assert rating["average"] == 3.67
    assert rating["distribution"] == [
        {"rating": 1, "count": 0},
        {"rating": 2, "count": 1},
        {"rating": 3, "count": 0},
        {"rating": 4, "count": 1},
        {"rating": 5, "count": 1},
    ]

    yn = q[ids["yes_no"]]
    assert yn["options"] == [
        {"option": "yes", "count": 2, "percent": 66.7},
        {"option": "no", "count": 1, "percent": 33.3},
    ]

    text = q[ids["long_text"]]
    assert text["answered"] == 2
    assert [item["value"] for item in text["latest"]] == ["bad wait", "great food"]  # newest first
    assert text["sentimentCounts"] == {"positive": 0, "neutral": 0, "negative": 0}

    s = data["sentiment"]
    assert s["enabled"] is False
    assert s["analyzed"] == 0 and s["pending"] == 0 and s["failed"] == 0
    assert s["averageScore"] is None
    assert len(s["daily"]) == 30


def test_empty_form(client: TestClient, make_form: MakeForm) -> None:
    form, token = make_form(questions=QUESTIONS)
    data = _insights(client, form, token)
    assert data["totalResponses"] == 0
    assert data["firstResponseAt"] is None and data["lastResponseAt"] is None
    assert all(d["count"] == 0 for d in data["daily"])
    for item in data["questions"]:
        assert item["answered"] == 0
        if "options" in item:
            assert all(o["count"] == 0 and o["percent"] == 0.0 for o in item["options"])
        if item["type"] == "rating":
            assert item["average"] is None
    assert data["sentiment"]["counts"] == {"positive": 0, "neutral": 0, "negative": 0}


def test_form_without_questions(client: TestClient, make_form: MakeForm) -> None:
    form, token = make_form()
    data = _insights(client, form, token)
    assert data["questions"] == []
    assert data["sentiment"]["analyzed"] == 0
    assert len(data["sentiment"]["daily"]) == 30


def test_deleted_questions_excluded(client: TestClient, seeded: Any) -> None:
    form, token, ids = seeded
    client.delete(f"/api/v1/forms/{form['id']}/questions/{ids['rating']}", headers=manage(token))
    data = _insights(client, form, token)
    assert ids["rating"] not in _by_qid(data)
    assert len(data["questions"]) == 4
    assert data["totalResponses"] == 3


def test_removed_options_are_ignored(client: TestClient, seeded: Any) -> None:
    form, token, ids = seeded
    h = manage(token)
    client.put(
        f"/api/v1/forms/{form['id']}/questions/{ids['checkboxes']}",
        json={"options": ["Food", "Music"]},
        headers=h,
    )
    client.put(
        f"/api/v1/forms/{form['id']}/questions/{ids['multiple_choice']}",
        json={"options": ["Dine-in", "Delivery"]},
        headers=h,
    )
    q = _by_qid(_insights(client, form, token))
    cb = q[ids["checkboxes"]]
    assert cb["answered"] == 2
    assert [o["option"] for o in cb["options"]] == ["Food", "Music"]
    mc = q[ids["multiple_choice"]]
    assert mc["answered"] == 2  # the "Takeaway" answer no longer counts
    assert mc["options"] == [
        {"option": "Dine-in", "count": 2, "percent": 100.0},
        {"option": "Delivery", "count": 0, "percent": 0.0},
    ]


def test_other_forms_do_not_leak(
    client: TestClient, seeded: Any, make_form: MakeForm, submit: Any
) -> None:
    other, other_token, other_ids = seeded[0], seeded[1], seeded[2]
    fresh, fresh_token = make_form(questions=QUESTIONS, publish=True)
    data = _insights(client, fresh, fresh_token)
    assert data["totalResponses"] == 0
    assert _insights(client, other, other_token)["totalResponses"] == 3
    assert other_ids  # used


def test_30_day_trend_window(db: Any, seeded: Any) -> None:
    form, _, _ = seeded
    form_id = uuid.UUID(form["id"])
    today = dt.date(2026, 6, 30)
    ids = db.scalars(
        select(Response.id).where(Response.form_id == form_id).order_by(Response.id)
    ).all()
    stamps = [
        dt.datetime(2026, 6, 30, 23, 59, tzinfo=dt.UTC),  # last day
        dt.datetime(2026, 6, 1, 0, 0, tzinfo=dt.UTC),  # first day of window
        dt.datetime(2026, 5, 31, 23, 59, tzinfo=dt.UTC),  # just outside
    ]
    for rid, ts in zip(ids, stamps, strict=True):
        db.execute(update(Response).where(Response.id == rid).values(submitted_at=ts))
    db.commit()
    form_row = db.get(Form, form_id)
    result = insights_service.get_insights(db, form_row, today=today)
    assert result.total_responses == 3
    assert result.daily[0].date == dt.date(2026, 6, 1)
    assert result.daily[-1].date == today
    assert result.daily[0].count == 1
    assert result.daily[-1].count == 1
    assert sum(d.count for d in result.daily) == 2


def test_sentiment_aggregates(client: TestClient, seeded: Any, db: Any, fake_llm: Any) -> None:
    form, token, ids = seeded
    answers = db.scalars(
        select(Answer).where(Answer.question_id == ids["long_text"]).order_by(Answer.id)
    ).all()
    great, bad = answers
    great.sentiment, great.sentiment_score, great.sentiment_status = (
        Sentiment.POSITIVE,
        0.9,
        SentimentStatus.DONE,
    )
    bad.sentiment, bad.sentiment_score, bad.sentiment_status = (
        Sentiment.NEGATIVE,
        -0.6,
        SentimentStatus.DONE,
    )
    db.commit()
    # one pending + one failed answer on a short_text question
    q = client.post(
        f"/api/v1/forms/{form['id']}/questions",
        json={"type": "short_text", "label": "Extra"},
        headers=manage(token),
    ).json()
    response_ids = db.scalars(select(Response.id).order_by(Response.id)).all()
    response_id, other_response = response_ids[0], response_ids[-1]
    db.add(
        Answer(
            response_id=response_id,
            question_id=q["id"],
            value="hmm ok",
            sentiment_status=SentimentStatus.PENDING,
        )
    )
    db.add(
        Answer(
            response_id=other_response,
            question_id=q["id"],
            value="meh meh",
            sentiment_status=SentimentStatus.FAILED,
        )
    )
    db.commit()

    data = _insights(client, form, token)
    s = data["sentiment"]
    assert s["enabled"] is True
    assert s["analyzed"] == 2 and s["pending"] == 1 and s["failed"] == 1
    assert s["counts"] == {"positive": 1, "neutral": 0, "negative": 1}
    assert s["averageScore"] == 0.15
    today = s["daily"][-1]
    assert today["positive"] == 1 and today["negative"] == 1 and today["neutral"] == 0

    text = _by_qid(data)[ids["long_text"]]
    assert text["sentimentCounts"] == {"positive": 1, "neutral": 0, "negative": 1}
    by_value = {item["value"]: item for item in text["latest"]}
    assert by_value["great food"]["sentiment"] == "positive"
    assert by_value["great food"]["sentimentScore"] == 0.9


def test_latest_text_limited_to_50(
    client: TestClient, make_form: MakeForm, submit: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(insights_service, "LATEST_TEXT_LIMIT", 3)
    form, token = make_form(questions=[{"type": "short_text", "label": "T"}], publish=True)
    qid = form["questions"][0]["id"]
    for i in range(5):
        submit(form["slug"], {qid: f"answer {i}"})
    item = _by_qid(_insights(client, form, token))[qid]
    assert item["answered"] == 5
    assert [x["value"] for x in item["latest"]] == ["answer 4", "answer 3", "answer 2"]


def test_round_and_percent_helpers() -> None:
    assert insights_service._percent(1, 3) == 33.3
    assert insights_service._percent(2, 3) == 66.7
    assert insights_service._percent(1, 8) == 12.5
    assert insights_service._percent(5, 0) == 0.0
    assert insights_service._round(2.675, 2) == 2.68  # half-up, not banker's/float error
    assert insights_service._as_date(dt.date(2026, 1, 1)) == dt.date(2026, 1, 1)
