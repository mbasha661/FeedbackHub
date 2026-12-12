"""Token hashing, IP hashing, log redaction filter and token-free logs."""

import hashlib
import hmac
import logging
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.dependencies import get_ip_hash
from app.logging_config import REDACTED, SecretRedactionFilter, redact, setup_logging
from app.security.manage_token import generate_manage_token, hash_token, verify_token
from app.security.rate_limit import client_ip_and_path_key, client_ip_key
from tests.conftest import MakeForm, manage


def test_hash_token_is_sha256() -> None:
    assert hash_token("abc") == hashlib.sha256(b"abc").hexdigest()


def test_generate_and_verify() -> None:
    token, token_hash = generate_manage_token()
    assert len(token) >= 40
    assert token_hash == hash_token(token)
    assert verify_token(token, token_hash)
    assert not verify_token(token + "x", token_hash)
    other, _ = generate_manage_token()
    assert other != token


def test_ip_hash_is_salted() -> None:
    class Req:
        client = type("C", (), {"host": "1.2.3.4"})()

    class NoClient:
        client = None

    class V6:
        client = type("C", (), {"host": "2001:db8:1:2:aaaa::1"})()

    class V6Same64:
        client = type("C", (), {"host": "2001:db8:1:2:bbbb::9"})()

    def mac(msg: bytes) -> str:
        return hmac.new(b"test-ip-salt", msg, hashlib.sha256).hexdigest()

    assert get_ip_hash(Req()) == mac(b"1.2.3.4")  # type: ignore[arg-type]
    assert get_ip_hash(NoClient()) == mac(b"unknown")  # type: ignore[arg-type]
    assert get_ip_hash(V6()) == mac(b"2001:db8:1:2::/64")  # type: ignore[arg-type]
    assert get_ip_hash(V6()) == get_ip_hash(V6Same64())  # type: ignore[arg-type]
    assert get_ip_hash(Req()) != hashlib.sha256(b"test-ip-salt1.2.3.4").hexdigest()  # type: ignore[arg-type]


def test_rate_limit_keys() -> None:
    from starlette.requests import Request

    scope = {
        "type": "http",
        "method": "POST",
        "path": "/api/v1/public/forms/abc/responses",
        "headers": [],
        "client": ("9.9.9.9", 1234),
        "query_string": b"",
    }
    request = Request(scope)
    assert client_ip_key(request) == "9.9.9.9"
    assert client_ip_and_path_key(request) == "9.9.9.9:/api/v1/public/forms/abc/responses"


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("GET /manage/1?token=abc123&x=1", f"GET /manage/1?token={REDACTED}&x=1"),
        ("/x?a=1&token=SECRET", f"/x?a=1&token={REDACTED}"),
        ("/x?TOKEN=SECRET#frag", f"/x?TOKEN={REDACTED}#frag"),
        ("X-Manage-Token: abc", f"X-Manage-Token: {REDACTED}"),
        ("x-admin-key=supersecret", f"x-admin-key={REDACTED}"),
        ("{'x-admin-key': 'k1'}", f"{{'x-admin-key': '{REDACTED}'}}"),
        ("nothing to hide", "nothing to hide"),
        ("mytoken=keep", "mytoken=keep"),
    ],
)
def test_redact(raw: str, expected: str) -> None:
    assert redact(raw) == expected


def _record(msg: Any, args: Any) -> logging.LogRecord:
    return logging.LogRecord("t", logging.INFO, __file__, 1, msg, args, None)


def test_filter_redacts_message_and_tuple_args() -> None:
    record = _record(
        '%s - "%s %s HTTP/1.1" %d',
        ("127.0.0.1", "GET", "/manage/x?token=SECRET", 200),
    )
    assert SecretRedactionFilter().filter(record) is True
    assert "SECRET" not in record.getMessage()
    assert REDACTED in record.getMessage()


def test_filter_redacts_dict_args_bytes_and_nested() -> None:
    record = _record("%(headers)s %(raw)s", None)
    record.args = {
        "headers": {"X-Manage-Token": "SECRET", "accept": "*/*", "nested": ["?token=SECRET2"]},
        "raw": b"/f?token=SECRET3",
        "n": 5,
    }
    SecretRedactionFilter().filter(record)
    assert record.args["headers"]["X-Manage-Token"] == REDACTED
    assert record.args["headers"]["accept"] == "*/*"
    assert record.args["headers"]["nested"] == [f"?token={REDACTED}"]
    assert record.args["raw"] == f"/f?token={REDACTED}"
    assert record.args["n"] == 5
    message = record.getMessage()
    assert "SECRET" not in message


def test_filter_handles_non_string_msg() -> None:
    record = _record(ValueError("x"), ())
    assert SecretRedactionFilter().filter(record) is True


def test_setup_logging_attaches_filter_once() -> None:
    setup_logging("info")
    setup_logging("INFO")
    for name in ("", "uvicorn.access", "uvicorn.error"):
        logger = logging.getLogger(name)
        count = sum(isinstance(f, SecretRedactionFilter) for f in logger.filters)
        assert count == 1
        for handler in logger.handlers:
            assert sum(isinstance(f, SecretRedactionFilter) for f in handler.filters) == 1


def test_setup_logging_adds_handler_when_none(monkeypatch: pytest.MonkeyPatch) -> None:
    root = logging.getLogger()
    monkeypatch.setattr(root, "handlers", [])
    setup_logging("WARNING")
    assert len(root.handlers) == 1
    assert any(isinstance(f, SecretRedactionFilter) for f in root.handlers[0].filters)
    root.setLevel(logging.INFO)


def test_tokens_never_logged(
    client: TestClient, make_form: MakeForm, caplog: Any, admin_headers: dict
) -> None:
    caplog.set_level(logging.DEBUG)
    form, token = make_form(questions=[{"type": "short_text", "label": "Q"}], publish=True)
    client.get(f"/api/v1/forms/{form['id']}", headers=manage(token))
    client.get(f"/api/v1/forms/{form['id']}?token={token}", headers=manage(token))
    client.get("/api/v1/admin/stats", headers=admin_headers)
    client.post(f"/api/v1/forms/{form['id']}/duplicate", headers=manage(token))
    logging.getLogger("uvicorn.access").info(
        '%s - "%s %s HTTP/1.1" %d', "127.0.0.1", "GET", f"/manage/{form['id']}?token={token}", 200
    )
    # httpx2 is the *test client's* own logger (it logs the URL it requests); everything the
    # server side logs (app.*, uvicorn.*, root) must be token-free.
    server_records = [r for r in caplog.records if not r.name.startswith("httpx")]
    assert any(r.name == "uvicorn.access" for r in server_records)
    text = "\n".join(r.getMessage() for r in server_records)
    assert REDACTED in text
    assert token not in text
    assert admin_headers["X-Admin-Key"] not in text
