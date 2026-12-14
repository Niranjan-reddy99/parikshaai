"""Unit tests for backend/subscriptions.py — plan normalization + exam paywall gating."""
import time

import pytest
from fastapi import HTTPException

import subscriptions


# ── _normalize_payment_plan ──────────────────────────────────────────────────

@pytest.mark.parametrize("raw,expected", [
    ("half_yearly", "half_yearly"),
    ("yearly", "yearly"),
    ("6_months", "half_yearly"),
    ("six_months", "half_yearly"),
    ("halfyearly", "half_yearly"),
    ("half-yearly", "half_yearly"),
    ("YEARLY", "yearly"),
    ("  yearly  ", "yearly"),
])
def test_normalize_payment_plan_accepts_known_aliases(raw, expected):
    assert subscriptions._normalize_payment_plan(raw) == expected


@pytest.mark.parametrize("raw", [None, "", "monthly", "lifetime", "pro"])
def test_normalize_payment_plan_rejects_unknown_values(raw):
    with pytest.raises(HTTPException) as exc_info:
        subscriptions._normalize_payment_plan(raw)
    assert exc_info.value.status_code == 400


# ── _subscription_plan_label ─────────────────────────────────────────────────

@pytest.mark.parametrize("raw,expected", [
    ("half_yearly", "6 Months Premium"),
    ("yearly", "1 Year Premium"),
    ("pro", "Premium"),
    ("basic", "Premium"),
    ("elite", "Premium"),
    ("free", "Free"),
    ("trial", "Free Premium day"),
    (None, "Free"),
    ("unknown_plan", "Free"),
])
def test_subscription_plan_label(raw, expected):
    assert subscriptions._subscription_plan_label(raw) == expected


# ── _infer_commission_from_exam_name ─────────────────────────────────────────

@pytest.mark.parametrize("name,expected", [
    ("UPSC CSE Prelims 2023", "UPSC"),
    ("TSLPRB SI Prelims 2023", "TSLPRB"),
    ("SSC CGL Tier 1", "SSC"),
    ("APPSC Group 1", "APPSC"),
    ("Random State Exam", "RANDOM"),
    ("", "GENERAL"),
])
def test_infer_commission_from_exam_name(name, expected):
    assert subscriptions._infer_commission_from_exam_name(name) == expected


# ── _require_exam_access ─────────────────────────────────────────────────────

def test_require_exam_access_noop_when_exam_unspecified():
    subscriptions._require_exam_access({}, None, None)  # should not raise


def test_require_exam_access_bypassed_when_gating_disabled(monkeypatch):
    monkeypatch.setenv("DISABLE_EXAM_GATING", "1")
    subscriptions._require_exam_access({}, "UPSC CSE", 2023)  # should not raise


def test_require_exam_access_allows_premium_user(monkeypatch):
    monkeypatch.delenv("DISABLE_EXAM_GATING", raising=False)
    monkeypatch.delenv("FORCE_PREMIUM", raising=False)
    monkeypatch.setattr(subscriptions, "_get_subscription_cached", lambda uid: {"is_premium": True})
    user = {"uid": "premium-user"}
    subscriptions._require_exam_access(user, "UPSC CSE", 2023)  # should not raise


def test_require_exam_access_allows_free_paper_for_anonymous_user(monkeypatch):
    monkeypatch.delenv("DISABLE_EXAM_GATING", raising=False)
    monkeypatch.delenv("FORCE_PREMIUM", raising=False)
    monkeypatch.setattr(subscriptions, "_get_free_papers_set", lambda: frozenset({("upsc cse", 2023)}))
    subscriptions._require_exam_access({}, "UPSC CSE", 2023)  # should not raise


def test_require_exam_access_requires_login_for_paid_paper_when_anonymous(monkeypatch):
    monkeypatch.delenv("DISABLE_EXAM_GATING", raising=False)
    monkeypatch.delenv("FORCE_PREMIUM", raising=False)
    monkeypatch.setattr(subscriptions, "_get_free_papers_set", lambda: frozenset())
    with pytest.raises(HTTPException) as exc_info:
        subscriptions._require_exam_access({}, "UPSC CSE", 2023)
    assert exc_info.value.status_code == 401


def test_require_exam_access_requires_premium_for_paid_paper_when_logged_in(monkeypatch):
    monkeypatch.delenv("DISABLE_EXAM_GATING", raising=False)
    monkeypatch.delenv("FORCE_PREMIUM", raising=False)
    monkeypatch.setattr(subscriptions, "_get_subscription_cached", lambda uid: {"is_premium": False})
    monkeypatch.setattr(subscriptions, "_get_free_papers_set", lambda: frozenset())
    user = {"uid": "free-plan-user"}
    with pytest.raises(HTTPException) as exc_info:
        subscriptions._require_exam_access(user, "UPSC CSE", 2023)
    assert exc_info.value.status_code == 403


# ── The free Premium day ─────────────────────────────────────────────────────

from datetime import datetime, timedelta, timezone

from tests.conftest import ExecuteResult


def _row(**fields):
    return ExecuteResult(data=[{"firebase_uid": "u1", "plan": "free", "status": "active", "plan_expires_at": None, **fields}])


@pytest.fixture
def subs_db(monkeypatch, fake_db):
    monkeypatch.delenv("FORCE_PREMIUM", raising=False)
    monkeypatch.setattr(subscriptions, "supabase", fake_db)
    subscriptions._subscription_cache.clear()
    return fake_db


def test_a_new_student_can_have_a_free_day(subs_db):
    subs_db.queue_for("user_subscriptions", ExecuteResult(data=[]))
    sub = subscriptions._get_subscription("u1")
    assert sub["trial_available"] is True and sub["trial_ends_at"] is None


@pytest.mark.parametrize("fields", [
    {"trial_started_at": "2026-12-01T10:00:00+00:00"},            # had one already
    {"plan": "free", "status": "expired"},                         # a plan that ran out
    {"plan": "yearly", "plan_expires_at": "2099-01-01T00:00:00+00:00"},  # paying
])
def test_no_free_day_for_students_who_had_one_or_a_plan(subs_db, fields):
    subs_db.queue_for("user_subscriptions", _row(**fields))
    assert subscriptions._get_subscription("u1")["trial_available"] is False


def test_a_running_free_day_is_premium_and_says_when_it_ends(subs_db):
    ends = (datetime.now(timezone.utc) + timedelta(hours=5)).isoformat()
    subs_db.queue_for("user_subscriptions", _row(plan="trial", plan_expires_at=ends, trial_started_at="x"))
    sub = subscriptions._get_subscription("u1")
    assert sub["is_premium"] is True
    assert sub["plan_label"] == "Free Premium day"
    assert sub["trial_ends_at"] == ends
    assert sub["trial_available"] is False


def test_a_finished_free_day_ends_premium_and_is_not_offered_again(subs_db):
    ended = (datetime.now(timezone.utc) - timedelta(minutes=1)).isoformat()
    subs_db.queue_for("user_subscriptions",
        _row(plan="trial", plan_expires_at=ended, trial_started_at="x"),
        ExecuteResult(data=[{}]),   # marked expired
    )
    sub = subscriptions._get_subscription("u1")
    assert sub["is_premium"] is False and sub["plan"] == "free"
    assert sub["trial_available"] is False and sub["trial_ends_at"] is None


def test_start_free_day_asks_the_database_for_this_account(subs_db):
    ends = (datetime.now(timezone.utc) + timedelta(hours=24)).isoformat()
    subs_db.queue(ExecuteResult(data={"ok": True, "ends_at": ends, "hours": 24}))
    subscriptions._subscription_cache["u1"] = (0.0, {"is_premium": False})
    result = subscriptions._start_free_day("  u1 ")
    assert subs_db.rpc_calls == [("start_free_premium_day", {"p_uid": "u1", "p_phone": None})]
    assert result == {"plan": "trial", "is_premium": True, "ends_at": ends, "hours": 24}
    assert "u1" not in subscriptions._subscription_cache


def test_start_free_day_passes_on_the_answers_still_needed(subs_db):
    subs_db.queue(ExecuteResult(data={"ok": False, "code": "need_answers", "answered": 4, "needed": 10}))
    with pytest.raises(HTTPException) as exc_info:
        subscriptions._start_free_day("u1")
    assert exc_info.value.status_code == 409
    assert exc_info.value.detail["code"] == "need_answers"
    assert exc_info.value.detail["answered"] == 4 and exc_info.value.detail["needed"] == 10
    assert "6 more" in exc_info.value.detail["message"]


@pytest.mark.parametrize("code", ["used", "already_premium", "need_phone", "phone_used"])
def test_start_free_day_refuses_a_second_day_or_a_paying_student(subs_db, code):
    subs_db.queue(ExecuteResult(data={"ok": False, "code": code}))
    with pytest.raises(HTTPException) as exc_info:
        subscriptions._start_free_day("u1")
    assert exc_info.value.status_code == 409 and exc_info.value.detail["code"] == code


@pytest.mark.parametrize("reply", [
    RuntimeError("function public.start_free_premium_day(text) does not exist"),
    ExecuteResult(data=None),
    ExecuteResult(data={"ok": False, "code": "something_new"}),
    ExecuteResult(data={"ok": True}),   # no end time: never report a free day that may not exist
])
def test_start_free_day_never_reports_success_it_cannot_prove(subs_db, reply):
    subs_db.queue(reply)
    with pytest.raises(HTTPException) as exc_info:
        subscriptions._start_free_day("u1")
    assert exc_info.value.status_code == 503
    assert "does not exist" not in str(exc_info.value.detail)   # no database detail shown to students


def test_start_free_day_needs_an_account(subs_db):
    with pytest.raises(HTTPException) as exc_info:
        subscriptions._start_free_day("   ")
    assert exc_info.value.status_code == 400
    assert subs_db.rpc_calls == []


def test_start_free_day_passes_the_checked_number_to_the_database(subs_db):
    subs_db.queue(ExecuteResult(data={"ok": True, "ends_at": "2026-12-15T10:00:00+00:00", "hours": 24}))
    subscriptions._start_free_day("u1", "+919876543210")
    assert subs_db.rpc_calls == [("start_free_premium_day", {"p_uid": "u1", "p_phone": "+919876543210"})]


def test_start_free_day_reports_a_number_the_database_refuses_as_a_failed_check(subs_db):
    subs_db.queue(ExecuteResult(data={"ok": False, "code": "bad_phone"}))
    with pytest.raises(HTTPException) as exc_info:
        subscriptions._start_free_day("u1", "+911234")
    assert exc_info.value.status_code == 400
    assert exc_info.value.detail["code"] == "phone_check_failed"


# ── The SMS check: only a fresh, genuine SMS sign-in for an Indian mobile counts ──

def _sms_claims(**overrides):
    claims = {
        "sub": "phone-user",
        "phone_number": "+919876543210",
        "auth_time": int(time.time()) - 30,
        "firebase": {"sign_in_provider": "phone", "identities": {"phone": ["+919876543210"]}},
    }
    claims.update(overrides)
    return claims


def test_a_fresh_sms_sign_in_gives_the_number(monkeypatch):
    monkeypatch.setattr(subscriptions, "verify_firebase_token", lambda token: _sms_claims())
    assert subscriptions._verified_free_day_phone("token") == "+919876543210"


def _not_genuine(_token):
    raise ValueError("Invalid Firebase token")


@pytest.mark.parametrize("token,claims", [
    ("", None),                                                                   # nothing sent
    ("x" * 5000, None),                                                           # absurd size
    ("token", _not_genuine),                                                      # bad signature, wrong project, expired
    ("token", _sms_claims(firebase={"sign_in_provider": "google.com"})),          # a Google sign-in, not an SMS one
    ("token", _sms_claims(firebase={"sign_in_provider": "custom"})),
    ("token", _sms_claims(phone_number="+15555550100")),                          # not an Indian number
    ("token", _sms_claims(phone_number="+915876543210")),                         # not a mobile number
    ("token", _sms_claims(phone_number=None)),
    ("token", _sms_claims(auth_time=int(time.time()) - 16 * 60)),                 # SMS checked too long ago
    ("token", _sms_claims(auth_time=int(time.time()) + 600)),                     # time from the future
    ("token", _sms_claims(auth_time="soon")),
])
def test_anything_but_a_fresh_indian_sms_sign_in_is_refused(monkeypatch, token, claims):
    if callable(claims):
        monkeypatch.setattr(subscriptions, "verify_firebase_token", claims)
    else:
        monkeypatch.setattr(subscriptions, "verify_firebase_token", lambda _t: claims)
    with pytest.raises(HTTPException) as exc_info:
        subscriptions._verified_free_day_phone(token)
    assert exc_info.value.status_code == 400
    assert exc_info.value.detail["code"] == "phone_check_failed"
