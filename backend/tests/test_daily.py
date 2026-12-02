"""Tests for the Daily 10 router (routers/daily.py) and its premium-gating exception."""
from datetime import date, timedelta

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

from tests.conftest import ExecuteResult
from routers import daily as router_mod
from routers import public as public_mod


QUESTION_FIELDS = {
    "question_text": "Q?", "option_a": "a", "option_b": "b", "option_c": "c", "option_d": "d",
    "correct_answer": "A", "correct_answers": None, "answer_status": "verified",
    "subject": "Polity", "topic": "T", "exam_name": "APPSC GROUP 1 PRELIMS", "exam_year": 2024,
}


def _q(qid: str, **overrides) -> dict:
    return {"id": qid, **QUESTION_FIELDS, **overrides}


@pytest.fixture
def app():
    fastapi_app = FastAPI()
    fastapi_app.include_router(router_mod.router)
    return fastapi_app


@pytest.fixture
def client(app):
    return TestClient(app)


@pytest.fixture(autouse=True)
def _isolate_question_helpers(monkeypatch):
    # Keep the route off the real schema/catalog helpers, which would query the DB.
    monkeypatch.setattr(router_mod, "_question_supported_columns", lambda: set(QUESTION_FIELDS) | {"id"})
    monkeypatch.setattr(router_mod, "_question_select_clause", lambda cols, supported=None: ",".join(cols))
    monkeypatch.setattr(router_mod, "_apply_public_question_filter", lambda query, supported=None: query)
    monkeypatch.setattr(router_mod, "_public_include_all_questions", lambda: True)
    monkeypatch.setattr(router_mod, "_row_matches_selected_papers", lambda row, ids: True)
    monkeypatch.setattr(router_mod, "_sanitize_public_question_row", lambda row: dict(row))


def _authed(app, uid="student-1"):
    user = {"uid": uid, "auth_provider": "firebase"}
    app.dependency_overrides[router_mod.get_current_user] = lambda: user
    return user


# ── Pure helpers ──────────────────────────────────────────────────────────────

def test_current_streak_counts_back_from_today():
    today = date(2026, 12, 2)
    activity = {"2026-12-02": 3, "2026-12-01": 1, "2026-11-30": 2, "2026-11-28": 5}
    assert router_mod.compute_current_streak(activity, today) == 3


def test_current_streak_still_alive_when_only_yesterday_practised():
    today = date(2026, 12, 2)
    assert router_mod.compute_current_streak({"2026-12-01": 1, "2026-11-30": 1}, today) == 2


def test_current_streak_resets_after_a_missed_day_and_ignores_bad_keys():
    today = date(2026, 12, 2)
    assert router_mod.compute_current_streak({"2026-11-29": 4}, today) == 0
    assert router_mod.compute_current_streak({"not-a-date": 1, "2026-12-02": 0}, today) == 0
    assert router_mod.compute_current_streak(None, today) == 0


def test_interleave_spreads_revision_questions_through_the_set():
    order = router_mod._interleave([f"n{i}" for i in range(7)], ["r0", "r1", "r2"])
    assert len(order) == 10
    assert [order.index(r) for r in ("r0", "r1", "r2")] == [2, 5, 8]


def test_ist_today_uses_indian_date():
    from datetime import datetime, timezone
    late_utc_evening = datetime(2026, 12, 1, 19, 0, tzinfo=timezone.utc)  # 00:30 IST on 2 Dec
    assert router_mod.ist_today(late_utc_evening) == date(2026, 12, 2)


# ── GET /daily/today ──────────────────────────────────────────────────────────

def test_today_returns_saved_set_without_answers(app, client, monkeypatch, fake_db):
    _authed(app)
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    today = router_mod.ist_today()
    fake_db.queue_for("daily_sets", ExecuteResult(data=[{
        "id": "set-1", "commission": "APPSC", "question_ids": ["q1", "q2"],
        "revision_ids": ["q2"], "completed_at": None,
    }]))
    fake_db.queue_for("user_attempts", ExecuteResult(data=[{"question_id": "q1"}]))
    fake_db.queue_for("questions", ExecuteResult(data=[_q("q2"), _q("q1")]))
    fake_db.queue_for("user_stats_cache", ExecuteResult(data=[{
        "daily_activity": {today.isoformat(): 4, (today - timedelta(days=1)).isoformat(): 2},
    }]))

    resp = client.get("/daily/today", params={"commission": "appsc"})

    assert resp.status_code == 200
    body = resp.json()
    assert [q["id"] for q in body["questions"]] == ["q1", "q2"]
    assert all("correct_answer" not in q and "correct_answers" not in q for q in body["questions"])
    assert [q["is_revision"] for q in body["questions"]] == [False, True]
    assert body["answered_ids"] == ["q1"]
    assert body["completed"] is False
    assert body["streak"] == 2
    assert body["commission"] == "APPSC"


def test_today_builds_a_new_ten_question_set(app, client, monkeypatch, fake_db):
    _authed(app)
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    pool = [_q(f"q{i}") for i in range(12)]
    fake_db.queue_for("daily_sets", ExecuteResult(data=[]))           # no set yet today
    fake_db.queue_for("user_attempts",
                      ExecuteResult(data=[]),                         # no recent mistakes
                      ExecuteResult(data=[]))                         # nothing attempted recently
    fake_db.queue_for("questions",
                      ExecuteResult(data=[{"id": "q0"}], count=12),   # board size
                      *[ExecuteResult(data=list(pool)) for _ in range(router_mod.MAX_WINDOWS)])
    fake_db.queue_for("daily_sets", ExecuteResult(data=[]))         # the upsert
    fake_db.queue_for("user_stats_cache", ExecuteResult(data=[]))

    resp = client.get("/daily/today", params={"commission": "APPSC"})

    assert resp.status_code == 200
    body = resp.json()
    ids = [q["id"] for q in body["questions"]]
    assert body["size"] == router_mod.DAILY_SIZE == len(ids) == len(set(ids))
    assert all("correct_answer" not in q for q in body["questions"])
    assert body["answered_ids"] == [] and body["completed"] is False


def test_today_rejects_unknown_board(app, client):
    _authed(app)
    resp = client.get("/daily/today", params={"commission": "app sc!"})
    assert resp.status_code == 400


def test_today_404_when_board_has_no_questions(app, client, monkeypatch, fake_db):
    _authed(app)
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    fake_db.queue_for("daily_sets", ExecuteResult(data=[]))
    fake_db.queue_for("user_attempts", ExecuteResult(data=[]), ExecuteResult(data=[]))
    fake_db.queue_for("questions", ExecuteResult(data=[], count=0), ExecuteResult(data=[], count=0))
    resp = client.get("/daily/today", params={"commission": "UPSC"})
    assert resp.status_code == 404


# ── POST /daily/complete ──────────────────────────────────────────────────────

def test_complete_marks_done_when_every_question_answered(app, client, monkeypatch, fake_db):
    _authed(app)
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    fake_db.queue_for("daily_sets",
                      ExecuteResult(data=[{"id": "set-1", "question_ids": ["q1", "q2"], "completed_at": None}]),
                      ExecuteResult(data=[{"id": "set-1"}]))  # the completed_at update
    fake_db.queue_for("user_attempts", ExecuteResult(data=[{"question_id": "q1"}, {"question_id": "q2"}]))
    fake_db.queue_for("user_stats_cache", ExecuteResult(data=[{"daily_activity": {router_mod.ist_today().isoformat(): 2}}]))

    resp = client.post("/daily/complete")

    assert resp.status_code == 200
    assert resp.json() == {"completed": True, "remaining": 0, "streak": 1}


def test_complete_reports_remaining_questions(app, client, monkeypatch, fake_db):
    _authed(app)
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    fake_db.queue_for("daily_sets", ExecuteResult(data=[{"id": "set-1", "question_ids": ["q1", "q2", "q3"], "completed_at": None}]))
    fake_db.queue_for("user_attempts", ExecuteResult(data=[{"question_id": "q1"}]))
    fake_db.queue_for("user_stats_cache", ExecuteResult(data=[]))

    resp = client.post("/daily/complete")

    assert resp.json() == {"completed": False, "remaining": 2, "streak": 0}


def test_complete_404_without_a_set(app, client, monkeypatch, fake_db):
    _authed(app)
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    fake_db.queue_for("daily_sets", ExecuteResult(data=[]))
    assert client.post("/daily/complete").status_code == 404


# ── Premium gating exception ─────────────────────────────────────────────────

def test_question_in_recent_daily_set(monkeypatch, fake_db):
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    user = {"uid": "student-1", "auth_provider": "firebase"}
    fake_db.queue_for("daily_sets", ExecuteResult(data=[{"id": "set-1"}]), ExecuteResult(data=[]))
    assert router_mod.question_in_recent_daily_set(user, "q1") is True
    assert router_mod.question_in_recent_daily_set(user, "q9") is False
    fake_db.queue_for("daily_sets", RuntimeError("db down"))
    assert router_mod.question_in_recent_daily_set(user, "q1") is False


def test_gating_allows_daily_question_but_not_others(monkeypatch):
    def _deny(*_args, **_kwargs):
        raise HTTPException(403, "Premium required")

    monkeypatch.setattr(public_mod, "_require_exam_access", _deny)
    monkeypatch.setattr(public_mod, "question_in_recent_daily_set", lambda user, qid: qid == "daily-q")
    user = {"uid": "student-1"}

    public_mod._require_exam_access_or_daily(user, "APPSC GROUP 1", 2024, "daily-q")  # allowed
    with pytest.raises(HTTPException) as exc:
        public_mod._require_exam_access_or_daily(user, "APPSC GROUP 1", 2024, "other-q")
    assert exc.value.status_code == 403


def test_gating_passes_through_non_premium_errors(monkeypatch):
    def _unauthorised(*_args, **_kwargs):
        raise HTTPException(401, "Sign in")

    monkeypatch.setattr(public_mod, "_require_exam_access", _unauthorised)
    monkeypatch.setattr(public_mod, "question_in_recent_daily_set", lambda user, qid: True)
    with pytest.raises(HTTPException) as exc:
        public_mod._require_exam_access_or_daily({"uid": "s"}, "X", 2024, "daily-q")
    assert exc.value.status_code == 401
