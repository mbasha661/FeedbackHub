"""Logging setup with a filter that redacts manage tokens and admin keys."""

import logging
import re
from typing import Any

REDACTED = "[REDACTED]"

_SECRET_HEADERS = ("x-manage-token", "x-admin-key")

# `token=...` in query strings / URLs (stops at &, whitespace, quotes or #).
_TOKEN_QUERY_RE = re.compile(r"(?i)([?&]token=)[^&\s\"'#]*")
# `X-Manage-Token: value`, `x-admin-key=value`, `'x-admin-key': 'value'`, etc.
_SECRET_HEADER_RE = re.compile(
    r"(?i)(['\"]?(?:x-manage-token|x-admin-key)['\"]?\s*[:=]\s*['\"]?)[^\s,'\"}&]+"
)


def redact(text: str) -> str:
    """Remove token query params and secret header values from a string."""
    text = _TOKEN_QUERY_RE.sub(rf"\1{REDACTED}", text)
    return _SECRET_HEADER_RE.sub(rf"\1{REDACTED}", text)


def _redact_value(value: Any) -> Any:
    if isinstance(value, str):
        return redact(value)
    if isinstance(value, bytes):
        return redact(value.decode("utf-8", errors="replace"))
    if isinstance(value, dict):
        return {
            k: (REDACTED if str(k).lower() in _SECRET_HEADERS else _redact_value(v))
            for k, v in value.items()
        }
    if isinstance(value, (list, tuple)):
        return type(value)(_redact_value(v) for v in value)
    return value


class SecretRedactionFilter(logging.Filter):
    """
    Redact secrets from log records.

    Handles both the message and its args (uvicorn.access logs the path, including the
    query string, as an arg), so `?token=...` and X-Manage-Token / X-Admin-Key values
    never reach a handler.
    """

    def filter(self, record: logging.LogRecord) -> bool:
        if isinstance(record.msg, str):
            record.msg = redact(record.msg)
        if record.args:
            if isinstance(record.args, dict):
                record.args = _redact_value(record.args)
            else:
                record.args = tuple(_redact_value(a) for a in record.args)
        return True


_LOGGERS_TO_FILTER = ("", "uvicorn", "uvicorn.access", "uvicorn.error", "fastapi")


def setup_logging(level: str = "INFO") -> None:
    """
    Configure root logging and attach the redaction filter.

    The filter is added to each relevant logger and to every handler on them, because
    logger-level filters do not apply to records propagated from child loggers.

    Args:
        level: Log level name (e.g. "INFO", "DEBUG")
    """
    root = logging.getLogger()
    if not root.handlers:
        stream_handler = logging.StreamHandler()
        stream_handler.setFormatter(
            logging.Formatter("%(asctime)s %(levelname)s [%(name)s] %(message)s")
        )
        root.addHandler(stream_handler)
    root.setLevel(level.upper())

    for name in _LOGGERS_TO_FILTER:
        logger = logging.getLogger(name)
        _add_filter_once(logger)
        for handler in logger.handlers:
            _add_filter_once(handler)


def _add_filter_once(target: logging.Filterer) -> None:
    if not any(isinstance(f, SecretRedactionFilter) for f in target.filters):
        target.addFilter(SecretRedactionFilter())
