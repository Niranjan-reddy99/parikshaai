"""Pariksha AI is Premium only: no caller gets it free because of where the request
comes from, only a signed-in Premium (or free-day) account or an admin."""
from types import SimpleNamespace

import pytest
from fastapi import HTTPException

from routers import ai_layer


def _request(host: str):
    return SimpleNamespace(client=SimpleNamespace(host=host))


@pytest.fixture(autouse=True)
def _no_overrides(monkeypatch):
    monkeypatch.delenv("FORCE_PREMIUM", raising=False)
    monkeypatch.setenv("ADMIN_EMAILS", "admin@example.com")


@pytest.mark.parametrize("host", ["127.0.0.1", "localhost", "203.0.113.9"])
def test_signed_out_callers_are_refused_from_any_address(host):
    with pytest.raises(HTTPException) as exc_info:
        ai_layer._verify_premium_access(_request(host), None)
    assert exc_info.value.status_code == 401


def test_a_free_account_is_refused(monkeypatch):
    monkeypatch.setattr(ai_layer, "_get_subscription", lambda uid: {"is_premium": False})
    with pytest.raises(HTTPException) as exc_info:
        ai_layer._verify_premium_access(_request("127.0.0.1"), {"uid": "u1", "email": "student@example.com"})
    assert exc_info.value.status_code == 403


def test_premium_or_a_running_free_day_is_let_in(monkeypatch):
    seen: list[str] = []
    monkeypatch.setattr(ai_layer, "_get_subscription", lambda uid: seen.append(uid) or {"is_premium": True})
    ai_layer._verify_premium_access(_request("203.0.113.9"), {"uid": "u1", "email": "student@example.com"})
    assert seen == ["u1"]


def test_an_admin_is_let_in(monkeypatch):
    monkeypatch.setattr(ai_layer, "_get_subscription", lambda uid: pytest.fail("admins skip the plan check"))
    ai_layer._verify_premium_access(_request("203.0.113.9"), {"uid": "a1", "email": "Admin@Example.com"})
