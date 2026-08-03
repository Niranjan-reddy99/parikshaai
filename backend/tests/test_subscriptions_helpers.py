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
