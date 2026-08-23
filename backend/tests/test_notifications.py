"""
Tests for routers/notifications.py — push token register/unregister and
admin broadcast via Firebase Cloud Messaging.
"""
from types import SimpleNamespace

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from tests.conftest import ExecuteResult
from routers import notifications as router_mod


@pytest.fixture
def app():
    fastapi_app = FastAPI()
    fastapi_app.include_router(router_mod.router)
    return fastapi_app


@pytest.fixture
def client(app):
    return TestClient(app)


def _authed(app, uid="test-uid-123", **extra):
    user = {"uid": uid, "email": "user@example.com", **extra}
    app.dependency_overrides[router_mod.get_current_user] = lambda: user
    return user


def _as_admin(app):
    app.dependency_overrides[router_mod.verify_admin] = lambda: {"auth_mode": "api_key"}


# ── POST /notifications/register-token ───────────────────────────────────────

def test_register_token_requires_auth(client):
    resp = client.post("/notifications/register-token", json={"token": "tok-1"})
    assert resp.status_code in (401, 403)


def test_register_token_uses_resolved_uid(app, client, monkeypatch, fake_db):
    _authed(app, uid="raw-uid")
    monkeypatch.setattr(router_mod, "_resolve_uid_pair", lambda user: (user["uid"], "legacy-fb-uid"))
    fake_db.queue(ExecuteResult(data=[{"id": "row-1"}]))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.post("/notifications/register-token", json={"token": "tok-abc"})
    assert resp.status_code == 200
    assert resp.json() == {"status": "registered"}


def test_register_token_falls_back_to_raw_uid(app, client, monkeypatch, fake_db):
    _authed(app, uid="raw-uid")
    monkeypatch.setattr(router_mod, "_resolve_uid_pair", lambda user: (None, None))
    fake_db.queue(ExecuteResult(data=[{"id": "row-1"}]))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.post("/notifications/register-token", json={"token": "tok-abc"})
    assert resp.status_code == 200


def test_register_token_db_failure_returns_503(app, client, monkeypatch, fake_db):
    _authed(app)
    monkeypatch.setattr(router_mod, "_resolve_uid_pair", lambda user: (None, None))
    fake_db.queue(RuntimeError("db down"))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.post("/notifications/register-token", json={"token": "tok-abc"})
    assert resp.status_code == 503


# ── POST /notifications/unregister-token ─────────────────────────────────────

def test_unregister_token_requires_auth(client):
    resp = client.post("/notifications/unregister-token", json={"token": "tok-1"})
    assert resp.status_code in (401, 403)


def test_unregister_token_success(app, client, monkeypatch, fake_db):
    _authed(app)
    fake_db.queue(ExecuteResult(data=[]))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.post("/notifications/unregister-token", json={"token": "tok-abc"})
    assert resp.status_code == 200
    assert resp.json() == {"status": "unregistered"}


# ── POST /admin/notifications/broadcast ──────────────────────────────────────

def test_broadcast_requires_admin(client):
    resp = client.post("/admin/notifications/broadcast", json={"title": "t", "body": "b"})
    assert resp.status_code in (401, 403)


def test_broadcast_no_tokens(app, client, monkeypatch, fake_db):
    _as_admin(app)
    fake_db.queue(ExecuteResult(data=[]))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.post("/admin/notifications/broadcast", json={"title": "t", "body": "b"})
    assert resp.status_code == 200
    assert resp.json()["sent"] == 0


def test_broadcast_sends_and_prunes_invalid_tokens(app, client, monkeypatch, fake_db):
    _as_admin(app)
    fake_db.queue(ExecuteResult(data=[{"token": "good-1"}, {"token": "dead-1"}]))
    fake_db.queue(ExecuteResult(data=[]))  # the prune delete
    monkeypatch.setattr(router_mod, "supabase", fake_db)

    dead_error = SimpleNamespace(code="UNREGISTERED")
    fake_result = SimpleNamespace(
        success_count=1,
        failure_count=1,
        responses=[
            SimpleNamespace(success=True, exception=None),
            SimpleNamespace(success=False, exception=dead_error),
        ],
    )
    monkeypatch.setattr(router_mod.messaging, "send_each_for_multicast", lambda message: fake_result)

    resp = client.post("/admin/notifications/broadcast", json={"title": "New paper", "body": "Check it out", "url": "/feed"})
    assert resp.status_code == 200
    body = resp.json()
    assert body == {"status": "ok", "sent": 1, "failed": 1, "pruned": 1}


def test_broadcast_filters_by_uids(app, client, monkeypatch, fake_db):
    _as_admin(app)
    fake_db.queue(ExecuteResult(data=[{"token": "tok-1"}]))
    monkeypatch.setattr(router_mod, "supabase", fake_db)

    fake_result = SimpleNamespace(success_count=1, failure_count=0, responses=[SimpleNamespace(success=True, exception=None)])
    monkeypatch.setattr(router_mod.messaging, "send_each_for_multicast", lambda message: fake_result)

    resp = client.post(
        "/admin/notifications/broadcast",
        json={"title": "t", "body": "b", "uids": ["uid-1"]},
    )
    assert resp.status_code == 200
    assert resp.json()["sent"] == 1


def test_broadcast_fcm_failure_returns_502(app, client, monkeypatch, fake_db):
    _as_admin(app)
    fake_db.queue(ExecuteResult(data=[{"token": "tok-1"}]))
    monkeypatch.setattr(router_mod, "supabase", fake_db)

    def _raise(message):
        raise RuntimeError("FCM unreachable")
    monkeypatch.setattr(router_mod.messaging, "send_each_for_multicast", _raise)

    resp = client.post("/admin/notifications/broadcast", json={"title": "t", "body": "b"})
    assert resp.status_code == 502
