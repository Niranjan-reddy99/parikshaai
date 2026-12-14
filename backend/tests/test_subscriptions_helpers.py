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
    {"plan": "pro", "status": "cancelled"},                        # had a plan before
    {"plan": "yearly", "plan_expires_at": "2020-01-01T00:00:00+00:00"},  # paid plan just ran out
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
    assert subs_db.rpc_calls == [("start_free_premium_day", {"p_uid": "u1"})]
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


@pytest.mark.parametrize("code", ["used", "already_premium"])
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


# ── How long a Premium answer is reused ──────────────────────────────────────

def _cached_for(subs_db, monkeypatch, result: dict) -> float:
    monkeypatch.setattr(subscriptions, "_get_subscription", lambda uid: result)
    monkeypatch.setattr(subscriptions.time, "time", lambda: 1_000_000.0)
    subscriptions._get_subscription_cached("u1")
    return subscriptions._subscription_cache["u1"][0] - 1_000_000.0


def test_a_not_premium_answer_is_reused_for_one_minute(subs_db, monkeypatch):
    assert _cached_for(subs_db, monkeypatch, {"is_premium": False}) == 60


def test_a_premium_answer_is_never_reused_past_the_plan_end(subs_db, monkeypatch):
    ends = datetime.fromtimestamp(1_000_000.0 + 90, tz=timezone.utc).isoformat()
    assert _cached_for(subs_db, monkeypatch, {"is_premium": True, "plan_expires_at": ends}) == 90


def test_a_long_premium_plan_is_reused_for_five_minutes(subs_db, monkeypatch):
    ends = datetime.fromtimestamp(1_000_000.0 + 86_400, tz=timezone.utc).isoformat()
    assert _cached_for(subs_db, monkeypatch, {"is_premium": True, "plan_expires_at": ends}) == 300
    assert _cached_for(subs_db, monkeypatch, {"is_premium": True, "plan_expires_at": None}) == 300


def test_a_cached_answer_is_read_again_once_it_runs_out(subs_db, monkeypatch):
    calls: list[str] = []
    monkeypatch.setattr(subscriptions, "_get_subscription", lambda uid: calls.append(uid) or {"is_premium": False})
    clock = {"now": 1_000_000.0}
    monkeypatch.setattr(subscriptions.time, "time", lambda: clock["now"])
    subscriptions._get_subscription_cached("u1")
    clock["now"] += 59
    subscriptions._get_subscription_cached("u1")
    assert calls == ["u1"]
    clock["now"] += 2
    subscriptions._get_subscription_cached("u1")
    assert calls == ["u1", "u1"]
