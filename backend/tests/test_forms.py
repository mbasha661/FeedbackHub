"""Form builder: CRUD, templates, publish/close state machine, duplicate, questions, ordering."""

import uuid
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select

from app.models import Answer, Form, Question, Response
from app.services import form_service
from app.services.templates import get_template, list_templates
from tests.conftest import ALL_TYPES_QUESTIONS, MakeForm, manage

API = "/api/v1/forms"


# --------------------------------------------------------------------------- create / read


def test_create_blank_form(client: TestClient) -> None:
    res = client.post(API, json={"title": "  My form  ", "description": "   "})
    assert res.status_code == 201
    form = res.json()["form"]
    assert form["title"] == "My form"
    assert form["description"] is None
    assert form["status"] == "draft"
    assert form["questions"] == []
    assert form["responseCount"] == 0
    assert len(form["slug"]) == 10
    assert form["publishedAt"] is None and form["closedAt"] is None


@pytest.mark.parametrize(
    "body",
    [
        {},
        {"title": ""},
        {"title": "   "},
        {"title": "x" * 201},
        {"title": "ok", "description": "d" * 2001},
        {"title": "ok", "template": "nope"},
    ],
)
def test_create_form_validation(client: TestClient, body: dict[str, Any]) -> None:
    assert client.post(API, json=body).status_code == 422


@pytest.mark.parametrize("template", [t.id for t in list_templates()])
def test_create_from_every_template(client: TestClient, template: str) -> None:
    res = client.post(API, json={"title": f"From {template}", "template": template})
    assert res.status_code == 201
    questions = res.json()["form"]["questions"]
    expected = get_template(template)
    assert expected is not None
    assert len(questions) == expected.question_count
    for position, (got, want) in enumerate(zip(questions, expected.questions, strict=True)):
        assert got["position"] == position
        assert got["type"] == want.type.value
        assert got["label"] == want.label
        assert got["required"] == want.required
        assert got["options"] == list(want.options)


def test_template_contents_match_prp() -> None:
    restaurant = get_template("restaurant")
    assert restaurant is not None
    assert [q.label for q in restaurant.questions] == [
        "Food",
        "Service",
        "Ambience",
        "Value for money",
        "Visit type",
        "Comments",
    ]
    assert get_template("unknown") is None


def test_list_templates_endpoint(client: TestClient) -> None:
    res = client.get("/api/v1/templates")
    assert res.status_code == 200
    data = res.json()
    assert [t["id"] for t in data] == ["blank", "customer_review", "restaurant", "service", "event"]
    assert data[0]["questionCount"] == 0
    assert {t["id"]: t["questionCount"] for t in data}["restaurant"] == 6


def test_unknown_template_in_service_is_422(db: Any) -> None:
    data = form_service.CreateFormRequest.model_construct(
        title="x", description=None, template="does-not-exist"
    )
    with pytest.raises(form_service.UnprocessableError):
        form_service.create_form(db, data)


def test_get_form(client: TestClient, make_form: MakeForm) -> None:
    form, token = make_form(questions=ALL_TYPES_QUESTIONS)
    assert [q["type"] for q in form["questions"]] == [q["type"] for q in ALL_TYPES_QUESTIONS]
    assert [q["position"] for q in form["questions"]] == list(range(6))
    res = client.get(f"{API}/{form['id']}", headers=manage(token))
    assert res.status_code == 200
    assert res.json()["id"] == form["id"]


# --------------------------------------------------------------------------- update / delete


def test_update_form_partial(client: TestClient, make_form: MakeForm) -> None:
    form, token = make_form(description="original")
    url = f"{API}/{form['id']}"
    res = client.put(url, json={"thankYouMessage": "Thanks!"}, headers=manage(token))
    assert res.status_code == 200
    body = res.json()
    assert body["thankYouMessage"] == "Thanks!"
    assert body["title"] == "Test form"
    assert body["description"] == "original"

    res = client.put(url, json={"title": "New", "description": ""}, headers=manage(token))
    assert res.json()["title"] == "New"
    assert res.json()["description"] is None


@pytest.mark.parametrize(
    "body",
    [{"title": None}, {"title": ""}, {"thankYouMessage": "x" * 501}, {"description": "x" * 2001}],
)
def test_update_form_validation(client: TestClient, make_form: MakeForm, body: dict) -> None:
    form, token = make_form()
    assert client.put(f"{API}/{form['id']}", json=body, headers=manage(token)).status_code == 422


def test_delete_form_cascades(
    client: TestClient, make_form: MakeForm, submit: Any, db: Any
) -> None:
    form, token = make_form(questions=ALL_TYPES_QUESTIONS, publish=True)
    qid = form["questions"][0]["id"]
    assert submit(form["slug"], {qid: "hello"}).status_code == 201
    res = client.delete(f"{API}/{form['id']}", headers=manage(token))
    assert res.status_code == 204
    assert client.get(f"{API}/{form['id']}", headers=manage(token)).status_code == 404
    assert db.scalar(select(func.count(Form.id))) == 0
    assert db.scalar(select(func.count(Question.id))) == 0
    assert db.scalar(select(func.count(Response.id))) == 0
    assert db.scalar(select(func.count(Answer.id))) == 0


# --------------------------------------------------------------------------- state machine


def test_publish_requires_questions(client: TestClient, make_form: MakeForm) -> None:
    form, token = make_form()
    res = client.post(f"{API}/{form['id']}/publish", headers=manage(token))
    assert res.status_code == 409
    assert "question" in res.json()["detail"].lower()


def test_publish_close_republish(client: TestClient, make_form: MakeForm) -> None:
    form, token = make_form(questions=[{"type": "short_text", "label": "Q"}])
    url = f"{API}/{form['id']}"
    h = manage(token)

    assert client.post(f"{url}/close", headers=h).status_code == 409  # draft -> close

    published = client.post(f"{url}/publish", headers=h)
    assert published.status_code == 200
    assert published.json()["status"] == "published"
    assert published.json()["publishedAt"] is not None

    assert client.post(f"{url}/publish", headers=h).status_code == 409  # already published

    closed = client.post(f"{url}/close", headers=h)
    assert closed.status_code == 200
    assert closed.json()["status"] == "closed"
    assert closed.json()["closedAt"] is not None

    assert client.post(f"{url}/close", headers=h).status_code == 409  # already closed

    reopened = client.post(f"{url}/publish", headers=h)
    assert reopened.status_code == 200
    assert reopened.json()["status"] == "published"
    assert reopened.json()["closedAt"] is None


def test_publish_with_only_deleted_questions_is_409(
    client: TestClient, make_form: MakeForm
) -> None:
    form, token = make_form(questions=[{"type": "short_text", "label": "Q"}])
    qid = form["questions"][0]["id"]
    assert (
        client.delete(f"{API}/{form['id']}/questions/{qid}", headers=manage(token)).status_code
        == 204
    )
    assert client.post(f"{API}/{form['id']}/publish", headers=manage(token)).status_code == 409


# --------------------------------------------------------------------------- duplicate


def test_duplicate_creates_new_draft_without_responses(
    client: TestClient, make_form: MakeForm, submit: Any
) -> None:
    form, token = make_form(questions=ALL_TYPES_QUESTIONS, publish=True, description="desc")
    client.put(f"{API}/{form['id']}", json={"thankYouMessage": "ty"}, headers=manage(token))
    # soft-delete one question (it has an answer) -> not copied
    first = form["questions"][0]["id"]
    assert submit(form["slug"], {first: "hello"}).status_code == 201
    assert (
        client.delete(f"{API}/{form['id']}/questions/{first}", headers=manage(token)).status_code
        == 204
    )

    res = client.post(f"{API}/{form['id']}/duplicate", headers=manage(token))
    assert res.status_code == 201
    body = res.json()
    copy = body["form"]
    assert copy["id"] != form["id"]
    assert copy["slug"] != form["slug"]
    assert body["manageToken"] != token
    assert copy["status"] == "draft"
    assert copy["title"] == "Test form (copy)"
    assert copy["description"] == "desc"
    assert copy["thankYouMessage"] == "ty"
    assert copy["responseCount"] == 0
    assert [q["label"] for q in copy["questions"]] == [q["label"] for q in form["questions"][1:]]
    assert [q["position"] for q in copy["questions"]] == list(range(5))

    new_token = body["manageToken"]
    assert client.get(f"{API}/{copy['id']}", headers=manage(new_token)).status_code == 200
    assert client.get(f"{API}/{copy['id']}", headers=manage(token)).status_code == 403
    responses = client.get(f"{API}/{copy['id']}/responses", headers=manage(new_token)).json()
    assert responses["total"] == 0


def test_duplicate_long_title_is_not_suffixed(client: TestClient, make_form: MakeForm) -> None:
    form, token = make_form(title="t" * 200)
    res = client.post(f"{API}/{form['id']}/duplicate", headers=manage(token))
    assert res.json()["form"]["title"] == "t" * 200


# --------------------------------------------------------------------------- questions


@pytest.mark.parametrize("question", ALL_TYPES_QUESTIONS, ids=lambda q: q["type"])
def test_add_each_question_type(client: TestClient, make_form: MakeForm, question: dict) -> None:
    form, token = make_form()
    body = {**question, "helpText": "  some help  ", "required": True}
    res = client.post(f"{API}/{form['id']}/questions", json=body, headers=manage(token))
    assert res.status_code == 201
    q = res.json()
    assert q["type"] == question["type"]
    assert q["label"] == question["label"]
    assert q["helpText"] == "some help"
    assert q["required"] is True
    assert q["options"] == question.get("options", [])
    assert q["position"] == 0


@pytest.mark.parametrize(
    "body",
    [
        {"type": "multiple_choice", "label": "Q", "options": ["only one"]},
        {"type": "checkboxes", "label": "Q", "options": []},
        {"type": "checkboxes", "label": "Q"},
        {"type": "multiple_choice", "label": "Q", "options": ["a", "a"]},
        {"type": "multiple_choice", "label": "Q", "options": ["a", "  "]},
        {"type": "multiple_choice", "label": "Q", "options": [str(i) for i in range(21)]},
        {"type": "multiple_choice", "label": "Q", "options": ["a", "b" * 201]},
        {"type": "short_text", "label": "Q", "options": ["a", "b"]},
        {"type": "rating", "label": "Q", "options": ["a", "b"]},
        {"type": "yes_no", "label": "Q", "options": ["yes", "no"]},
        {"type": "long_text", "label": ""},
        {"type": "long_text", "label": "x" * 501},
        {"type": "long_text", "label": "ok", "helpText": "x" * 501},
        {"type": "dropdown", "label": "Q"},
        {"label": "Q"},
    ],
)
def test_question_validation(client: TestClient, make_form: MakeForm, body: dict) -> None:
    form, token = make_form()
    res = client.post(f"{API}/{form['id']}/questions", json=body, headers=manage(token))
    assert res.status_code == 422, res.text


def test_choice_options_are_trimmed(client: TestClient, make_form: MakeForm) -> None:
    form, token = make_form()
    body = {"type": "checkboxes", "label": "Q", "options": [" a ", "b "]}
    res = client.post(f"{API}/{form['id']}/questions", json=body, headers=manage(token))
    assert res.json()["options"] == ["a", "b"]


def test_max_50_questions(client: TestClient, make_form: MakeForm, db: Any) -> None:
    form, token = make_form()
    form_row = db.get(Form, uuid.UUID(form["id"]))
    for i in range(50):
        form_row.questions.append(Question(type="short_text", label=f"Q{i}", position=i))
    db.commit()
    res = client.post(
        f"{API}/{form['id']}/questions",
        json={"type": "short_text", "label": "51st"},
        headers=manage(token),
    )
    assert res.status_code == 422
    assert "50" in res.json()["detail"]


def test_update_question_fields(client: TestClient, make_form: MakeForm) -> None:
    form, token = make_form(questions=ALL_TYPES_QUESTIONS)
    q = form["questions"][2]  # multiple_choice
    url = f"{API}/{form['id']}/questions/{q['id']}"
    res = client.put(
        url,
        json={
            "label": "Visit type",
            "required": True,
            "helpText": "pick",
            "options": ["A", "B", "C"],
        },
        headers=manage(token),
    )
    assert res.status_code == 200
    body = res.json()
    assert body["label"] == "Visit type"
    assert body["required"] is True
    assert body["helpText"] == "pick"
    assert body["options"] == ["A", "B", "C"]


def test_update_question_type_changes(client: TestClient, make_form: MakeForm) -> None:
    form, token = make_form(questions=ALL_TYPES_QUESTIONS)
    h = manage(token)
    mc = form["questions"][2]
    url = f"{API}/{form['id']}/questions/{mc['id']}"

    # choice -> checkboxes keeps existing options
    res = client.put(url, json={"type": "checkboxes"}, headers=h)
    assert res.status_code == 200
    assert res.json()["options"] == ["Dine-in", "Takeaway"]

    # choice -> rating clears options
    res = client.put(url, json={"type": "rating"}, headers=h)
    assert res.status_code == 200
    assert res.json()["options"] == []

    # rating -> multiple_choice without options: 422
    assert client.put(url, json={"type": "multiple_choice"}, headers=h).status_code == 422
    # ...with options: ok
    res = client.put(url, json={"type": "multiple_choice", "options": ["x", "y"]}, headers=h)
    assert res.status_code == 200
    assert res.json()["options"] == ["x", "y"]

    # options on a text question: 422
    text_q = form["questions"][0]
    text_url = f"{API}/{form['id']}/questions/{text_q['id']}"
    assert client.put(text_url, json={"options": ["a", "b"]}, headers=h).status_code == 422


@pytest.mark.parametrize("field", ["type", "label", "required", "options"])
def test_update_question_null_fields_rejected(
    client: TestClient, make_form: MakeForm, field: str
) -> None:
    form, token = make_form(questions=[{"type": "short_text", "label": "Q"}])
    url = f"{API}/{form['id']}/questions/{form['questions'][0]['id']}"
    assert client.put(url, json={field: None}, headers=manage(token)).status_code == 422


def test_update_question_type_with_answers_is_409(
    client: TestClient, make_form: MakeForm, submit: Any
) -> None:
    form, token = make_form(questions=[{"type": "short_text", "label": "Q"}], publish=True)
    qid = form["questions"][0]["id"]
    assert submit(form["slug"], {qid: "hello"}).status_code == 201
    url = f"{API}/{form['id']}/questions/{qid}"
    assert client.put(url, json={"type": "long_text"}, headers=manage(token)).status_code == 409
    # other edits are still fine
    assert client.put(url, json={"label": "Renamed"}, headers=manage(token)).status_code == 200


def test_question_of_other_form_is_404(client: TestClient, make_form: MakeForm) -> None:
    form_a, token_a = make_form(questions=[{"type": "short_text", "label": "A"}])
    form_b, _ = make_form(questions=[{"type": "short_text", "label": "B"}])
    other = form_b["questions"][0]["id"]
    h = manage(token_a)
    assert (
        client.put(
            f"{API}/{form_a['id']}/questions/{other}", json={"label": "x"}, headers=h
        ).status_code
        == 404
    )
    assert client.delete(f"{API}/{form_a['id']}/questions/{other}", headers=h).status_code == 404
    assert client.delete(f"{API}/{form_a['id']}/questions/999999", headers=h).status_code == 404


def test_hard_delete_question_without_answers(
    client: TestClient, make_form: MakeForm, db: Any
) -> None:
    form, token = make_form(questions=ALL_TYPES_QUESTIONS)
    target = form["questions"][1]["id"]
    res = client.delete(f"{API}/{form['id']}/questions/{target}", headers=manage(token))
    assert res.status_code == 204
    assert db.get(Question, target) is None
    after = client.get(f"{API}/{form['id']}", headers=manage(token)).json()
    assert [q["position"] for q in after["questions"]] == list(range(5))
    assert target not in [q["id"] for q in after["questions"]]


def test_soft_delete_question_with_answers(
    client: TestClient, make_form: MakeForm, submit: Any, db: Any
) -> None:
    form, token = make_form(questions=ALL_TYPES_QUESTIONS, publish=True)
    target = form["questions"][0]["id"]
    assert submit(form["slug"], {target: "hello"}).status_code == 201
    res = client.delete(f"{API}/{form['id']}/questions/{target}", headers=manage(token))
    assert res.status_code == 204
    row = db.get(Question, target)
    assert row is not None and row.is_deleted is True
    after = client.get(f"{API}/{form['id']}", headers=manage(token)).json()
    assert target not in [q["id"] for q in after["questions"]]
    assert [q["position"] for q in after["questions"]] == list(range(5))
    # positions stay unique across active + deleted
    positions = db.scalars(
        select(Question.position).where(Question.form_id == uuid.UUID(form["id"]))
    ).all()
    assert len(positions) == len(set(positions))
    # deleting again is 404, and it is hidden from the public form
    assert (
        client.delete(f"{API}/{form['id']}/questions/{target}", headers=manage(token)).status_code
        == 404
    )
    public = client.get(f"/api/v1/public/forms/{form['slug']}").json()
    assert target not in [q["id"] for q in public["questions"]]


def test_reorder_questions(client: TestClient, make_form: MakeForm) -> None:
    form, token = make_form(questions=ALL_TYPES_QUESTIONS)
    ids = [q["id"] for q in form["questions"]]
    new_order = list(reversed(ids))
    res = client.put(
        f"{API}/{form['id']}/questions/order",
        json={"questionIds": new_order},
        headers=manage(token),
    )
    assert res.status_code == 200
    assert [q["id"] for q in res.json()] == new_order
    assert [q["position"] for q in res.json()] == list(range(6))
    after = client.get(f"{API}/{form['id']}", headers=manage(token)).json()
    assert [q["id"] for q in after["questions"]] == new_order


@pytest.mark.parametrize("mutate", ["missing", "duplicate", "foreign", "extra"])
def test_reorder_rejects_bad_ids(client: TestClient, make_form: MakeForm, mutate: str) -> None:
    form, token = make_form(questions=ALL_TYPES_QUESTIONS[:3])
    other, _ = make_form(questions=[{"type": "short_text", "label": "X"}])
    ids = [q["id"] for q in form["questions"]]
    if mutate == "missing":
        ids = ids[:-1]
    elif mutate == "duplicate":
        ids = [ids[0], ids[0], ids[1], ids[2]]
    elif mutate == "foreign":
        ids = [ids[0], ids[1], other["questions"][0]["id"]]
    else:
        ids = [*ids, 999999]
    res = client.put(
        f"{API}/{form['id']}/questions/order", json={"questionIds": ids}, headers=manage(token)
    )
    assert res.status_code == 400


def test_reorder_after_soft_delete(client: TestClient, make_form: MakeForm, submit: Any) -> None:
    form, token = make_form(questions=ALL_TYPES_QUESTIONS[:3], publish=True)
    ids = [q["id"] for q in form["questions"]]
    assert submit(form["slug"], {ids[0]: "hello"}).status_code == 201
    client.delete(f"{API}/{form['id']}/questions/{ids[0]}", headers=manage(token))
    # deleted id must not be listed
    bad = client.put(
        f"{API}/{form['id']}/questions/order", json={"questionIds": ids}, headers=manage(token)
    )
    assert bad.status_code == 400
    ok = client.put(
        f"{API}/{form['id']}/questions/order",
        json={"questionIds": [ids[2], ids[1]]},
        headers=manage(token),
    )
    assert ok.status_code == 200
    assert [q["id"] for q in ok.json()] == [ids[2], ids[1]]


def test_new_slug_retries_on_collision(db: Any, monkeypatch: pytest.MonkeyPatch) -> None:
    db.add(Form(slug="AAAAAAAAAA", manage_token_hash="0" * 64, title="x"))
    db.commit()
    values = iter(["AAAAAAAAAAzz", "BBBBBBBBBBzz"])
    monkeypatch.setattr(form_service.secrets, "token_urlsafe", lambda n: next(values))
    assert form_service._new_slug(db) == "BBBBBBBBBB"


def test_new_slug_gives_up(db: Any, monkeypatch: pytest.MonkeyPatch) -> None:
    db.add(Form(slug="AAAAAAAAAA", manage_token_hash="0" * 64, title="x"))
    db.commit()
    monkeypatch.setattr(form_service.secrets, "token_urlsafe", lambda n: "AAAAAAAAAAzz")
    with pytest.raises(RuntimeError):
        form_service._new_slug(db)


def test_create_form_rate_limit(client: TestClient) -> None:
    for _ in range(20):
        assert client.post(API, json={"title": "x"}).status_code == 201
    res = client.post(API, json={"title": "x"})
    assert res.status_code == 429
    assert "Rate limit exceeded" in res.json()["detail"]
