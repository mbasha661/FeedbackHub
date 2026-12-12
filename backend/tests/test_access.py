"""Access control: manage tokens (401/403), admin key (401) and no token leakage."""

import json
import uuid
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from app.models import Form
from app.security.manage_token import hash_token
from tests.conftest import ALL_TYPES_QUESTIONS, MakeForm, manage

FORM_SCOPED = [
    ("get", ""),
    ("put", ""),
    ("delete", ""),
    ("post", "/publish"),
    ("post", "/close"),
    ("post", "/duplicate"),
    ("post", "/questions"),
    ("put", "/questions/order"),
    ("put", "/questions/1"),
    ("delete", "/questions/1"),
    ("get", "/responses"),
    ("get", "/responses/export.csv"),
    ("get", f"/responses/{uuid.uuid4()}"),
    ("delete", f"/responses/{uuid.uuid4()}"),
    ("get", "/insights"),
    ("post", "/sentiment/retry"),
    ("get", "/ai-summary"),
    ("post", "/ai-summary"),
]


def _call(client: TestClient, method: str, url: str, headers: dict[str, str]) -> Any:
    kwargs: dict[str, Any] = {"headers": headers}
    if method in ("put", "post"):
        kwargs["json"] = {}
    return client.request(method.upper(), url, **kwargs)


@pytest.mark.parametrize(("method", "suffix"), FORM_SCOPED)
def test_manage_endpoints_require_token(
    client: TestClient, make_form: MakeForm, method: str, suffix: str
) -> None:
    form, _token = make_form()
    url = f"/api/v1/forms/{form['id']}{suffix}"
    missing = _call(client, method, url, {})
    assert missing.status_code == 401, missing.text
    assert missing.json() == {"detail": "Manage token required"}
    wrong = _call(client, method, url, manage("not-the-token"))
    assert wrong.status_code == 403, wrong.text
    assert wrong.json() == {"detail": "Invalid manage token"}


def test_token_of_another_form_is_forbidden(client: TestClient, make_form: MakeForm) -> None:
    form_a, _ = make_form(title="A")
    _form_b, token_b = make_form(title="B")
    res = client.get(f"/api/v1/forms/{form_a['id']}", headers=manage(token_b))
    assert res.status_code == 403


def test_unknown_form_is_404_even_without_token(client: TestClient) -> None:
    res = client.get(f"/api/v1/forms/{uuid.uuid4()}")
    assert res.status_code == 404


def test_invalid_form_id_is_422(client: TestClient) -> None:
    assert client.get("/api/v1/forms/not-a-uuid").status_code == 422


ADMIN_ROUTES = [
    ("get", "/api/v1/admin/stats"),
    ("get", "/api/v1/admin/forms"),
    ("post", f"/api/v1/admin/forms/{uuid.uuid4()}/close"),
    ("delete", f"/api/v1/admin/forms/{uuid.uuid4()}"),
]


@pytest.mark.parametrize(("method", "url"), ADMIN_ROUTES)
def test_admin_requires_key(client: TestClient, method: str, url: str) -> None:
    missing = client.request(method.upper(), url)
    assert missing.status_code == 401
    assert missing.json() == {"detail": "Admin key required"}
    wrong = client.request(method.upper(), url, headers={"X-Admin-Key": "wrong"})
    assert wrong.status_code == 401
    assert wrong.json() == {"detail": "Invalid admin key"}
    unicode_key = client.request(method.upper(), url, headers={"X-Admin-Key": "wröng".encode()})
    assert unicode_key.status_code in (400, 401)  # never 500 / never accepted


def test_manage_token_is_not_accepted_as_admin_key(client: TestClient, make_form: MakeForm) -> None:
    _, token = make_form()
    assert client.get("/api/v1/admin/stats", headers={"X-Admin-Key": token}).status_code == 401


def test_create_returns_token_once_and_db_stores_only_hash(client: TestClient, db: Any) -> None:
    res = client.post("/api/v1/forms", json={"title": "Secret check"})
    assert res.status_code == 201
    body = res.json()
    token = body["manageToken"]
    assert len(token) >= 40
    assert body["manageUrl"] == f"http://localhost:5173/manage/{body['form']['id']}#token={token}"
    assert body["publicUrl"] == f"http://localhost:5173/f/{body['form']['slug']}"
    assert token not in body["publicUrl"]

    row = db.scalar(select(Form).where(Form.id == uuid.UUID(body["form"]["id"])))
    assert row.manage_token_hash == hash_token(token)
    assert row.manage_token_hash != token
    assert len(row.manage_token_hash) == 64

    # GET never returns the token again
    again = client.get(f"/api/v1/forms/{body['form']['id']}", headers=manage(token))
    assert token not in again.text
    assert "manageToken" not in again.json()


def test_no_hash_or_token_in_any_response(
    client: TestClient, make_form: MakeForm, submit: Any, admin_headers: dict[str, str], db: Any
) -> None:
    form, token = make_form(questions=ALL_TYPES_QUESTIONS, publish=True)
    token_hash = db.scalar(select(Form.manage_token_hash).where(Form.id == uuid.UUID(form["id"])))
    q = {item["label"]: item["id"] for item in form["questions"]}
    assert submit(form["slug"], {q["Name"]: "Ann", q["Overall"]: 4}).status_code == 201

    fid = form["id"]
    bodies = [
        client.get(f"/api/v1/public/forms/{form['slug']}").text,
        client.get(f"/api/v1/forms/{fid}", headers=manage(token)).text,
        client.get(f"/api/v1/forms/{fid}/responses", headers=manage(token)).text,
        client.get(f"/api/v1/forms/{fid}/responses/export.csv", headers=manage(token)).text,
        client.get(f"/api/v1/forms/{fid}/insights", headers=manage(token)).text,
        client.get("/api/v1/admin/forms", headers=admin_headers).text,
        client.get("/api/v1/admin/stats", headers=admin_headers).text,
        client.get("/api/v1/templates").text,
    ]
    for text in bodies:
        assert token not in text
        assert token_hash not in text
        assert "manage_token" not in text.lower().replace("-", "_")
        assert "managetoken" not in text.lower()

    public = client.get(f"/api/v1/public/forms/{form['slug']}").json()
    assert set(public) == {"slug", "title", "description", "status", "thankYouMessage", "questions"}
    assert "id" not in public
    assert json.dumps(public).count(fid) == 0
