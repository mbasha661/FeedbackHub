"""Admin endpoints: stats, list/search/filter/paginate, force-close, delete."""

import datetime as dt
import uuid
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select, update

from app.models import Form, Response
from app.services import admin_service
from tests.conftest import MakeForm, manage

ADMIN = "/api/v1/admin"
Q = [{"type": "rating", "label": "R"}]


def test_stats(
    client: TestClient, make_form: MakeForm, submit: Any, admin_headers: dict, db: Any
) -> None:
    empty = client.get(f"{ADMIN}/stats", headers=admin_headers).json()
    assert empty == {
        "totalForms": 0,
        "publishedForms": 0,
        "totalResponses": 0,
        "responsesLast7Days": 0,
    }

    pub, _ = make_form(questions=Q, publish=True)
    make_form(questions=Q)
    qid = pub["questions"][0]["id"]
    for value in (1, 2, 3):
        submit(pub["slug"], {qid: value})
    old = db.scalars(select(Response.id)).first()
    db.execute(
        update(Response)
        .where(Response.id == old)
        .values(submitted_at=dt.datetime.now(dt.UTC) - dt.timedelta(days=8))
    )
    db.commit()
    stats = client.get(f"{ADMIN}/stats", headers=admin_headers).json()
    assert stats == {
        "totalForms": 2,
        "publishedForms": 1,
        "totalResponses": 3,
        "responsesLast7Days": 2,
    }


def test_list_search_filter_paginate(
    client: TestClient, make_form: MakeForm, submit: Any, admin_headers: dict
) -> None:
    cafe, _ = make_form(title="Cafe Luna", questions=Q, publish=True)
    make_form(title="Bakery 100% fresh")
    make_form(title="Under_score")
    submit(cafe["slug"], {cafe["questions"][0]["id"]: 5})

    everything = client.get(f"{ADMIN}/forms", headers=admin_headers).json()
    assert everything["total"] == 3
    assert [r["title"] for r in everything["items"]] == [
        "Under_score",
        "Bakery 100% fresh",
        "Cafe Luna",
    ]
    row = everything["items"][2]
    assert set(row) == {
        "id",
        "slug",
        "title",
        "status",
        "adminLocked",
        "responseCount",
        "createdAt",
    }
    assert row["responseCount"] == 1

    def titles(**params: Any) -> list[str]:
        res = client.get(f"{ADMIN}/forms", params=params, headers=admin_headers)
        assert res.status_code == 200
        return [r["title"] for r in res.json()["items"]]

    assert titles(q="luna") == ["Cafe Luna"]
    assert titles(q=cafe["slug"]) == ["Cafe Luna"]
    assert titles(q="%") == ["Bakery 100% fresh"]  # wildcard matched literally
    assert titles(q="r_sc") == ["Under_score"]
    assert titles(q="C_fe") == []  # "_" is literal, not a single-char wildcard
    assert titles(q="   ") == ["Under_score", "Bakery 100% fresh", "Cafe Luna"]
    assert titles(status="published") == ["Cafe Luna"]
    assert titles(status="draft", q="bakery") == ["Bakery 100% fresh"]
    assert titles(status="closed") == []

    page = client.get(
        f"{ADMIN}/forms", params={"page": 2, "pageSize": 2}, headers=admin_headers
    ).json()
    assert page["total"] == 3 and page["page"] == 2 and page["pageSize"] == 2
    assert [r["title"] for r in page["items"]] == ["Cafe Luna"]


@pytest.mark.parametrize(
    "params", [{"status": "bogus"}, {"page": 0}, {"pageSize": 101}, {"q": "x" * 201}]
)
def test_list_bad_params(client: TestClient, admin_headers: dict, params: dict) -> None:
    assert client.get(f"{ADMIN}/forms", params=params, headers=admin_headers).status_code == 422


def test_escape_like() -> None:
    assert admin_service.escape_like("a%b_c\\d") == "a\\%b\\_c\\\\d"


def test_force_close(
    client: TestClient, make_form: MakeForm, submit: Any, admin_headers: dict
) -> None:
    pub, token = make_form(questions=Q, publish=True)
    draft, _ = make_form(questions=Q)
    res = client.post(f"{ADMIN}/forms/{pub['id']}/close", headers=admin_headers)
    assert res.status_code == 200
    assert res.json()["status"] == "closed"
    assert client.get(f"/api/v1/forms/{pub['id']}", headers=manage(token)).json()["closedAt"]
    assert submit(pub["slug"], {pub["questions"][0]["id"]: 3}).status_code == 409

    again = client.post(f"{ADMIN}/forms/{pub['id']}/close", headers=admin_headers)
    assert again.status_code == 409
    assert "closed" in again.json()["detail"]
    assert (
        client.post(f"{ADMIN}/forms/{draft['id']}/close", headers=admin_headers).status_code == 409
    )
    assert (
        client.post(f"{ADMIN}/forms/{uuid.uuid4()}/close", headers=admin_headers).status_code == 404
    )


def test_admin_delete(
    client: TestClient, make_form: MakeForm, submit: Any, admin_headers: dict, db: Any
) -> None:
    pub, token = make_form(questions=Q, publish=True)
    submit(pub["slug"], {pub["questions"][0]["id"]: 3})
    assert client.delete(f"{ADMIN}/forms/{pub['id']}", headers=admin_headers).status_code == 204
    assert db.scalar(select(func.count(Form.id))) == 0
    assert db.scalar(select(func.count(Response.id))) == 0
    assert client.delete(f"{ADMIN}/forms/{pub['id']}", headers=admin_headers).status_code == 404
    assert client.get(f"/api/v1/forms/{pub['id']}", headers=manage(token)).status_code == 404


def test_get_form_row_not_found(db: Any) -> None:
    from app.exceptions import NotFoundError

    with pytest.raises(NotFoundError):
        admin_service.get_form_row(db, uuid.uuid4())


def test_admin_lock_blocks_owner_publish_until_unlocked(
    client: TestClient, make_form: MakeForm, admin_headers: dict
) -> None:
    pub, token = make_form(questions=Q, publish=True)
    assert pub["adminLocked"] is False
    closed = client.post(f"{ADMIN}/forms/{pub['id']}/close", headers=admin_headers).json()
    assert closed["adminLocked"] is True
    owner_view = client.get(f"/api/v1/forms/{pub['id']}", headers=manage(token)).json()
    assert owner_view["adminLocked"] is True

    res = client.post(f"/api/v1/forms/{pub['id']}/publish", headers=manage(token))
    assert res.status_code == 409
    assert res.json() == {"detail": "This form was closed by an administrator"}

    unlocked = client.post(f"{ADMIN}/forms/{pub['id']}/unlock", headers=admin_headers)
    assert unlocked.status_code == 200
    assert unlocked.json()["adminLocked"] is False
    assert unlocked.json()["status"] == "closed"  # unlocking does not re-open
    res = client.post(f"/api/v1/forms/{pub['id']}/publish", headers=manage(token))
    assert res.status_code == 200 and res.json()["status"] == "published"

    missing = client.post(f"{ADMIN}/forms/{uuid.uuid4()}/unlock", headers=admin_headers)
    assert missing.status_code == 404
    assert client.post(f"{ADMIN}/forms/{pub['id']}/unlock").status_code == 401


def test_owner_close_does_not_lock(client: TestClient, make_form: MakeForm) -> None:
    pub, token = make_form(questions=Q, publish=True)
    closed = client.post(f"/api/v1/forms/{pub['id']}/close", headers=manage(token)).json()
    assert closed["adminLocked"] is False
    assert (
        client.post(f"/api/v1/forms/{pub['id']}/publish", headers=manage(token)).status_code == 200
    )


def test_admin_rate_limit_counts_bad_keys(client: TestClient, admin_headers: dict) -> None:
    for _ in range(20):
        assert client.get(f"{ADMIN}/stats", headers={"X-Admin-Key": "wrong"}).status_code == 401
    for _ in range(10):
        assert client.get(f"{ADMIN}/stats", headers=admin_headers).status_code == 200
    res = client.get(f"{ADMIN}/stats", headers=admin_headers)
    assert res.status_code == 429
    assert res.json() == {"detail": "Rate limit exceeded: 30/minute"}
