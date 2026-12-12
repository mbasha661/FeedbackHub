"""Settings parsing and normalisation."""

import logging
from typing import Any

import pytest

from app.config import Settings, get_settings


def _settings(**kwargs: Any) -> Settings:
    return Settings(_env_file=None, **kwargs)  # type: ignore[call-arg]


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("postgresql://u:p@h:5432/db", "postgresql+psycopg://u:p@h:5432/db"),
        ("postgres://u:p@h/db", "postgresql+psycopg://u:p@h/db"),
        ("postgresql+psycopg://u:p@h/db", "postgresql+psycopg://u:p@h/db"),
        ("sqlite:///x.db", "sqlite:///x.db"),
    ],
)
def test_database_url_normalised(raw: str, expected: str) -> None:
    assert _settings(database_url=raw).database_url == expected


def test_cors_origins_from_comma_string(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("CORS_ORIGINS", " http://a.test/ , http://b.test ,, ")
    assert _settings().cors_origins == ["http://a.test", "http://b.test"]


def test_cors_origins_list_passthrough() -> None:
    assert _settings(cors_origins=["http://x"]).cors_origins == ["http://x"]


def test_public_base_url_and_log_level() -> None:
    s = _settings(public_base_url="https://feedback.example/", log_level="debug")
    assert s.public_base_url == "https://feedback.example"
    assert s.log_level == "DEBUG"


@pytest.mark.parametrize(
    ("key", "enabled", "expected"),
    [("", True, False), ("   ", True, False), ("sk-x", True, True), ("sk-x", False, False)],
)
def test_ai_enabled(key: str, enabled: bool, expected: bool) -> None:
    assert _settings(openai_api_key=key, sentiment_enabled=enabled).ai_enabled is expected


def test_default_secret_warnings(monkeypatch: pytest.MonkeyPatch, caplog: Any) -> None:
    monkeypatch.setenv("ADMIN_API_KEY", "change-me-long-random-value")
    monkeypatch.setenv("IP_HASH_SALT", "change-me-random-salt")
    get_settings.cache_clear()
    with caplog.at_level(logging.WARNING, logger="app.config"):
        get_settings()
    assert "ADMIN_API_KEY uses the default" in caplog.text
    assert "IP_HASH_SALT uses the default" in caplog.text


def test_settings_cached() -> None:
    assert get_settings() is get_settings()


def test_test_database_is_used() -> None:
    from app.database import engine

    assert engine.url.database.endswith("_test")
