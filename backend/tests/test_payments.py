"""
Tests for routers/payments.py — subscription admin grants + Razorpay flow.

Note: _RAZORPAY_KEY_ID / _RAZORPAY_KEY_SECRET / _RAZORPAY_WEBHOOK_SECRET /
_RESEND_API_KEY are all read from os.getenv(...) exactly once at module
import time. Setting env vars in a test would have no effect on the
already-bound module globals (and would also leak whatever real values
happen to be in this developer's backend/.env, which dotenv loads at
config.py import time) — so every test below monkeypatches the module
attribute directly instead, for deterministic behavior regardless of the
local environment.
"""
import hashlib
import hmac
import json

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

from tests.conftest import ExecuteResult
from routers import payments as router_mod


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


class _FakeOrders:
    def __init__(self, create_result=None, create_exception=None, fetch_result=None, fetch_exception=None):
        self._create_result = create_result
        self._create_exception = create_exception
        self._fetch_result = fetch_result
        self._fetch_exception = fetch_exception

    def create(self, payload):
        if self._create_exception:
            raise self._create_exception
        return self._create_result

    def fetch(self, order_id):
        if self._fetch_exception:
            raise self._fetch_exception
        return self._fetch_result


class _FakeRazorpayClient:
    def __init__(self, orders: _FakeOrders):
        self.order = orders


# ── _format_date_for_email ───────────────────────────────────────────────────

def test_format_date_for_email_formats_iso_string():
    assert router_mod._format_date_for_email("2023-06-15T00:00:00Z") == "15 Jun 2023"


def test_format_date_for_email_returns_input_unchanged_when_unparseable():
    assert router_mod._format_date_for_email("not-a-date") == "not-a-date"


# ── _send_premium_activation_email ───────────────────────────────────────────

def test_send_email_returns_false_without_api_key(monkeypatch):
    monkeypatch.setattr(router_mod, "_RESEND_API_KEY", "")
    sent = router_mod._send_premium_activation_email(
        to_email="a@b.com", user_name="A", plan="yearly",
        expires_at="2024-01-01T00:00:00Z", payment_id="pay_1",
    )
    assert sent is False


@pytest.mark.parametrize("bad_email", [None, "", "not-an-email"])
def test_send_email_returns_false_for_invalid_recipient(monkeypatch, bad_email):
    monkeypatch.setattr(router_mod, "_RESEND_API_KEY", "fake-resend-key")
    sent = router_mod._send_premium_activation_email(
        to_email=bad_email, user_name="A", plan="yearly",
        expires_at="2024-01-01T00:00:00Z", payment_id="pay_1",
    )
    assert sent is False


def test_send_email_success(monkeypatch):
    monkeypatch.setattr(router_mod, "_RESEND_API_KEY", "fake-resend-key")

    class _Resp:
        status_code = 200
        text = "{}"

    monkeypatch.setattr(router_mod.httpx, "post", lambda *a, **kw: _Resp())
    sent = router_mod._send_premium_activation_email(
        to_email="a@b.com", user_name="A", plan="yearly",
        expires_at="2024-01-01T00:00:00Z", payment_id="pay_1",
    )
    assert sent is True


def test_send_email_returns_false_on_non_2xx_status(monkeypatch):
    monkeypatch.setattr(router_mod, "_RESEND_API_KEY", "fake-resend-key")

    class _Resp:
        status_code = 422
        text = "bad request"

    monkeypatch.setattr(router_mod.httpx, "post", lambda *a, **kw: _Resp())
    sent = router_mod._send_premium_activation_email(
        to_email="a@b.com", user_name="A", plan="yearly",
        expires_at="2024-01-01T00:00:00Z", payment_id="pay_1",
    )
    assert sent is False


def test_send_email_returns_false_when_http_call_raises(monkeypatch):
    monkeypatch.setattr(router_mod, "_RESEND_API_KEY", "fake-resend-key")

    def _boom(*a, **kw):
        raise RuntimeError("network down")

    monkeypatch.setattr(router_mod.httpx, "post", _boom)
    sent = router_mod._send_premium_activation_email(
        to_email="a@b.com", user_name="A", plan="yearly",
        expires_at="2024-01-01T00:00:00Z", payment_id="pay_1",
    )
    assert sent is False


# ── _get_payment_order_context ───────────────────────────────────────────────

def test_get_payment_order_context_rejects_empty_order_id():
    with pytest.raises(HTTPException) as exc_info:
        router_mod._get_payment_order_context("  ")
    assert exc_info.value.status_code == 400


def test_get_payment_order_context_prefers_db_row(monkeypatch, fake_db):
    fake_db.queue(ExecuteResult(data=[
        {"firebase_uid": "uid-1", "plan": "yearly", "amount_paise": 59900, "status": "paid"}
    ]))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    ctx = router_mod._get_payment_order_context("order_123")
    assert ctx == {"firebase_uid": "uid-1", "plan": "yearly", "amount_paise": 59900, "status": "paid"}


def test_get_payment_order_context_falls_back_to_razorpay_when_db_empty(monkeypatch, fake_db):
    fake_db.queue(ExecuteResult(data=[]))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    fake_orders = _FakeOrders(fetch_result={
        "notes": {"plan": "half_yearly", "firebase_uid": "uid-2"},
        "amount": 29900, "status": "created",
    })
    monkeypatch.setattr(router_mod, "_razorpay_client", lambda: _FakeRazorpayClient(fake_orders))
    ctx = router_mod._get_payment_order_context("order_456")
    assert ctx["firebase_uid"] == "uid-2"
    assert ctx["plan"] == "half_yearly"


def test_get_payment_order_context_falls_back_to_razorpay_when_db_raises(monkeypatch, fake_db):
    fake_db.queue(RuntimeError("db down"))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    fake_orders = _FakeOrders(fetch_result={
        "notes": {"plan": "yearly", "firebase_uid": "uid-3"},
        "amount": 59900, "status": "created",
    })
    monkeypatch.setattr(router_mod, "_razorpay_client", lambda: _FakeRazorpayClient(fake_orders))
    ctx = router_mod._get_payment_order_context("order_789")
    assert ctx["firebase_uid"] == "uid-3"


def test_get_payment_order_context_raises_502_when_both_db_and_razorpay_fail(monkeypatch, fake_db):
    fake_db.queue(RuntimeError("db down"))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    fake_orders = _FakeOrders(fetch_exception=RuntimeError("razorpay down"))
    monkeypatch.setattr(router_mod, "_razorpay_client", lambda: _FakeRazorpayClient(fake_orders))
    with pytest.raises(HTTPException) as exc_info:
        router_mod._get_payment_order_context("order_999")
    assert exc_info.value.status_code == 502


def test_get_payment_order_context_bad_stored_plan_raises_immediately_without_razorpay_fallback(monkeypatch, fake_db):
    # A malformed 'plan' value in our own DB row is a 400 straight from
    # _normalize_payment_plan and must NOT silently fall through to asking
    # Razorpay, since the razorpay client isn't even configured here.
    fake_db.queue(ExecuteResult(data=[
        {"firebase_uid": "uid-1", "plan": "not_a_real_plan", "amount_paise": 100, "status": "created"}
    ]))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    with pytest.raises(HTTPException) as exc_info:
        router_mod._get_payment_order_context("order_bad_plan")
    assert exc_info.value.status_code == 400


# ── GET /user/subscription ───────────────────────────────────────────────────

def test_get_user_subscription(app, client, monkeypatch):
    _authed(app, uid="uid-1")
    monkeypatch.setattr(router_mod, "_get_subscription_cached", lambda uid: {"plan": "yearly", "is_premium": True})
    resp = client.get("/user/subscription")
    assert resp.status_code == 200
    body = resp.json()
    assert body["plan"] == "yearly"
    assert body["firebase_uid"] == "uid-1"
    assert body["email"] == "user@example.com"


# ── /admin/grant-premium, /admin/revoke-premium ──────────────────────────────

def test_grant_premium_requires_admin(app, client):
    resp = client.post("/admin/grant-premium", json={"firebase_uid": "uid-1", "plan": "pro", "days": 30})
    assert resp.status_code in (401, 403)


def test_grant_premium_success(app, client, monkeypatch, fake_db):
    _as_admin(app)
    fake_db.queue(ExecuteResult(data=[{"firebase_uid": "uid-1"}]))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    router_mod._subscription_cache["uid-1"] = (0.0, {"plan": "free"})
    resp = client.post("/admin/grant-premium", json={"firebase_uid": "uid-1", "plan": "pro", "days": 30})
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "granted"
    assert body["firebase_uid"] == "uid-1"
    assert "uid-1" not in router_mod._subscription_cache


def test_revoke_premium_success(app, client, monkeypatch, fake_db):
    _as_admin(app)
    fake_db.queue(ExecuteResult(data=[{"firebase_uid": "uid-1"}]))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    router_mod._subscription_cache["uid-1"] = (0.0, {"plan": "pro"})
    resp = client.post("/admin/revoke-premium", json={"firebase_uid": "uid-1"})
    assert resp.status_code == 200
    assert resp.json() == {"status": "revoked", "firebase_uid": "uid-1"}
    assert "uid-1" not in router_mod._subscription_cache


# ── POST /payment/create-order ───────────────────────────────────────────────

def test_create_order_rejects_unknown_plan(app, client, monkeypatch):
    _authed(app)
    monkeypatch.setattr(router_mod, "_RAZORPAY_KEY_ID", "rzp_test_id")
    monkeypatch.setattr(router_mod, "_RAZORPAY_KEY_SECRET", "rzp_test_secret")
    resp = client.post("/payment/create-order", json={"plan": "lifetime"})
    assert resp.status_code == 400


def test_create_order_returns_503_when_gateway_not_configured(app, client, monkeypatch):
    _authed(app)
    monkeypatch.setattr(router_mod, "_RAZORPAY_KEY_ID", "")
    monkeypatch.setattr(router_mod, "_RAZORPAY_KEY_SECRET", "")
    resp = client.post("/payment/create-order", json={"plan": "yearly"})
    assert resp.status_code == 503


def test_create_order_returns_502_when_razorpay_create_fails(app, client, monkeypatch):
    _authed(app)
    monkeypatch.setattr(router_mod, "_RAZORPAY_KEY_ID", "rzp_test_id")
    monkeypatch.setattr(router_mod, "_RAZORPAY_KEY_SECRET", "rzp_test_secret")
    fake_orders = _FakeOrders(create_exception=RuntimeError("razorpay unreachable"))
    monkeypatch.setattr(router_mod, "_razorpay_client", lambda: _FakeRazorpayClient(fake_orders))
    resp = client.post("/payment/create-order", json={"plan": "yearly"})
    assert resp.status_code == 502


def test_create_order_success(app, client, monkeypatch, fake_db):
    _authed(app, uid="uid-order-test")
    monkeypatch.setattr(router_mod, "_RAZORPAY_KEY_ID", "rzp_test_id")
    monkeypatch.setattr(router_mod, "_RAZORPAY_KEY_SECRET", "rzp_test_secret")
    fake_orders = _FakeOrders(create_result={"id": "order_created_1"})
    monkeypatch.setattr(router_mod, "_razorpay_client", lambda: _FakeRazorpayClient(fake_orders))
    fake_db.queue(ExecuteResult(data=[{"id": "payment-row-1"}]))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.post("/payment/create-order", json={"plan": "yearly"})
    assert resp.status_code == 200
    body = resp.json()
    assert body == {"order_id": "order_created_1", "amount": 59900, "currency": "INR", "key_id": "rzp_test_id"}


def test_create_order_succeeds_even_if_payments_insert_fails(app, client, monkeypatch, fake_db):
    # Audit-row insert is best-effort — a DB hiccup must not block checkout.
    _authed(app)
    monkeypatch.setattr(router_mod, "_RAZORPAY_KEY_ID", "rzp_test_id")
    monkeypatch.setattr(router_mod, "_RAZORPAY_KEY_SECRET", "rzp_test_secret")
    fake_orders = _FakeOrders(create_result={"id": "order_created_2"})
    monkeypatch.setattr(router_mod, "_razorpay_client", lambda: _FakeRazorpayClient(fake_orders))
    fake_db.queue(RuntimeError("insert failed"))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.post("/payment/create-order", json={"plan": "half_yearly"})
    assert resp.status_code == 200
    assert resp.json()["order_id"] == "order_created_2"


# ── POST /payment/verify ─────────────────────────────────────────────────────

def _razorpay_signature(secret: str, order_id: str, payment_id: str) -> str:
    return hmac.new(
        key=secret.encode("utf-8"),
        msg=f"{order_id}|{payment_id}".encode("utf-8"),
        digestmod=hashlib.sha256,
    ).hexdigest()


def test_verify_payment_returns_503_when_gateway_not_configured(app, client, monkeypatch):
    _authed(app)
    monkeypatch.setattr(router_mod, "_RAZORPAY_KEY_SECRET", "")
    resp = client.post("/payment/verify", json={
        "order_id": "o1", "payment_id": "p1", "signature": "whatever", "plan": "yearly",
    })
    assert resp.status_code == 503


def test_verify_payment_rejects_bad_signature(app, client, monkeypatch):
    _authed(app)
    monkeypatch.setattr(router_mod, "_RAZORPAY_KEY_SECRET", "test-secret")
    resp = client.post("/payment/verify", json={
        "order_id": "o1", "payment_id": "p1", "signature": "not-the-real-signature", "plan": "yearly",
    })
    assert resp.status_code == 400


def test_verify_payment_rejects_order_belonging_to_another_user(app, client, monkeypatch):
    _authed(app, uid="requester-uid")
    monkeypatch.setattr(router_mod, "_RAZORPAY_KEY_SECRET", "test-secret")
    sig = _razorpay_signature("test-secret", "o1", "p1")
    monkeypatch.setattr(router_mod, "_get_payment_order_context", lambda order_id: {
        "firebase_uid": "someone-else", "plan": "yearly", "amount_paise": 59900, "status": "created",
    })
    resp = client.post("/payment/verify", json={
        "order_id": "o1", "payment_id": "p1", "signature": sig, "plan": "yearly",
    })
    assert resp.status_code == 403


def test_verify_payment_rejects_amount_mismatch(app, client, monkeypatch):
    _authed(app, uid="uid-1")
    monkeypatch.setattr(router_mod, "_RAZORPAY_KEY_SECRET", "test-secret")
    sig = _razorpay_signature("test-secret", "o1", "p1")
    monkeypatch.setattr(router_mod, "_get_payment_order_context", lambda order_id: {
        "firebase_uid": "uid-1", "plan": "yearly", "amount_paise": 1, "status": "created",
    })
    resp = client.post("/payment/verify", json={
        "order_id": "o1", "payment_id": "p1", "signature": sig, "plan": "yearly",
    })
    assert resp.status_code == 400


def test_verify_payment_success(app, client, monkeypatch, fake_db):
    _authed(app, uid="uid-1", email="uid1@example.com")
    monkeypatch.setattr(router_mod, "_RAZORPAY_KEY_SECRET", "test-secret")
    sig = _razorpay_signature("test-secret", "o1", "p1")
    monkeypatch.setattr(router_mod, "_get_payment_order_context", lambda order_id: {
        "firebase_uid": "uid-1", "plan": "yearly", "amount_paise": 59900, "status": "created",
    })
    monkeypatch.setattr(router_mod, "_activate_premium_subscription", lambda uid, plan: "2024-06-01T00:00:00+00:00")
    monkeypatch.setattr(router_mod, "_send_premium_activation_email", lambda **kw: True)
    fake_db.queue(ExecuteResult(data=[{"id": "payment-1"}]))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    router_mod._subscription_cache["uid-1"] = (0.0, {"plan": "free"})

    resp = client.post("/payment/verify", json={
        "order_id": "o1", "payment_id": "p1", "signature": sig, "plan": "yearly",
    })
    assert resp.status_code == 200
    body = resp.json()
    assert body == {"status": "success", "plan": "yearly", "expires_at": "2024-06-01T00:00:00+00:00", "email_sent": True}
    assert "uid-1" not in router_mod._subscription_cache


def _verify_setup(app, monkeypatch, fake_db, activate=None):
    _authed(app, uid="uid-1")
    monkeypatch.setattr(router_mod, "_RAZORPAY_KEY_SECRET", "test-secret")
    monkeypatch.setattr(router_mod, "_get_payment_order_context", lambda order_id: {
        "firebase_uid": "uid-1", "plan": "yearly", "amount_paise": 59900, "status": "created",
    })
    calls = []

    def _activate(uid, plan):
        calls.append((uid, plan))
        if activate:
            return activate(uid, plan)
        return "2024-06-01T00:00:00+00:00"

    monkeypatch.setattr(router_mod, "_activate_premium_subscription", _activate)
    monkeypatch.setattr(router_mod, "_send_premium_activation_email", lambda **kw: True)
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    return calls


def _verify_body():
    return {
        "order_id": "o1", "payment_id": "p1",
        "signature": _razorpay_signature("test-secret", "o1", "p1"), "plan": "yearly",
    }


def test_verify_payment_replay_gives_no_more_premium(app, client, monkeypatch, fake_db):
    calls = _verify_setup(app, monkeypatch, fake_db)
    monkeypatch.setattr(router_mod, "_get_subscription_cached", lambda uid: {
        "plan": "yearly", "plan_expires_at": "2024-06-01T00:00:00+00:00",
    })
    # The order is already paid: the claim updates nothing, and the row says paid.
    fake_db.queue(ExecuteResult(data=[]), ExecuteResult(data=[{"status": "paid"}]))

    resp = client.post("/payment/verify", json=_verify_body())
    assert resp.status_code == 200
    body = resp.json()
    assert body["already_applied"] is True
    assert body["expires_at"] == "2024-06-01T00:00:00+00:00"
    assert body["email_sent"] is False
    assert calls == []


def test_verify_payment_saves_missing_order_row_and_activates(app, client, monkeypatch, fake_db):
    calls = _verify_setup(app, monkeypatch, fake_db)
    # No row was saved at order time: the claim updates nothing, the lookup finds
    # nothing, and the insert of a paid row succeeds.
    fake_db.queue(ExecuteResult(data=[]), ExecuteResult(data=[]), ExecuteResult(data=[{"id": "new"}]))

    resp = client.post("/payment/verify", json=_verify_body())
    assert resp.status_code == 200
    assert resp.json()["status"] == "success"
    assert calls == [("uid-1", "yearly")]


def test_verify_payment_concurrent_insert_loses_and_gives_nothing(app, client, monkeypatch, fake_db):
    calls = _verify_setup(app, monkeypatch, fake_db)
    monkeypatch.setattr(router_mod, "_get_subscription_cached", lambda uid: {"plan_expires_at": None})
    fake_db.queue(
        ExecuteResult(data=[]), ExecuteResult(data=[]),
        RuntimeError('duplicate key value violates unique constraint (23505)'),
    )

    resp = client.post("/payment/verify", json=_verify_body())
    assert resp.status_code == 200
    assert resp.json()["already_applied"] is True
    assert calls == []


def test_verify_payment_returns_503_and_gives_nothing_when_claim_fails(app, client, monkeypatch, fake_db):
    calls = _verify_setup(app, monkeypatch, fake_db)
    fake_db.queue(RuntimeError("db down"))

    resp = client.post("/payment/verify", json=_verify_body())
    assert resp.status_code == 503
    assert "don't pay again" in resp.json()["detail"]
    assert calls == []


def test_verify_payment_releases_order_when_activation_fails(app, client, monkeypatch, fake_db):
    def _fail(uid, plan):
        raise HTTPException(500, "Subscription update failed")

    calls = _verify_setup(app, monkeypatch, fake_db, activate=_fail)
    released = ExecuteResult(data=[{"id": "payment-1"}])
    fake_db.queue(ExecuteResult(data=[{"id": "payment-1"}]), released)

    resp = client.post("/payment/verify", json=_verify_body())
    assert resp.status_code == 500
    assert calls == [("uid-1", "yearly")]
    assert fake_db._queue == []  # the release update ran


# ── POST /payment/webhook ─────────────────────────────────────────────────────

def _webhook_signature(secret: str, raw_body: bytes) -> str:
    return hmac.new(key=secret.encode("utf-8"), msg=raw_body, digestmod=hashlib.sha256).hexdigest()


def test_webhook_returns_503_when_not_configured(app, client, monkeypatch):
    monkeypatch.setattr(router_mod, "_RAZORPAY_WEBHOOK_SECRET", "")
    resp = client.post("/payment/webhook", content=b"{}")
    assert resp.status_code == 503


def test_webhook_rejects_bad_signature(app, client, monkeypatch):
    monkeypatch.setattr(router_mod, "_RAZORPAY_WEBHOOK_SECRET", "whsec")
    resp = client.post(
        "/payment/webhook",
        content=b'{"event": "payment.captured"}',
        headers={"x-razorpay-signature": "wrong"},
    )
    assert resp.status_code == 400


def test_webhook_rejects_invalid_json_body(app, client, monkeypatch):
    monkeypatch.setattr(router_mod, "_RAZORPAY_WEBHOOK_SECRET", "whsec")
    raw = b"not-json"
    sig = _webhook_signature("whsec", raw)
    resp = client.post("/payment/webhook", content=raw, headers={"x-razorpay-signature": sig})
    assert resp.status_code == 400


def test_webhook_payment_captured_activates_subscription(app, client, monkeypatch, fake_db):
    monkeypatch.setattr(router_mod, "_RAZORPAY_WEBHOOK_SECRET", "whsec")
    payload = {
        "event": "payment.captured",
        "payload": {"payment": {"entity": {
            "id": "pay_captured_1", "order_id": "order_captured_1", "amount": 59900,
        }}},
    }
    raw = json.dumps(payload).encode("utf-8")
    sig = _webhook_signature("whsec", raw)
    monkeypatch.setattr(router_mod, "_get_payment_order_context", lambda order_id: {
        "firebase_uid": "uid-webhook", "plan": "yearly", "amount_paise": 59900, "status": "created",
    })
    activated = {}
    monkeypatch.setattr(
        router_mod, "_activate_premium_subscription",
        lambda uid, plan: activated.setdefault("called", (uid, plan)) or "2024-01-01T00:00:00+00:00",
    )
    fake_db.queue(ExecuteResult(data=[{"id": "payment-1"}]))
    monkeypatch.setattr(router_mod, "supabase", fake_db)

    resp = client.post("/payment/webhook", content=raw, headers={"x-razorpay-signature": sig})
    assert resp.status_code == 200
    assert resp.json() == {"status": "ok"}
    assert activated["called"] == ("uid-webhook", "yearly")


def test_webhook_payment_captured_amount_mismatch_returns_500(app, client, monkeypatch):
    monkeypatch.setattr(router_mod, "_RAZORPAY_WEBHOOK_SECRET", "whsec")
    payload = {
        "event": "payment.captured",
        "payload": {"payment": {"entity": {
            "id": "pay_1", "order_id": "order_1", "amount": 1,  # doesn't match plan price
        }}},
    }
    raw = json.dumps(payload).encode("utf-8")
    sig = _webhook_signature("whsec", raw)
    monkeypatch.setattr(router_mod, "_get_payment_order_context", lambda order_id: {
        "firebase_uid": "uid-1", "plan": "yearly", "amount_paise": 59900, "status": "created",
    })
    resp = client.post("/payment/webhook", content=raw, headers={"x-razorpay-signature": sig})
    assert resp.status_code == 500


def test_webhook_payment_failed_marks_status(app, client, monkeypatch, fake_db):
    monkeypatch.setattr(router_mod, "_RAZORPAY_WEBHOOK_SECRET", "whsec")
    payload = {
        "event": "payment.failed",
        "payload": {"payment": {"entity": {"order_id": "order_failed_1"}}},
    }
    raw = json.dumps(payload).encode("utf-8")
    sig = _webhook_signature("whsec", raw)
    fake_db.queue(ExecuteResult(data=[]))
    monkeypatch.setattr(router_mod, "supabase", fake_db)

    resp = client.post("/payment/webhook", content=raw, headers={"x-razorpay-signature": sig})
    assert resp.status_code == 200
    assert resp.json() == {"status": "ok"}


def test_webhook_unknown_event_is_a_noop(app, client, monkeypatch):
    monkeypatch.setattr(router_mod, "_RAZORPAY_WEBHOOK_SECRET", "whsec")
    payload = {"event": "some.other.event"}
    raw = json.dumps(payload).encode("utf-8")
    sig = _webhook_signature("whsec", raw)
    resp = client.post("/payment/webhook", content=raw, headers={"x-razorpay-signature": sig})
    assert resp.status_code == 200
    assert resp.json() == {"status": "ok"}


def _captured_webhook(monkeypatch, order_id="order_captured_1"):
    monkeypatch.setattr(router_mod, "_RAZORPAY_WEBHOOK_SECRET", "whsec")
    payload = {
        "event": "payment.captured",
        "payload": {"payment": {"entity": {"id": "pay_1", "order_id": order_id, "amount": 59900}}},
    }
    raw = json.dumps(payload).encode("utf-8")
    monkeypatch.setattr(router_mod, "_get_payment_order_context", lambda oid: {
        "firebase_uid": "uid-webhook", "plan": "yearly", "amount_paise": 59900, "status": "created",
    })
    return raw, _webhook_signature("whsec", raw)


def test_webhook_payment_captured_skips_order_already_applied(app, client, monkeypatch, fake_db):
    raw, sig = _captured_webhook(monkeypatch)
    activated = []
    monkeypatch.setattr(router_mod, "_activate_premium_subscription", lambda uid, plan: activated.append(uid))
    fake_db.queue(ExecuteResult(data=[]), ExecuteResult(data=[{"status": "paid"}]))
    monkeypatch.setattr(router_mod, "supabase", fake_db)

    resp = client.post("/payment/webhook", content=raw, headers={"x-razorpay-signature": sig})
    assert resp.status_code == 200
    assert activated == []


def test_webhook_payment_captured_releases_order_when_activation_fails(app, client, monkeypatch, fake_db):
    raw, sig = _captured_webhook(monkeypatch)

    def _fail(uid, plan):
        raise RuntimeError("db down")

    monkeypatch.setattr(router_mod, "_activate_premium_subscription", _fail)
    fake_db.queue(ExecuteResult(data=[{"id": "payment-1"}]), ExecuteResult(data=[{"id": "payment-1"}]))
    monkeypatch.setattr(router_mod, "supabase", fake_db)

    resp = client.post("/payment/webhook", content=raw, headers={"x-razorpay-signature": sig})
    assert resp.status_code == 500  # Razorpay retries, and the order can be claimed again
    assert fake_db._queue == []

