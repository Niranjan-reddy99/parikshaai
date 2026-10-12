"""Unit tests for backend/auth.py — rate limiting, UID resolution, admin auth."""
import asyncio
import types
import uuid

import pytest
from fastapi import HTTPException

import auth


def _fresh_uid() -> str:
    return f"uid-{uuid.uuid4().hex[:8]}"


# ── _check_uid_rate_limit ────────────────────────────────────────────────────

def test_rate_limit_allows_requests_under_the_cap(monkeypatch):
    monkeypatch.setattr(auth, "_UID_MAX_REQUESTS", 3)
    uid = _fresh_uid()
    for _ in range(3):
        auth._check_uid_rate_limit(uid)  # should not raise


def test_rate_limit_blocks_once_cap_exceeded(monkeypatch):
    monkeypatch.setattr(auth, "_UID_MAX_REQUESTS", 3)
    uid = _fresh_uid()
    for _ in range(3):
        auth._check_uid_rate_limit(uid)
    with pytest.raises(HTTPException) as exc_info:
        auth._check_uid_rate_limit(uid)
    assert exc_info.value.status_code == 429


def test_rate_limit_is_scoped_per_uid(monkeypatch):
    monkeypatch.setattr(auth, "_UID_MAX_REQUESTS", 1)
    uid_a, uid_b = _fresh_uid(), _fresh_uid()
    auth._check_uid_rate_limit(uid_a)  # uses up uid_a's single allowance
    auth._check_uid_rate_limit(uid_b)  # uid_b has its own window, should not raise


# ── _resolve_uid_pair ────────────────────────────────────────────────────────

def test_resolve_uid_pair_firebase_user_returns_uid_twice():
    user = {"uid": "firebase-123", "auth_provider": "firebase"}
    assert auth._resolve_uid_pair(user) == ("firebase-123", "firebase-123")


def test_resolve_uid_pair_supabase_user_resolves_via_direct_mapping(monkeypatch):
    fake = MagicMockChain(data={"firebase_uid": "legacy-fb-uid"})
    monkeypatch.setattr(auth, "supabase", fake)
    user = {"uid": "supabase-uid-1", "auth_provider": "supabase", "email": "a@b.com"}
    assert auth._resolve_uid_pair(user) == ("supabase-uid-1", "legacy-fb-uid")


def test_resolve_uid_pair_supabase_user_falls_back_to_email_lookup(monkeypatch):
    # First .execute() (lookup by supabase_uid) finds nothing, second (by email) does.
    fake = MagicMockChain(side_effect=[
        types.SimpleNamespace(data=None),
        types.SimpleNamespace(data={"firebase_uid": "found-by-email"}),
    ])
    monkeypatch.setattr(auth, "supabase", fake)
    user = {"uid": "supabase-uid-2", "auth_provider": "supabase", "email": "x@y.com"}
    assert auth._resolve_uid_pair(user) == ("supabase-uid-2", "found-by-email")


def test_resolve_uid_pair_supabase_user_no_mapping_returns_none(monkeypatch):
    fake = MagicMockChain(side_effect=[
        types.SimpleNamespace(data=None),
        types.SimpleNamespace(data=None),
    ])
    monkeypatch.setattr(auth, "supabase", fake)
    user = {"uid": "supabase-uid-3", "auth_provider": "supabase", "email": "z@z.com"}
    assert auth._resolve_uid_pair(user) == ("supabase-uid-3", None)


def test_resolve_uid_pair_swallows_db_errors(monkeypatch):
    fake = MagicMockChain(side_effect=RuntimeError("db down"))
    monkeypatch.setattr(auth, "supabase", fake)
    user = {"uid": "supabase-uid-4", "auth_provider": "supabase", "email": ""}
    assert auth._resolve_uid_pair(user) == ("supabase-uid-4", None)


class MagicMockChain:
    """Builds a `.table(...).select(...).eq(...).maybe_single().execute()` chain
    whose final `.execute()` call returns a fixed value or a scripted sequence."""

    def __init__(self, data=None, side_effect=None):
        from unittest.mock import MagicMock
        self._mock = MagicMock()
        execute = self._mock.table.return_value.select.return_value.eq.return_value.maybe_single.return_value.execute
        if side_effect is not None:
            execute.side_effect = side_effect
        else:
            execute.return_value = types.SimpleNamespace(data=data)

    def table(self, *a, **kw):
        return self._mock.table(*a, **kw)


# ── verify_admin ─────────────────────────────────────────────────────────────

def _fake_request(host: str):
    return types.SimpleNamespace(client=types.SimpleNamespace(host=host))


def test_verify_admin_accepts_correct_key_from_localhost():
    result = asyncio.run(auth.verify_admin(
        request=_fake_request("127.0.0.1"),
        x_admin_key=auth.ADMIN_API_KEY,
        authorization=None,
    ))
    assert result == {"auth_mode": "api_key"}


def test_verify_admin_rejects_correct_key_from_non_localhost():
    with pytest.raises(HTTPException) as exc_info:
        asyncio.run(auth.verify_admin(
            request=_fake_request("203.0.113.5"),
            x_admin_key=auth.ADMIN_API_KEY,
            authorization=None,
        ))
    assert exc_info.value.status_code == 403


def test_verify_admin_accepts_bearer_token_for_allowlisted_email(monkeypatch):
    monkeypatch.setattr(auth, "ADMIN_EMAILS", {"admin@example.com"})
    monkeypatch.setattr(auth, "_verify_supabase_token_cached", lambda token: {"email": "admin@example.com"})
    result = asyncio.run(auth.verify_admin(
        request=_fake_request("203.0.113.5"),
        x_admin_key=None,
        authorization="Bearer sometoken",
    ))
    assert result == {"email": "admin@example.com"}


def test_verify_admin_rejects_bearer_token_for_non_admin_email(monkeypatch):
    monkeypatch.setattr(auth, "ADMIN_EMAILS", {"admin@example.com"})
    monkeypatch.setattr(auth, "_verify_supabase_token_cached", lambda token: {"email": "nobody@example.com"})
    with pytest.raises(HTTPException) as exc_info:
        asyncio.run(auth.verify_admin(
            request=_fake_request("203.0.113.5"),
            x_admin_key=None,
            authorization="Bearer sometoken",
        ))
    assert exc_info.value.status_code == 403


def test_verify_admin_rejects_no_credentials():
    with pytest.raises(HTTPException) as exc_info:
        asyncio.run(auth.verify_admin(
            request=_fake_request("203.0.113.5"),
            x_admin_key=None,
            authorization=None,
        ))
    assert exc_info.value.status_code == 403

# Verification caches may reduce network calls, but must not outlive a JWT.
def test_firebase_cache_reverifies_at_token_expiry(monkeypatch):
    now = [1000.0]
    calls = []
    monkeypatch.setattr(auth.time, "time", lambda: now[0])
    monkeypatch.setattr(auth, "_token_cache", {})

    def verify(token):
        calls.append(token)
        if now[0] >= 1010:
            raise ValueError("Token expired")
        return {"uid": "user", "exp": 1010}

    monkeypatch.setattr(auth, "verify_firebase_token", verify)
    assert auth._verify_firebase_token_cached("token")["uid"] == "user"
    now[0] = 1005
    assert auth._verify_firebase_token_cached("token")["uid"] == "user"
    assert len(calls) == 1
    now[0] = 1010
    with pytest.raises(ValueError, match="expired"):
        auth._verify_firebase_token_cached("token")
    assert len(calls) == 2


def test_supabase_cache_stops_authenticating_at_token_expiry(monkeypatch):
    now = [1000.0]
    calls = []
    monkeypatch.setattr(auth.time, "time", lambda: now[0])
    monkeypatch.setattr(auth, "_sb_token_cache", {})
    monkeypatch.setattr(auth, "_get_sb_jwks_client", lambda: types.SimpleNamespace(
        get_signing_key_from_jwt=lambda token: types.SimpleNamespace(key="test-key")))

    def decode(token, key, **kwargs):
        calls.append(token)
        if now[0] >= 1010:
            raise auth.jwt.ExpiredSignatureError("expired")
        return {"sub": "user", "exp": 1010, "email": "user@example.com"}

    monkeypatch.setattr(auth.jwt, "decode", decode)
    assert auth._verify_supabase_token_cached("token")["uid"] == "user"
    now[0] = 1005
    assert auth._verify_supabase_token_cached("token")["uid"] == "user"
    assert len(calls) == 1
    now[0] = 1010
    assert auth._verify_supabase_token_cached("token") is None
    assert len(calls) == 2
