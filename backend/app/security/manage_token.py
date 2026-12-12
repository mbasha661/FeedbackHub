"""Per-form manage tokens: generated once, stored only as a SHA-256 hash."""

import hashlib
import secrets


def hash_token(token: str) -> str:
    """
    Hash a manage token for storage.

    Args:
        token: Plaintext manage token

    Returns:
        Hex-encoded SHA-256 digest (64 chars)
    """
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def generate_manage_token() -> tuple[str, str]:
    """
    Create a new manage token.

    Returns:
        (plaintext token to show once, its SHA-256 hash to store)
    """
    token = secrets.token_urlsafe(32)
    return token, hash_token(token)


def verify_token(token: str, token_hash: str) -> bool:
    """
    Check a plaintext token against a stored hash in constant time.

    Args:
        token: Plaintext token supplied by the client
        token_hash: Stored SHA-256 hex digest

    Returns:
        True if the token matches the hash
    """
    return secrets.compare_digest(hash_token(token), token_hash)
