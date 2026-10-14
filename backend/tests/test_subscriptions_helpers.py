"""Unit tests for backend/subscriptions.py — plan normalization + exam paywall gating."""
import pytest
from fastapi import HTTPException

import subscriptions
from tests.conftest import ExecuteResult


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


def test_membership_database_failure_is_not_cached_as_free(monkeypatch, fake_db):
    monkeypatch.setattr(subscriptions, 'supabase', fake_db)
    monkeypatch.setattr(subscriptions, '_subscription_cache', {})
    fake_db.queue(RuntimeError('database offline'))
    with pytest.raises(HTTPException) as error:
        subscriptions._get_subscription_cached('paying-user')
    assert error.value.status_code == 503
    assert 'paying-user' not in subscriptions._subscription_cache
    fake_db.queue(ExecuteResult(data=[{'plan': 'yearly', 'status': 'active', 'plan_expires_at': '2099-01-01T00:00:00Z'}]))
    assert subscriptions._get_subscription_cached('paying-user')['is_premium']


def test_membership_read_never_writes_an_expiration(monkeypatch, fake_db):
    monkeypatch.setattr(subscriptions, 'supabase', fake_db)
    fake_db.queue(ExecuteResult(data=[{'plan': 'yearly', 'status': 'active', 'plan_expires_at': '2020-01-01T00:00:00Z'}]))
    from unittest.mock import Mock
    chain = fake_db.table('user_subscriptions')
    chain.update = Mock(return_value=chain)
    monkeypatch.setattr(fake_db, 'table', lambda _: chain)
    result = subscriptions._get_subscription('paying-user')
    chain.update.assert_not_called()
    assert not result['is_premium'] and result['status'] == 'expired'
    # Any update query would fail (no queued write). Assert no write was attempted.
    assert not fake_db._queue


def test_legacy_paid_plans_remain_premium(monkeypatch, fake_db):
    monkeypatch.setattr(subscriptions, 'supabase', fake_db)
    for plan in ['pro', 'basic', 'elite', 'yearly', 'half_yearly']:
        fake_db.queue(ExecuteResult(data=[{'plan': plan, 'status': 'active', 'plan_expires_at': '2099-01-01T00:00:00Z'}]))
        assert subscriptions._get_subscription('paying-user')['is_premium']


def test_mapping_failure_does_not_make_legacy_paying_user_free(monkeypatch, fake_db):
    monkeypatch.setattr(subscriptions, 'supabase', fake_db)
    fake_db.queue(RuntimeError('mapping unavailable'))
    with pytest.raises(HTTPException) as error:
        subscriptions._get_subscription('12345678-1234-1234-1234-123456789012')
    assert error.value.status_code == 503


def test_payment_invalidation_removes_both_account_identity_caches(monkeypatch):
    monkeypatch.setattr(subscriptions, '_subscription_cache', {'legacy': (0, {}), 'login': (0, {})})
    monkeypatch.setattr(subscriptions, '_subscription_aliases', {'login': 'legacy'})
    subscriptions._invalidate_subscription_cache('legacy')
    assert not subscriptions._subscription_cache


def test_in_flight_read_cannot_refill_cache_after_renewal(monkeypatch):
    monkeypatch.setattr(subscriptions, '_subscription_cache', {})
    def old_read(uid):
        subscriptions._invalidate_subscription_cache(uid)
        return {'is_premium': False}
    monkeypatch.setattr(subscriptions, '_get_subscription', old_read)
    subscriptions._get_subscription_cached('paying-user')
    assert 'paying-user' not in subscriptions._subscription_cache


def test_explicit_refresh_bypasses_old_membership_cache(monkeypatch):
    import time
    monkeypatch.setattr(subscriptions, '_subscription_cache', {'paying-user': (time.time(), {'is_premium': False})})
    monkeypatch.setattr(subscriptions, '_get_subscription', lambda _: {'is_premium': True})
    assert subscriptions._get_subscription_cached('paying-user', force_refresh=True)['is_premium']


def test_cached_premium_is_rechecked_at_its_actual_expiry(monkeypatch):
    import time
    monkeypatch.setattr(subscriptions, '_subscription_cache', {'paying-user': (time.time(), {'is_premium': True, 'plan_expires_at': '2020-01-01T00:00:00Z'})})
    monkeypatch.setattr(subscriptions, '_get_subscription', lambda _: {'is_premium': False, 'status': 'expired'})
    assert not subscriptions._get_subscription_cached('paying-user')['is_premium']
