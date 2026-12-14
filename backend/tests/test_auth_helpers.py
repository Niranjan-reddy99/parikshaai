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


# ── Who can have the free Premium day ────────────────────────────────────────

@pytest.mark.parametrize("user, google", [
    ({"auth_provider": "supabase", "sign_in_providers": ["google"], "is_anonymous": False}, True),
    ({"auth_provider": "supabase", "sign_in_providers": ["email", "google"], "is_anonymous": False}, True),
    ({"auth_provider": "supabase", "sign_in_providers": ["google"], "is_anonymous": True}, False),
    ({"auth_provider": "supabase", "sign_in_providers": ["email"], "is_anonymous": False}, False),
    ({"auth_provider": "supabase", "sign_in_providers": [], "is_anonymous": True}, False),
    ({"auth_provider": "supabase"}, False),
    ({"firebase": {"sign_in_provider": "google.com"}}, True),
    ({"firebase": {"sign_in_provider": "password"}}, False),
    ({"firebase": "google.com"}, False),
    ({}, False),
    (None, False),
])
def test_signed_in_with_google(user, google):
    assert auth.signed_in_with_google(user) is google


def test_ensure_uid_mapping_links_a_new_supabase_login_once(monkeypatch):
    calls: list[tuple] = []
    monkeypatch.setattr(auth, "_backfill_uid_mapping", lambda *a: calls.append(a))
    monkeypatch.setattr(auth, "_uid_backfill_done", {"done-uid"})
    auth.ensure_uid_mapping({"uid": "new-uid", "email": "a@example.com", "name": "A", "auth_provider": "supabase"})
    auth.ensure_uid_mapping({"uid": "done-uid", "email": "b@example.com", "auth_provider": "supabase"})
    auth.ensure_uid_mapping({"uid": "fb-uid", "email": "c@example.com", "auth_provider": "firebase"})
    auth.ensure_uid_mapping({"uid": "no-email", "auth_provider": "supabase"})
    assert calls == [("new-uid", "a@example.com", "A")]


def test_supabase_login_records_how_the_account_signs_in(monkeypatch):
    class _Key:
        key = "k"
    class _Jwks:
        def get_signing_key_from_jwt(self, token):
            return _Key()
    payloads = {
        "google-token": {"sub": "u-google", "email": "g@example.com",
                         "app_metadata": {"provider": "google", "providers": ["google"]}, "is_anonymous": False},
        "anon-token": {"sub": "u-anon", "app_metadata": {}, "is_anonymous": True},
        "email-token": {"sub": "u-email", "email": "e@example.com", "app_metadata": {"provider": "email"}},
    }
    monkeypatch.setattr(auth, "_get_sb_jwks_client", lambda: _Jwks())
    monkeypatch.setattr(auth.jwt, "decode", lambda token, *a, **k: payloads[token])
    auth._sb_token_cache.clear()
    google = auth._verify_supabase_token_cached("google-token")
    anon = auth._verify_supabase_token_cached("anon-token")
    email = auth._verify_supabase_token_cached("email-token")
    auth._sb_token_cache.clear()
    assert google["sign_in_providers"] == ["google"] and google["is_anonymous"] is False
    assert anon["sign_in_providers"] == [] and anon["is_anonymous"] is True
    assert email["sign_in_providers"] == ["email"]
    assert [auth.signed_in_with_google(u) for u in (google, anon, email)] == [True, False, False]
