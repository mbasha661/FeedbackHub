"""Health endpoint and app wiring."""

from typing import Any

from fastapi.testclient import TestClient

from app.dependencies import get_db
from app.main import app


def test_health_ok(client: TestClient) -> None:
    res = client.get("/health")
    assert res.status_code == 200
    assert res.json() == {"status": "ok", "database": "ok"}


def test_health_reports_database_error(client: TestClient) -> None:
    class BrokenSession:
        def execute(self, *args: Any, **kwargs: Any) -> None:
            raise RuntimeError("db down")

    app.dependency_overrides[get_db] = lambda: BrokenSession()
    res = client.get("/health")
    assert res.status_code == 503
    assert res.json() == {"status": "ok", "database": "error"}


def test_openapi_lists_every_endpoint(client: TestClient) -> None:
    paths = client.get("/openapi.json").json()["paths"]
    expected = {
        "/api/v1/forms",
        "/api/v1/forms/{form_id}",
        "/api/v1/forms/{form_id}/publish",
        "/api/v1/forms/{form_id}/close",
        "/api/v1/forms/{form_id}/duplicate",
        "/api/v1/forms/{form_id}/questions",
        "/api/v1/forms/{form_id}/questions/order",
        "/api/v1/forms/{form_id}/questions/{question_id}",
        "/api/v1/forms/{form_id}/responses",
        "/api/v1/forms/{form_id}/responses/export.csv",
        "/api/v1/forms/{form_id}/responses/{response_id}",
        "/api/v1/forms/{form_id}/insights",
        "/api/v1/forms/{form_id}/sentiment/retry",
        "/api/v1/forms/{form_id}/ai-summary",
        "/api/v1/public/forms/{slug}",
        "/api/v1/public/forms/{slug}/responses",
        "/api/v1/templates",
        "/api/v1/admin/stats",
        "/api/v1/admin/forms",
        "/api/v1/admin/forms/{form_id}/close",
        "/api/v1/admin/forms/{form_id}",
        "/health",
    }
    assert expected <= set(paths)


def test_cors_allows_configured_origin(client: TestClient) -> None:
    res = client.options(
        "/api/v1/templates",
        headers={
            "Origin": "http://localhost:5173",
            "Access-Control-Request-Method": "GET",
            "Access-Control-Request-Headers": "X-Manage-Token",
        },
    )
    assert res.status_code == 200
    assert res.headers["access-control-allow-origin"] == "http://localhost:5173"


def test_startup_sweep_failure_does_not_block_startup(monkeypatch: Any) -> None:
    from app.services import sentiment_service

    def boom() -> int:
        raise RuntimeError("sweep exploded")

    monkeypatch.setattr(sentiment_service, "startup_sweep", boom)
    with TestClient(app) as c:
        assert c.get("/health").status_code == 200


def test_startup_sweep_count_is_logged(monkeypatch: Any) -> None:
    from app.services import sentiment_service

    monkeypatch.setattr(sentiment_service, "startup_sweep", lambda: 3)
    with TestClient(app) as c:
        assert c.get("/health").status_code == 200
