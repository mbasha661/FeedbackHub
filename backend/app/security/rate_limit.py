"""slowapi rate limiter keyed on the client IP (IPv6 addresses are grouped by /64).

Usage in a router (the endpoint must accept a `request: Request` parameter):

    @router.post("")
    @limiter.limit("20/hour")
    def create_form(request: Request, ...): ...

Note: `limiter.limit` scopes every counter by the *request path*, so a path that can be
spelled several ways (e.g. a UUID in upper case or without dashes) would get several counters.
Use `limiter.shared_limit(..., scope="<fixed name>", key_func=...)` with a canonical key
(`form_id_key`, `client_ip_and_form_key`, `client_ip_key`) for such routes.
"""

import ipaddress
from uuid import UUID

from fastapi import Request
from limits import parse
from slowapi import Limiter
from slowapi.util import get_remote_address

from app.exceptions import RateLimitError

IPV6_PREFIX = 64
ADMIN_RATE_LIMIT = "30/minute"


def normalize_ip(host: str) -> str:
    """
    Canonicalize an IP for keying: IPv6 is truncated to its /64 network, IPv4 is unchanged.

    One IPv6 subscriber usually controls a whole /64, so keying on the full address would let
    them rotate addresses to dodge limits. Non-IP values (e.g. "testclient") pass through.

    Args:
        host: Client host as reported by the ASGI server

    Returns:
        The normalized key
    """
    try:
        address = ipaddress.ip_address(host)
    except ValueError:
        return host
    if isinstance(address, ipaddress.IPv6Address):
        if address.ipv4_mapped is not None:
            return str(address.ipv4_mapped)
        network = ipaddress.IPv6Network(f"{address}/{IPV6_PREFIX}", strict=False)
        return str(network)
    return str(address)


def client_ip_key(request: Request) -> str:
    """Rate-limit key: the client IP address (IPv6 by /64)."""
    return normalize_ip(get_remote_address(request))


def client_ip_and_path_key(request: Request) -> str:
    """Rate-limit key: client IP plus request path (e.g. per IP per form slug)."""
    return f"{client_ip_key(request)}:{request.url.path}"


def _canonical_form_id(request: Request) -> str:
    """The `form_id` path parameter as a canonical UUID string (raw value if not a UUID)."""
    raw = str(request.path_params.get("form_id", ""))
    try:
        return str(UUID(raw))
    except ValueError:
        return raw


def form_id_key(request: Request) -> str:
    """Rate-limit key shared by every caller of the same form (canonical form id)."""
    return f"form:{_canonical_form_id(request)}"


def client_ip_and_form_key(request: Request) -> str:
    """Rate-limit key: client IP plus canonical form id (per IP per form)."""
    return f"{client_ip_key(request)}:form:{_canonical_form_id(request)}"


limiter = Limiter(key_func=client_ip_key, headers_enabled=False)


_admin_limit = parse(ADMIN_RATE_LIMIT)


def admin_rate_limit(request: Request) -> None:
    """
    Router dependency: 30 admin requests per minute per IP.

    Runs as a dependency (before the admin-key check) so failed key guesses are limited too.

    Raises:
        RateLimitError: the limit is exhausted (429)
    """
    if not limiter.enabled:  # pragma: no cover - limiter is always enabled in this app
        return
    if not limiter.limiter.hit(_admin_limit, "admin", client_ip_key(request)):
        raise RateLimitError(f"Rate limit exceeded: {ADMIN_RATE_LIMIT}")
