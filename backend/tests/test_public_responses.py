"""Public form + submissions (validation matrix, honeypot, 409, 429) and response management."""

import uuid
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select

from app.models import Answer, Response, SentimentStatus
from app.services import response_service
from tests.conftest import ALL_TYPES_QUESTIONS, MakeForm, manage

PUBLIC = "/api/v1/public/forms"


@pytest.fixture
def published(make_form: MakeForm) -> tuple[dict[str, Any], str, dict[str, int]]:
    questions = [{**q, "required": q["type"] in ("rating", "yes_no")} for q in ALL_TYPES_QUESTIONS]
    form, token = make_form(questions=questions, publish=True)
    ids = {q["type"]: q["id"] for q in form["questions"]}
    return form, token, ids


# --------------------------------------------------------------------------- public GET


def test_public_form_shape(client: TestClient, published: Any) -> None:
    form, _, _ = published
    res = client.get(f"{PUBLIC}/{form['slug']}")
    assert res.status_code == 200
    body = res.json()
    assert body["slug"] == form["slug"]
    assert body["status"] == "published"
    assert len(body["questions"]) == 6
    assert set(body["questions"][0]) == {
        "id",
        "type",
        "label",
        "helpText",
        "required",
        "options",
        "position",
    }


def test_public_unknown_and_draft_are_404(client: TestClient, make_form: MakeForm) -> None:
    assert client.get(f"{PUBLIC}/nope").status_code == 404
    draft, _ = make_form(questions=[{"type": "short_text", "label": "Q"}])
    assert client.get(f"{PUBLIC}/{draft['slug']}").status_code == 404


def test_public_closed_form_is_returned_with_status(client: TestClient, published: Any) -> None:
    form, token, _ = published
    client.post(f"/api/v1/forms/{form['id']}/close", headers=manage(token))
    res = client.get(f"{PUBLIC}/{form['slug']}")
    assert res.status_code == 200
    assert res.json()["status"] == "closed"


# --------------------------------------------------------------------------- submit


def test_submit_valid_all_types(client: TestClient, published: Any, submit: Any, db: Any) -> None:
    form, _, ids = published
    res = submit(
        form["slug"],
        {
            ids["short_text"]: "  Ann  ",
            ids["long_text"]: "Lovely evening",
            ids["multiple_choice"]: "Takeaway",
            ids["checkboxes"]: ["Music", "Food"],
            ids["rating"]: 5,
            ids["yes_no"]: "yes",
        },
    )
    assert res.status_code == 201, res.text
    response_id = uuid.UUID(res.json()["id"])
    row = db.get(Response, response_id)
    assert row is not None
    assert row.ip_hash is not None and len(row.ip_hash) == 64
    assert row.ip_hash != "testclient"
    answers = {
        a.question_id: a
        for a in db.scalars(select(Answer).where(Answer.response_id == response_id))
    }
    assert answers[ids["short_text"]].value == "Ann"  # trimmed
    assert answers[ids["checkboxes"]].value == ["Food", "Music"]  # option order
    assert answers[ids["rating"]].value == 5
    # AI is off -> text answers are skipped, others have no status
    assert answers[ids["long_text"]].sentiment_status == SentimentStatus.SKIPPED
    assert answers[ids["rating"]].sentiment_status is None


def test_submit_minimal_drops_empty_optional(
    client: TestClient, published: Any, submit: Any, db: Any
) -> None:
    form, _, ids = published
    res = submit(
        form["slug"],
        {
            ids["rating"]: 3,
            ids["yes_no"]: "no",
            ids["short_text"]: "   ",
            ids["checkboxes"]: [],
            ids["long_text"]: None,
        },
    )
    assert res.status_code == 201
    assert db.scalar(select(func.count(Answer.id))) == 2


def test_unknown_question_ids_are_ignored(published: Any, submit: Any, db: Any) -> None:
    form, _, ids = published
    res = submit(form["slug"], {ids["rating"]: 3, ids["yes_no"]: "no", 999999: "x"})
    assert res.status_code == 201
    assert db.scalar(select(func.count(Answer.id))) == 2


def test_user_agent_is_truncated(client: TestClient, published: Any, db: Any) -> None:
    form, _, ids = published
    body = {
        "answers": [
            {"questionId": ids["rating"], "value": 4},
            {"questionId": ids["yes_no"], "value": "yes"},
        ]
    }
    res = client.post(
        f"{PUBLIC}/{form['slug']}/responses", json=body, headers={"User-Agent": "u" * 400}
    )
    assert res.status_code == 201
    row = db.get(Response, uuid.UUID(res.json()["id"]))
    assert row.user_agent == "u" * 300


INVALID_CASES = [
    ("short_text", "x" * 501),
    ("short_text", 5),
    ("short_text", ["a"]),
    ("long_text", "x" * 5001),
    ("multiple_choice", "Delivery"),
    ("multiple_choice", ["Takeaway"]),
    ("checkboxes", ["Food", "Food"]),
    ("checkboxes", ["Food", "Nope"]),
    ("checkboxes", "Food"),
    ("rating", 0),
    ("rating", 6),
    ("rating", "5"),
    ("rating", True),
    ("rating", 4.5),
    ("yes_no", "maybe"),
    ("yes_no", "YES"),
    ("yes_no", 1),
]


@pytest.mark.parametrize(("qtype", "value"), INVALID_CASES)
def test_submit_type_rules(published: Any, submit: Any, qtype: str, value: Any, db: Any) -> None:
    form, _, ids = published
    answers = {ids["rating"]: 3, ids["yes_no"]: "yes"}
    answers[ids[qtype]] = value
    res = submit(form["slug"], answers)
    assert res.status_code == 422, res.text
    detail = res.json()["detail"]
    assert isinstance(detail, list) and detail
    assert db.scalar(select(func.count(Response.id))) == 0


def test_422_loc_format_for_required(published: Any, submit: Any) -> None:
    form, _, ids = published
    res = submit(form["slug"], {ids["short_text"]: "hi"})
    assert res.status_code == 422
    detail = res.json()["detail"]
    locs = sorted(tuple(d["loc"]) for d in detail)
    assert locs == sorted([("answers", ids["rating"]), ("answers", ids["yes_no"])])
    assert all(d["msg"] == "This question is required" for d in detail)


def test_422_loc_format_for_type_error(published: Any, submit: Any) -> None:
    form, _, ids = published
    res = submit(form["slug"], {ids["rating"]: 9, ids["yes_no"]: "yes"})
    detail = res.json()["detail"]
    assert detail == [
        {
            "loc": ["answers", ids["rating"]],
            "msg": "Rating must be a whole number from 1 to 5",
            "type": "value_error",
        }
    ]


def test_answered_twice_is_422(client: TestClient, published: Any) -> None:
    form, _, ids = published
    body = {
        "answers": [
            {"questionId": ids["rating"], "value": 3},
            {"questionId": ids["rating"], "value": 4},
            {"questionId": ids["yes_no"], "value": "yes"},
        ]
    }
    res = client.post(f"{PUBLIC}/{form['slug']}/responses", json=body)
    assert res.status_code == 422
    assert res.json()["detail"][0]["msg"] == "Question answered more than once"


def test_required_soft_deleted_question_not_required(
    client: TestClient, published: Any, submit: Any
) -> None:
    form, token, ids = published
    assert submit(form["slug"], {ids["rating"]: 3, ids["yes_no"]: "yes"}).status_code == 201
    client.delete(f"/api/v1/forms/{form['id']}/questions/{ids['rating']}", headers=manage(token))
    # rating (required) is soft-deleted now: no longer required, and its answers are ignored
    res = submit(form["slug"], {ids["yes_no"]: "no", ids["rating"]: 99})
    assert res.status_code == 201


def test_schema_level_body_errors(client: TestClient, published: Any) -> None:
    form, _, ids = published
    url = f"{PUBLIC}/{form['slug']}/responses"
    assert client.post(url, json={"answers": "nope"}).status_code == 422
    too_many = {"answers": [{"questionId": i, "value": "x"} for i in range(101)]}
    assert client.post(url, json=too_many).status_code == 422
    huge = {"answers": [{"questionId": ids["long_text"], "value": "x" * 20_001}]}
    res = client.post(url, json=huge)
    assert res.status_code == 422
    assert res.json()["detail"][0]["loc"][0] == "body"


def test_honeypot_fakes_success_and_saves_nothing(published: Any, submit: Any, db: Any) -> None:
    form, _, ids = published
    res = submit(form["slug"], {ids["rating"]: 3, ids["yes_no"]: "yes"}, website="http://spam")
    assert res.status_code == 201
    assert uuid.UUID(res.json()["id"])
    assert db.scalar(select(func.count(Response.id))) == 0
    # whitespace-only honeypot counts as empty
    res = submit(form["slug"], {ids["rating"]: 3, ids["yes_no"]: "yes"}, website="   ")
    assert res.status_code == 201
    assert db.scalar(select(func.count(Response.id))) == 1


def test_honeypot_skips_validation(published: Any, submit: Any) -> None:
    form, _, _ = published
    assert submit(form["slug"], {}, website="bot").status_code == 201


def test_submit_to_draft_closed_unknown(
    client: TestClient, make_form: MakeForm, published: Any, submit: Any
) -> None:
    draft, _ = make_form(questions=[{"type": "short_text", "label": "Q"}])
    res = submit(draft["slug"], {})
    assert res.status_code == 409
    assert res.json() == {"detail": "This form is not accepting responses"}

    form, token, ids = published
    client.post(f"/api/v1/forms/{form['id']}/close", headers=manage(token))
    assert submit(form["slug"], {ids["rating"]: 3, ids["yes_no"]: "yes"}).status_code == 409

    assert submit("doesnotexist", {}).status_code == 404


def test_submit_rate_limit_per_form(make_form: MakeForm, published: Any, submit: Any) -> None:
    form, _, ids = published
    answers = {ids["rating"]: 3, ids["yes_no"]: "yes"}
    for _ in range(10):
        assert submit(form["slug"], answers).status_code == 201
    limited = submit(form["slug"], answers)
    assert limited.status_code == 429
    assert limited.json()["detail"].startswith("Rate limit exceeded")
    # the limit is per IP *per form*: another form still accepts
    other, _ = make_form(questions=[{"type": "short_text", "label": "Q"}], publish=True)
    assert submit(other["slug"], {}).status_code == 201


# --------------------------------------------------------------------------- manage side


def _fill(published: Any, submit: Any, n: int) -> list[str]:
    form, _, ids = published
    out = []
    for i in range(n):
        res = submit(
            form["slug"],
            {ids["rating"]: (i % 5) + 1, ids["yes_no"]: "yes", ids["short_text"]: f"r{i}"},
        )
        assert res.status_code == 201
        out.append(res.json()["id"])
    return out


def test_list_responses_pagination(client: TestClient, published: Any, submit: Any) -> None:
    form, token, _ = published
    created = _fill(published, submit, 5)
    url = f"/api/v1/forms/{form['id']}/responses"
    page1 = client.get(url, params={"page": 1, "pageSize": 2}, headers=manage(token)).json()
    assert page1["total"] == 5 and page1["page"] == 1 and page1["pageSize"] == 2
    page3 = client.get(url, params={"page": 3, "pageSize": 2}, headers=manage(token)).json()
    assert len(page3["items"]) == 1
    beyond = client.get(url, params={"page": 9, "pageSize": 2}, headers=manage(token)).json()
    assert beyond["items"] == [] and beyond["total"] == 5
    every = client.get(url, params={"pageSize": 100}, headers=manage(token)).json()["items"]
    assert [i["id"] for i in every] == list(reversed(created))  # newest first
    item = every[0]
    assert set(item) == {"id", "submittedAt", "overallSentiment", "answers"}
    assert item["overallSentiment"] is None
    assert set(item["answers"][0]) == {
        "questionId",
        "value",
        "sentiment",
        "sentimentScore",
        "sentimentStatus",
    }


@pytest.mark.parametrize("params", [{"page": 0}, {"pageSize": 0}, {"pageSize": 101}, {"page": "x"}])
def test_list_responses_bad_params(client: TestClient, published: Any, params: dict) -> None:
    form, token, _ = published
    res = client.get(f"/api/v1/forms/{form['id']}/responses", params=params, headers=manage(token))
    assert res.status_code == 422


def test_get_and_delete_response(
    client: TestClient, make_form: MakeForm, published: Any, submit: Any, db: Any
) -> None:
    form, token, _ = published
    [rid] = _fill(published, submit, 1)
    url = f"/api/v1/forms/{form['id']}/responses/{rid}"
    got = client.get(url, headers=manage(token))
    assert got.status_code == 200 and got.json()["id"] == rid

    other, other_token = make_form()
    assert (
        client.get(
            f"/api/v1/forms/{other['id']}/responses/{rid}", headers=manage(other_token)
        ).status_code
        == 404
    )
    assert (
        client.delete(
            f"/api/v1/forms/{other['id']}/responses/{rid}", headers=manage(other_token)
        ).status_code
        == 404
    )

    assert client.delete(url, headers=manage(token)).status_code == 204
    assert client.get(url, headers=manage(token)).status_code == 404
    assert db.scalar(select(func.count(Answer.id))) == 0
    assert (
        client.get(f"/api/v1/forms/{form['id']}", headers=manage(token)).json()["responseCount"]
        == 0
    )


def test_overall_sentiment_thresholds() -> None:
    f = response_service.overall_sentiment
    assert f([]) is None
    assert f([0.9, 0.1]) == "positive"
    assert f([0.25]) == "neutral"
    assert f([-0.25]) == "neutral"
    assert f([-0.26]) == "negative"
    assert f([0.0]) == "neutral"


def test_long_text_limit_uses_question_loc(published: Any, submit: Any) -> None:
    form, _, ids = published
    res = submit(
        form["slug"], {ids["rating"]: 3, ids["yes_no"]: "yes", ids["long_text"]: "x" * 5001}
    )
    assert res.status_code == 422
    assert res.json()["detail"] == [
        {
            "loc": ["answers", ids["long_text"]],
            "msg": "Answer must be at most 5000 characters",
            "type": "value_error",
        }
    ]


def test_short_text_limit_uses_question_loc(published: Any, submit: Any) -> None:
    form, _, ids = published
    res = submit(
        form["slug"], {ids["rating"]: 3, ids["yes_no"]: "yes", ids["short_text"]: "x" * 501}
    )
    assert res.status_code == 422
    [error] = res.json()["detail"]
    assert error["loc"] == ["answers", ids["short_text"]]
