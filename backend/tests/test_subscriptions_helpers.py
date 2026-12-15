"""Unit tests for backend/subscriptions.py — plan normalization + exam paywall gating."""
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


# ── _activate_premium_subscription: days add up ──────────────────────────────

def _activation_db(monkeypatch, fake_db, current_rows):
    import subscriptions as subs
    from tests.conftest import ExecuteResult
    fake_db.queue(ExecuteResult(data=current_rows), ExecuteResult(data=[{"firebase_uid": "u1"}]))
    monkeypatch.setattr(subs, "supabase", fake_db)
    return subs


def test_activation_adds_days_to_premium_that_is_still_running(monkeypatch, fake_db):
    from datetime import datetime, timedelta, timezone
    end = datetime.now(timezone.utc) + timedelta(days=30)
    subs = _activation_db(monkeypatch, fake_db, [{"status": "active", "plan_expires_at": end.isoformat()}])
    expires = datetime.fromisoformat(subs._activate_premium_subscription("u1", "yearly"))
    assert abs((expires - (end + timedelta(days=365))).total_seconds()) < 5


def test_activation_counts_from_today_when_premium_has_ended(monkeypatch, fake_db):
    from datetime import datetime, timedelta, timezone
    ended = datetime.now(timezone.utc) - timedelta(days=3)
    subs = _activation_db(monkeypatch, fake_db, [{"status": "active", "plan_expires_at": ended.isoformat()}])
    expires = datetime.fromisoformat(subs._activate_premium_subscription("u1", "half_yearly"))
    expected = datetime.now(timezone.utc) + timedelta(days=182)
    assert abs((expires - expected).total_seconds()) < 5


def test_activation_counts_from_today_when_reading_current_premium_fails(monkeypatch, fake_db):
    import subscriptions as subs
    from datetime import datetime, timedelta, timezone
    from tests.conftest import ExecuteResult
    fake_db.queue(RuntimeError("db down"), ExecuteResult(data=[{"firebase_uid": "u1"}]))
    monkeypatch.setattr(subs, "supabase", fake_db)
    expires = datetime.fromisoformat(subs._activate_premium_subscription("u1", "yearly"))
    expected = datetime.now(timezone.utc) + timedelta(days=365)
    assert abs((expires - expected).total_seconds()) < 5
