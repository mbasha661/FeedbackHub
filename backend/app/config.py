"""Application settings loaded from environment variables (and an optional `.env` file)."""

import logging
from functools import lru_cache
from typing import Annotated, Literal

from pydantic import field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

logger = logging.getLogger(__name__)

DEFAULT_ADMIN_API_KEY = "change-me-long-random-value"
DEFAULT_IP_HASH_SALT = "change-me-random-salt"
MIN_SECRET_LENGTH = 32


class Settings(BaseSettings):
    """Runtime configuration. Development defaults exist; override them in production."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    environment: Literal["development", "test", "production"] = "development"
    database_url: str = "postgresql+psycopg://ffg:ffg@localhost:5432/feedback_forms"
    db_pool_size: int = 5
    db_max_overflow: int = 10
    admin_api_key: str = DEFAULT_ADMIN_API_KEY
    ip_hash_salt: str = DEFAULT_IP_HASH_SALT
    cors_origins: Annotated[list[str], NoDecode] = ["http://localhost:5173"]
    public_base_url: str = "http://localhost:5173"
    log_level: str = "INFO"

    # AI sentiment (optional). An empty key disables all AI features.
    openai_api_key: str = ""
    # gpt-4o-mini is deprecated (shutdown 2027-01-14); gpt-6-luna is its replacement.
    openai_model: str = "gpt-6-luna"
    # Sent as `reasoning_effort` only when non-empty ("none", "low", "medium", "high").
    openai_reasoning_effort: str = "none"
    sentiment_enabled: bool = True

    # AI cost caps
    public_submit_ip_rate_limit: str = "30/minute"
    ai_max_answers_per_response: int = 10
    ai_daily_answer_limit: int = 5000
    ai_form_daily_answer_limit: int = 1000

    @property
    def docs_enabled(self) -> bool:
        """True when /docs, /redoc and /openapi.json are served (development only)."""
        return self.environment == "development"

    @property
    def ai_enabled(self) -> bool:
        """True when AI sentiment/summary features are configured and switched on."""
        return self.sentiment_enabled and bool(self.openai_api_key.strip())

    @field_validator("database_url")
    @classmethod
    def _normalize_database_url(cls, value: str) -> str:
        """Force the psycopg (v3) driver for plain `postgresql://` / `postgres://` URLs."""
        for prefix in ("postgresql://", "postgres://"):
            if value.startswith(prefix):
                return "postgresql+psycopg://" + value[len(prefix) :]
        return value

    @field_validator("cors_origins", mode="before")
    @classmethod
    def _split_cors_origins(cls, value: object) -> object:
        """Accept a comma-separated string (as env vars provide) or a list."""
        if isinstance(value, str):
            return [origin.strip().rstrip("/") for origin in value.split(",") if origin.strip()]
        return value

    @field_validator("public_base_url")
    @classmethod
    def _strip_trailing_slash(cls, value: str) -> str:
        return value.rstrip("/")

    @field_validator("log_level")
    @classmethod
    def _upper_log_level(cls, value: str) -> str:
        return value.upper()


def _require_strong_secret(name: str, value: str) -> None:
    """Refuse to start in production with a default or short secret."""
    if value.startswith("change-me") or len(value) < MIN_SECRET_LENGTH:
        raise RuntimeError(
            f"{name} must be set to a random value of at least {MIN_SECRET_LENGTH} characters "
            "in production"
        )


@lru_cache
def get_settings() -> Settings:
    """
    Return the cached application settings.

    Returns:
        The process-wide Settings instance
    """
    settings = Settings()
    if settings.environment == "production":
        _require_strong_secret("ADMIN_API_KEY", settings.admin_api_key)
        _require_strong_secret("IP_HASH_SALT", settings.ip_hash_salt)
    if settings.admin_api_key.startswith("change-me"):
        logger.warning("ADMIN_API_KEY uses the default development value; set a strong secret.")
    if settings.ip_hash_salt.startswith("change-me"):
        logger.warning("IP_HASH_SALT uses the default development value; set a random salt.")
    return settings
