"""
Tests for routers/engagement.py — leaderboard, attempts, stats, SRS, bookmarks.

Note: _leaderboard_start_dt, _coerce_attempted_at, and _compute_attempt_streak
are defined in engagement.py but never called anywhere in the file (grep
confirms — get_leaderboard computes period_start inline instead of calling
_leaderboard_start_dt, and nothing references the other two). They're dead
code carried over from the main.py split, not something this test suite
should pin down as if it were live behavior.
"""
import time
from datetime import date, timedelta

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from tests.conftest import ExecuteResult
from routers import engagement as router_mod


@pytest.fixture
def app():
    fastapi_app = FastAPI()
    fastapi_app.include_router(router_mod.router)
    return fastapi_app


@pytest.fixture
def client(app):
    return TestClient(app)


def _authed(app, uid="test-uid-123", auth_provider="firebase", **extra):
    user = {"uid": uid, "auth_provider": auth_provider, **extra}
    app.dependency_overrides[router_mod.get_current_user] = lambda: user
    return user


def _anonymous(app):
    """Simulates get_leaderboard/sync_user_profile's own defensive
    `if not uid: raise 401` branch — those two routes use user.get("uid")
    and check it explicitly."""
    app.dependency_overrides[router_mod.get_current_user] = lambda: {}


def _no_token(app):
    """Simulates a real missing/invalid Authorization header. The real
    get_current_user dependency raises 401 itself and never returns a dict
    without "uid" — most routes below read user["uid"] directly (no .get
    fallback) and rely entirely on that dependency-level guarantee, so
    overriding with `lambda: {}` would hit a KeyError that can never happen
    in production. Raise the same way the real dependency does instead."""
    from fastapi import HTTPException

    def _raise():
        raise HTTPException(status_code=401, detail="Missing Authorization header")

    app.dependency_overrides[router_mod.get_current_user] = _raise


@pytest.fixture(autouse=True)
def _reset_module_caches(monkeypatch):
    # These are plain module-level dicts mutated in place (not reassigned via
    # `global`), so each test gets a clean slate regardless of test order.
    monkeypatch.setattr(router_mod, "_leaderboard_cache", {})
    monkeypatch.setattr(router_mod, "_user_stats_cache", {})
    monkeypatch.setattr(router_mod, "_user_name_cache", {})
    monkeypatch.setattr(router_mod, "_user_photo_cache", {})


# ══════════════════════════════════════════════════════════
# Pure helpers
# ══════════════════════════════════════════════════════════

@pytest.mark.parametrize("name,expected", [
    ("UPSC CSE Prelims", "UPSC"),
    ("TSPSC Group 1", "TSPSC"),
    ("AP High Court Assistant", "APHC"),
    ("Andhra Pradesh High Court Notary", "APHC"),
    ("TS High Court Typist", "TSHC"),
    ("Some Random Exam", "SOME"),
    ("", "GENERAL"),
])
def test_parse_leaderboard_commission(name, expected):
    assert router_mod._parse_leaderboard_commission(name) == expected


def test_parse_leaderboard_scope_dedupes_uppercases_and_strips_blanks():
    assert router_mod._parse_leaderboard_scope("upsc, TSPSC ,,upsc") == ["UPSC", "TSPSC"]


def test_parse_leaderboard_scope_empty_input():
    assert router_mod._parse_leaderboard_scope(None) == []
    assert router_mod._parse_leaderboard_scope("") == []


@pytest.mark.parametrize("uid,expected", [
    ("abcdefgh", "Aspirant ABCD"),
    ("", "Aspirant USER"),
    (None, "Aspirant USER"),
])
def test_fallback_leaderboard_name(uid, expected):
    assert router_mod._fallback_leaderboard_name(uid) == expected


def test_compute_streak_empty_activity_is_zero():
    assert router_mod._compute_streak({}) == 0


def test_compute_streak_broken_when_last_active_before_yesterday():
    stale_day = (date.today() - timedelta(days=5)).isoformat()
    assert router_mod._compute_streak({stale_day: 3}) == 0


def test_compute_streak_counts_consecutive_days_from_today():
    today = date.today()
    activity = {
        today.isoformat(): 2,
        (today - timedelta(days=1)).isoformat(): 1,
        (today - timedelta(days=2)).isoformat(): 4,
        (today - timedelta(days=10)).isoformat(): 1,  # gap — must not extend the streak
    }
    assert router_mod._compute_streak(activity) == 3


def test_compute_streak_counts_from_yesterday_when_today_has_no_activity():
    today = date.today()
    activity = {
        (today - timedelta(days=1)).isoformat(): 1,
        (today - timedelta(days=2)).isoformat(): 1,
    }
    assert router_mod._compute_streak(activity) == 2


@pytest.mark.parametrize("interval,ease,reps,quality,expected", [
    (1, 2.5, 0, 5, (1, 2.6, 1)),
    (6, 2.5, 1, 4, (6, 2.5, 2)),
    (1, 2.5, 0, 2, (1, 2.3, 0)),
    (1, 1.4, 0, 2, (1, 1.3, 0)),   # ease floor clamps at 1.3
    (6, 2.6, 2, 5, (16, 2.7, 3)),  # third+ repetition scales interval by ease
])
def test_sm2_next(interval, ease, reps, quality, expected):
    new_interval, new_ease, new_reps = router_mod._sm2_next(interval, ease, reps, quality)
    assert new_interval == expected[0]
    assert new_ease == pytest.approx(expected[1])
    assert new_reps == expected[2]


# ══════════════════════════════════════════════════════════
# _resolve_leaderboard_names
# ══════════════════════════════════════════════════════════

def test_resolve_leaderboard_names_empty_input_returns_empty():
    assert router_mod._resolve_leaderboard_names([]) == {}


def test_resolve_leaderboard_names_uses_memory_cache_without_hitting_db(monkeypatch):
    monkeypatch.setattr(router_mod, "_user_name_cache", {"uid-1": (time.time(), "Cached Name")})
    names = router_mod._resolve_leaderboard_names(["uid-1"])
    assert names == {"uid-1": "Cached Name"}


def test_resolve_leaderboard_names_reads_db_when_not_cached(monkeypatch, fake_db):
    fake_db.queue(ExecuteResult(data=[{"firebase_uid": "uid-1", "display_name": "DB Name"}]))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    names = router_mod._resolve_leaderboard_names(["uid-1"])
    assert names == {"uid-1": "DB Name"}
    # Note: a name resolved straight from user_profiles is NOT written into
    # _user_name_cache — only the step-3 Firebase-fallback branch populates
    # the memory cache. A DB hit removes the uid from missing_ids before that
    # branch runs, so the same lookup re-queries the DB on every future call
    # within the cache TTL. Confirmed by reading _resolve_leaderboard_names,
    # not assumed.
    assert "uid-1" not in router_mod._user_name_cache


def test_resolve_leaderboard_names_ignores_db_name_literally_aspirant(monkeypatch, fake_db):
    # A row with display_name == "aspirant" is treated as unset -> falls through
    # to the Firebase lookup / synthetic fallback name.
    fake_db.queue(ExecuteResult(data=[{"firebase_uid": "uid-1", "display_name": "Aspirant"}]))
    monkeypatch.setattr(router_mod, "supabase", fake_db)

    # `from firebase_admin import auth as firebase_auth` inside the function
    # resolves to the real, already-imported firebase_admin.auth submodule
    # (its attribute is cached on the firebase_admin package at config.py's
    # import time), so sys.modules injection would be silently bypassed —
    # patch the real submodule's function directly instead.
    import firebase_admin.auth as real_fb_auth

    def _boom(identifiers):
        raise RuntimeError("firebase down in test")

    monkeypatch.setattr(real_fb_auth, "get_users", _boom)
    names = router_mod._resolve_leaderboard_names(["uid-1"])
    assert names["uid-1"] == router_mod._fallback_leaderboard_name("uid-1")


def test_resolve_leaderboard_names_falls_back_when_db_and_firebase_both_fail(monkeypatch, fake_db):
    fake_db.queue(RuntimeError("db down"))
    monkeypatch.setattr(router_mod, "supabase", fake_db)

    import firebase_admin.auth as real_fb_auth

    def _boom(identifiers):
        raise RuntimeError("firebase down")

    monkeypatch.setattr(real_fb_auth, "get_users", _boom)
    names = router_mod._resolve_leaderboard_names(["uid-missing"])
    assert names["uid-missing"] == router_mod._fallback_leaderboard_name("uid-missing")


# ══════════════════════════════════════════════════════════
# GET /leaderboard
# ══════════════════════════════════════════════════════════

def test_get_leaderboard_requires_auth(app, client):
    _anonymous(app)
    resp = client.get("/leaderboard")
    assert resp.status_code == 401


def test_get_leaderboard_rejects_invalid_time_filter(app, client):
    _authed(app)
    resp = client.get("/leaderboard", params={"time_filter": "yearly"})
    assert resp.status_code == 400


def test_get_leaderboard_uses_fallback_mode_when_rpc_fails(app, client, monkeypatch, fake_db):
    _authed(app, uid="uid-1", name="Test User")
    fake_db.queue(RuntimeError("rpc unavailable"))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.get("/leaderboard")
    assert resp.status_code == 200
    body = resp.json()
    assert body["warning"] == "Leaderboard is temporarily using fallback mode."
    assert body["my_entry"]["name"] == "Test User"
    assert body["my_entry"]["is_me"] is True


def test_get_leaderboard_success_user_already_in_top_results(app, client, monkeypatch, fake_db):
    _authed(app, uid="uid-top")
    top_row = {
        "firebase_uid": "uid-top", "rank": 1, "score": 100,
        "attempted_count": 10, "correct_count": 9, "last_attempt_at": "2024-01-01T00:00:00Z",
    }
    fake_db.queue(
        ExecuteResult(data=[top_row]),  # get_leaderboard_data
        ExecuteResult(data=1),          # get_leaderboard_count
    )
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    monkeypatch.setattr(router_mod, "_resolve_leaderboard_names", lambda ids: {"uid-top": "Top User"})
    resp = client.get("/leaderboard")
    assert resp.status_code == 200
    body = resp.json()
    assert body["my_rank"] == 1
    assert body["my_entry"]["uid"] == "uid-top"
    assert body["my_entry"]["is_me"] is True
    assert body["entries"][0]["name"] == "Top User"


def test_get_leaderboard_queries_separate_rank_when_user_not_in_top(app, client, monkeypatch, fake_db):
    _authed(app, uid="uid-lower")
    other_row = {
        "firebase_uid": "someone-else", "rank": 1, "score": 200,
        "attempted_count": 5, "correct_count": 5, "last_attempt_at": None,
    }
    my_rank_row = {
        "firebase_uid": "uid-lower", "rank": 42, "score": 10,
        "attempted_count": 2, "correct_count": 1, "last_attempt_at": None,
    }
    fake_db.queue(
        ExecuteResult(data=[other_row]),      # get_leaderboard_data
        ExecuteResult(data=1),                # get_leaderboard_count
        ExecuteResult(data=[my_rank_row]),    # get_user_leaderboard_rank
    )
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    monkeypatch.setattr(router_mod, "_resolve_leaderboard_names", lambda ids: {})
    resp = client.get("/leaderboard")
    assert resp.status_code == 200
    body = resp.json()
    assert body["my_rank"] == 42
    assert body["my_entry"]["uid"] == "uid-lower"


def test_get_leaderboard_creates_blank_entry_when_user_has_no_stats(app, client, monkeypatch, fake_db):
    _authed(app, uid="uid-new", name="Fresh User")
    fake_db.queue(
        ExecuteResult(data=[]),   # get_leaderboard_data — nobody yet
        ExecuteResult(data=0),    # get_leaderboard_count
        ExecuteResult(data=[]),   # get_user_leaderboard_rank — no row for this user either
    )
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    monkeypatch.setattr(router_mod, "_resolve_leaderboard_names", lambda ids: {})
    resp = client.get("/leaderboard")
    assert resp.status_code == 200
    body = resp.json()
    assert body["my_entry"]["name"] == "Fresh User"
    assert body["my_entry"]["attempted_count"] == 0
    assert body["my_rank"] == 1  # total_aspirants(0) + 1


# ══════════════════════════════════════════════════════════
# POST /me/profile-sync
# ══════════════════════════════════════════════════════════

def test_sync_profile_requires_auth(app, client):
    _anonymous(app)
    resp = client.post("/me/profile-sync", json={})
    assert resp.status_code == 401


def test_sync_profile_queues_and_writes_in_background(app, client, monkeypatch, fake_db):
    _authed(app, uid="uid-1", email="person@example.com", name="Person Name")
    fake_db.queue(ExecuteResult(data=[{"firebase_uid": "uid-1"}]))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.post("/me/profile-sync", json={"display_name": "Person Name"})
    assert resp.status_code == 202
    assert resp.json() == {"status": "queued", "display_name": "Person Name"}


def test_sync_profile_derives_name_from_email_when_display_name_is_aspirant(app, client, monkeypatch, fake_db):
    _authed(app, uid="uid-1", email="janedoe@example.com")
    fake_db.queue(ExecuteResult(data=[{"firebase_uid": "uid-1"}]))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.post("/me/profile-sync", json={"display_name": "aspirant"})
    assert resp.status_code == 202
    assert resp.json()["display_name"] == "janedoe"


# ══════════════════════════════════════════════════════════
# POST /attempt
# ══════════════════════════════════════════════════════════

ATTEMPT_BODY = {
    "question_id": "q1",
    "selected_answer": "A",
    "is_correct": True,  # client claim — server recomputes and must not trust this
    "time_taken_seconds": 12,
    "exam_name": "UPSC CSE",
    "subject": "Polity",
}


def test_record_attempt_requires_auth(app, client):
    _no_token(app)
    resp = client.post("/attempt", json=ATTEMPT_BODY)
    assert resp.status_code == 401


def test_record_attempt_recomputes_correctness_server_side_single_answer(app, client, monkeypatch, fake_db):
    _authed(app, uid="uid-1")
    fake_db.queue(
        ExecuteResult(data=[{"correct_answer": "B", "correct_answers": None}]),  # questions lookup
        ExecuteResult(data=[{"id": "attempt-1"}]),                               # insert
    )
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.post("/attempt", json={**ATTEMPT_BODY, "selected_answer": "A", "is_correct": True})
    assert resp.status_code == 200
    body = resp.json()
    # Client claimed True, but the correct answer is B and the user picked A.
    assert body["isCorrect"] is False
    assert body["status"] == "recorded"


def test_record_attempt_multi_answer_question(app, client, monkeypatch, fake_db):
    _authed(app, uid="uid-1")
    fake_db.queue(
        ExecuteResult(data=[{"correct_answer": "A", "correct_answers": ["A", "C"]}]),
        ExecuteResult(data=[{"id": "attempt-2"}]),
    )
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.post("/attempt", json={**ATTEMPT_BODY, "selected_answer": "C"})
    assert resp.status_code == 200
    assert resp.json()["isCorrect"] is True


def test_record_attempt_question_not_found_fails_closed(app, client, monkeypatch, fake_db):
    _authed(app, uid="uid-1")
    fake_db.queue(
        ExecuteResult(data=[]),  # question missing
        ExecuteResult(data=[{"id": "attempt-3"}]),
    )
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.post("/attempt", json=ATTEMPT_BODY)
    assert resp.status_code == 200
    assert resp.json()["isCorrect"] is False


def test_record_attempt_duplicate_client_attempt_id_returns_existing(app, client, monkeypatch, fake_db):
    _authed(app, uid="uid-1")
    fake_db.queue(
        ExecuteResult(data=[{"correct_answer": "A", "correct_answers": None}]),
        RuntimeError("duplicate key value violates unique constraint (23505)"),
        ExecuteResult(data=[{"id": "existing-attempt-id"}]),
    )
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.post("/attempt", json={**ATTEMPT_BODY, "client_attempt_id": "client-abc"})
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "recorded"
    assert body["attemptId"] == "existing-attempt-id"


def test_record_attempt_generic_db_failure_defers_without_error(app, client, monkeypatch, fake_db):
    _authed(app, uid="uid-1")
    fake_db.queue(
        ExecuteResult(data=[{"correct_answer": "A", "correct_answers": None}]),
        RuntimeError("connection timeout"),
    )
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.post("/attempt", json=ATTEMPT_BODY)
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "deferred"
    assert body["attemptId"] is None
    assert body["warning"]


# ══════════════════════════════════════════════════════════
# POST /attempts/bulk
# ══════════════════════════════════════════════════════════

def test_record_attempts_bulk_empty_list_short_circuits(app, client):
    _authed(app)
    resp = client.post("/attempts/bulk", json={"attempts": []})
    assert resp.status_code == 200
    assert resp.json() == {"inserted": 0}


def test_record_attempts_bulk_success(app, client, monkeypatch, fake_db):
    _authed(app, uid="uid-1")
    fake_db.queue(
        ExecuteResult(data=[{"id": "q1", "correct_answer": "A", "correct_answers": None}]),  # batch fetch
        ExecuteResult(data=None),  # insert (returning="minimal" -> no rows expected)
    )
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.post("/attempts/bulk", json={"attempts": [
        {**ATTEMPT_BODY, "question_id": "q1", "selected_answer": "A"},
    ]})
    assert resp.status_code == 200
    assert resp.json() == {"inserted": 1}


def test_record_attempts_bulk_falls_back_to_upsert_on_duplicate(app, client, monkeypatch, fake_db):
    _authed(app, uid="uid-1")
    fake_db.queue(
        ExecuteResult(data=[]),  # batch fetch — no matches, trust client is_correct
        RuntimeError("duplicate key value violates unique constraint 23505"),
        ExecuteResult(data=None),  # upsert fallback succeeds
    )
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.post("/attempts/bulk", json={"attempts": [
        {**ATTEMPT_BODY, "question_id": "q1", "client_attempt_id": "c1"},
    ]})
    assert resp.status_code == 200
    assert resp.json() == {"inserted": 1}


# ══════════════════════════════════════════════════════════
# GET /user/stats
# ══════════════════════════════════════════════════════════

def test_get_user_stats_requires_auth(app, client):
    _no_token(app)
    resp = client.get("/user/stats")
    assert resp.status_code == 401


def test_get_user_stats_returns_cached_value_without_hitting_db(app, client, monkeypatch):
    user = _authed(app, uid="uid-cached")
    cached_payload = {"bySubject": {}, "streak": 3, "lastActiveDate": "2024-01-01",
                       "xp": 50, "totalAnswered": 5, "dailyActivity": {}, "recentAttempts": []}
    monkeypatch.setattr(router_mod, "_user_stats_cache", {"uid-cached": (time.time(), cached_payload)})
    # No fake_db configured at all — if the route hit the DB it would raise
    # AssertionError from the empty FakeSupabaseClient queue.
    resp = client.get("/user/stats")
    assert resp.status_code == 200
    assert resp.json() == cached_payload


def test_get_user_stats_fetches_fresh_when_not_cached(app, client, monkeypatch, fake_db):
    _authed(app, uid="uid-1")
    cache_row = {
        "streak": 0, "xp": 20, "last_active": "2024-01-02", "total_answered": 4,
        "by_subject": {"Polity": {"correct": 3, "total": 4}},
        "daily_activity": {date.today().isoformat(): 1},
    }
    attempt_row = {
        "is_correct": True, "time_taken_s": 75, "subject": "Polity", "topic": "T1",
        "subtopic": None, "pattern_tag": None, "attempted_at": "2024-01-02T00:00:00Z",
        "questions": {"question_text": "What is the capital of India?"},
    }
    fake_db.queue(
        ExecuteResult(data=cache_row),
        ExecuteResult(data=[attempt_row]),
    )
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.get("/user/stats")
    assert resp.status_code == 200
    body = resp.json()
    assert body["xp"] == 20
    assert body["totalAnswered"] == 4
    assert body["streak"] == 1  # recomputed server-side from daily_activity, not trusted from cache_row
    assert body["recentAttempts"][0]["time"] == "1m 15s"
    assert body["recentAttempts"][0]["q"].startswith("What is the capital")


# ══════════════════════════════════════════════════════════
# GET /user/weakness-report
# ══════════════════════════════════════════════════════════

def test_get_weakness_report_requires_auth(app, client):
    _no_token(app)
    resp = client.get("/user/weakness-report")
    assert resp.status_code == 401


def test_get_weakness_report_ranks_weakest_first_and_filters_low_sample_size(app, client, monkeypatch, fake_db):
    _authed(app, uid="uid-1")
    rows = (
        [{"question_id": "q1", "subject": "Polity", "topic": "T1", "subtopic": "", "pattern_tag": "trap-a", "is_correct": False}] * 3
        + [{"question_id": "q2", "subject": "History", "topic": "T2", "subtopic": "", "pattern_tag": "trap-b", "is_correct": True}] * 3
    )
    fake_db.queue(ExecuteResult(data=rows))  # attempts_q — all rows already have pattern_tag, no tag-resolution query needed
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.get("/user/weakness-report")
    assert resp.status_code == 200
    body = resp.json()
    assert body["weaknesses"][0]["subject"] == "Polity"
    assert body["weaknesses"][0]["accuracy"] == 0.0
    assert body["weaknesses"][1]["subject"] == "History"
    assert body["weaknesses"][1]["accuracy"] == 100.0


def test_get_weakness_report_resolves_missing_pattern_tags_from_questions(app, client, monkeypatch, fake_db):
    _authed(app, uid="uid-1")
    rows = [
        {"question_id": "q1", "subject": "Polity", "topic": "T1", "subtopic": "", "pattern_tag": None, "is_correct": True},
        {"question_id": "q1", "subject": "Polity", "topic": "T1", "subtopic": "", "pattern_tag": None, "is_correct": False},
    ]
    fake_db.queue(
        ExecuteResult(data=rows),
        ExecuteResult(data=[{"id": "q1", "pattern_tag": "resolved-trap"}]),
    )
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.get("/user/weakness-report")
    assert resp.status_code == 200
    body = resp.json()
    assert body["pattern_weaknesses"][0]["pattern_tag"] == "resolved-trap"


def test_get_weakness_report_returns_empty_when_db_fails(app, client, monkeypatch, fake_db):
    _authed(app, uid="uid-1")
    fake_db.queue(RuntimeError("db down"))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.get("/user/weakness-report")
    assert resp.status_code == 200
    assert resp.json() == {"weaknesses": [], "topic_weaknesses": [], "pattern_weaknesses": []}


# ══════════════════════════════════════════════════════════
# GET /user/srs-queue
# ══════════════════════════════════════════════════════════

def test_get_srs_queue_requires_auth(app, client):
    _no_token(app)
    resp = client.get("/user/srs-queue")
    assert resp.status_code == 401


def test_get_srs_queue_empty(app, client, monkeypatch, fake_db):
    _authed(app, uid="uid-1")
    fake_db.queue(ExecuteResult(data=[]))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.get("/user/srs-queue")
    assert resp.status_code == 200
    assert resp.json() == {"due": [], "count": 0}


def test_get_srs_queue_returns_due_questions(app, client, monkeypatch, fake_db):
    _authed(app, uid="uid-1")
    fake_db.queue(
        ExecuteResult(data=[{"question_id": "q1", "due_date": "2024-01-01", "interval_days": 6, "ease_factor": 2.5, "repetitions": 2}]),
        ExecuteResult(data=[{"id": "q1", "question_text": "Q text", "subject": "Polity"}]),
    )
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.get("/user/srs-queue")
    assert resp.status_code == 200
    body = resp.json()
    assert body["count"] == 1
    assert body["due"][0]["srs_interval"] == 6
    assert body["due"][0]["srs_reps"] == 2


def test_get_srs_queue_returns_500_on_db_error(app, client, monkeypatch, fake_db):
    _authed(app, uid="uid-1")
    fake_db.queue(RuntimeError("db down"))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.get("/user/srs-queue")
    assert resp.status_code == 500


# ══════════════════════════════════════════════════════════
# POST /user/srs-review
# ══════════════════════════════════════════════════════════

def test_submit_srs_review_requires_auth(app, client):
    _no_token(app)
    resp = client.post("/user/srs-review", json={"question_id": "q1", "quality": 5})
    assert resp.status_code == 401


def test_submit_srs_review_first_time_uses_defaults(app, client, monkeypatch, fake_db):
    _authed(app, uid="uid-1")
    fake_db.queue(
        ExecuteResult(data=None),  # no existing srs row
        ExecuteResult(data=[{"id": "srs-1"}]),  # upsert
    )
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.post("/user/srs-review", json={"question_id": "q1", "quality": 5})
    assert resp.status_code == 200
    body = resp.json()
    assert body["interval_days"] == 1
    assert body["ease_factor"] == pytest.approx(2.6)
    assert body["next_due"] == (date.today() + timedelta(days=1)).isoformat()


def test_submit_srs_review_uses_existing_schedule(app, client, monkeypatch, fake_db):
    _authed(app, uid="uid-1")
    fake_db.queue(
        ExecuteResult(data={"interval_days": 6, "ease_factor": 2.5, "repetitions": 1}),
        ExecuteResult(data=[{"id": "srs-1"}]),
    )
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.post("/user/srs-review", json={"question_id": "q1", "quality": 4})
    assert resp.status_code == 200
    body = resp.json()
    assert body["interval_days"] == 6
    assert body["ease_factor"] == pytest.approx(2.5)


def test_submit_srs_review_returns_500_on_db_error(app, client, monkeypatch, fake_db):
    _authed(app, uid="uid-1")
    fake_db.queue(RuntimeError("db down"))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.post("/user/srs-review", json={"question_id": "q1", "quality": 5})
    assert resp.status_code == 500


# ══════════════════════════════════════════════════════════
# Bookmarks
# ══════════════════════════════════════════════════════════

def test_add_bookmark_requires_auth(app, client):
    _no_token(app)
    resp = client.post("/user/bookmark", json={"question_id": "q1"})
    assert resp.status_code == 401


def test_add_bookmark_success_under_free_limit(app, client, monkeypatch, fake_db):
    _authed(app, uid="uid-1")
    monkeypatch.setattr(router_mod, "_get_subscription_cached", lambda uid: {"is_premium": False})
    fake_db.queue(
        ExecuteResult(data=[]),                 # not already bookmarked
        ExecuteResult(data=[{"question_id": "q0"}] * 5),  # well under the 100 limit
        ExecuteResult(data=[{"question_id": "q1"}]),       # upsert
    )
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.post("/user/bookmark", json={"question_id": "q1"})
    assert resp.status_code == 200
    assert resp.json() == {"status": "bookmarked"}


def test_add_bookmark_rejects_when_free_limit_reached(app, client, monkeypatch, fake_db):
    _authed(app, uid="uid-1")
    monkeypatch.setattr(router_mod, "_get_subscription_cached", lambda uid: {"is_premium": False})
    fake_db.queue(
        ExecuteResult(data=[]),
        ExecuteResult(data=[{"question_id": f"q{i}"} for i in range(router_mod._FREE_BOOKMARK_LIMIT)]),
    )
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.post("/user/bookmark", json={"question_id": "q-over-limit"})
    assert resp.status_code == 403


def test_add_bookmark_premium_user_skips_limit_check(app, client, monkeypatch, fake_db):
    _authed(app, uid="uid-1")
    monkeypatch.setattr(router_mod, "_get_subscription_cached", lambda uid: {"is_premium": True})
    fake_db.queue(
        ExecuteResult(data=[]),                  # not already bookmarked
        ExecuteResult(data=[{"question_id": "q1"}]),  # upsert directly, no limit-check query
    )
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.post("/user/bookmark", json={"question_id": "q1"})
    assert resp.status_code == 200


def test_add_bookmark_already_bookmarked_skips_limit_check(app, client, monkeypatch, fake_db):
    _authed(app, uid="uid-1")
    monkeypatch.setattr(router_mod, "_get_subscription_cached", lambda uid: {"is_premium": False})
    fake_db.queue(
        ExecuteResult(data=[{"question_id": "q1"}]),  # already bookmarked
        ExecuteResult(data=[{"question_id": "q1"}]),  # upsert (idempotent re-bookmark)
    )
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.post("/user/bookmark", json={"question_id": "q1"})
    assert resp.status_code == 200


def test_remove_bookmark_requires_auth(app, client):
    _no_token(app)
    resp = client.delete("/user/bookmark/q1")
    assert resp.status_code == 401


def test_remove_bookmark_success(app, client, monkeypatch, fake_db):
    _authed(app, uid="uid-1")
    fake_db.queue(ExecuteResult(data=None))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.delete("/user/bookmark/q1")
    assert resp.status_code == 200
    assert resp.json() == {"status": "removed"}


def test_list_bookmarks_requires_auth(app, client):
    _no_token(app)
    resp = client.get("/user/bookmarks")
    assert resp.status_code == 401


def test_list_bookmarks_empty(app, client, monkeypatch, fake_db):
    _authed(app, uid="uid-1")
    fake_db.queue(ExecuteResult(data=[]))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.get("/user/bookmarks")
    assert resp.status_code == 200
    assert resp.json() == {"bookmarks": []}


def test_list_bookmarks_returns_question_details_with_notes(app, client, monkeypatch, fake_db):
    _authed(app, uid="uid-1")
    fake_db.queue(
        ExecuteResult(data=[{"question_id": "q1", "note": "revisit this", "created_at": "2024-01-01"}]),
        ExecuteResult(data=[{"id": "q1", "question_text": "Q?", "subject": "Polity"}]),
    )
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.get("/user/bookmarks")
    assert resp.status_code == 200
    body = resp.json()
    assert body["bookmarks"][0]["bookmark_note"] == "revisit this"
    assert body["bookmarks"][0]["question_text"] == "Q?"


def test_duplicate_attempt_uses_resolved_identity_for_supabase_users(app, client, monkeypatch):
    from unittest.mock import MagicMock
    _authed(app, uid="supabase-uid", auth_provider="supabase")
    db = MagicMock()
    for method in ("table", "select", "eq", "insert"):
        getattr(db, method).return_value = db
    db.execute.side_effect = [
        ExecuteResult(data=[{"correct_answer": "A", "correct_answers": None}]),
        RuntimeError("23505 duplicate key"),
        ExecuteResult(data=[{"id": "existing-attempt"}]),
    ]
    monkeypatch.setattr(router_mod, "supabase", db)
    monkeypatch.setattr(router_mod, "_resolve_uid_pair", lambda user: ("supabase-uid", "legacy-fb"))
    response = client.post("/attempt", json={**ATTEMPT_BODY, "client_attempt_id": "retry-id"})
    assert response.status_code == 200
    assert response.json()["attemptId"] == "existing-attempt"
    db.eq.assert_any_call("firebase_uid", "legacy-fb")


def test_leaderboard_includes_only_public_photo_field(app, client, monkeypatch, fake_db):
    _authed(app, uid="uid-top")
    row = {"firebase_uid": "uid-top", "rank": 1, "score": 100,
           "attempted_count": 10, "correct_count": 8}
    fake_db.queue(ExecuteResult(data=[row]), ExecuteResult(data=1),
                  ExecuteResult(data=[{"firebase_uid": "uid-top", "display_name": "Top User",
                                       "photo_url": "/avatars/headscarf.svg"}]))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    response = client.get("/leaderboard")
    assert response.status_code == 200
    entry = response.json()["entries"][0]
    assert entry["photo_url"] == "/avatars/headscarf.svg"
    assert response.json()["my_entry"]["photo_url"] == entry["photo_url"]
    assert "email" not in entry


def test_name_only_sync_preserves_photo_and_avatar_sync_invalidates_name_cache(app, client, monkeypatch, fake_db):
    _authed(app, uid="uid-1", email="person@example.com")
    fake_db.queue(ExecuteResult(data=[{"display_name": "Old Name", "photo_url": "/avatars/turban.svg"}]),
                  ExecuteResult(data=[]))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    response = client.post("/me/profile-sync", json={"display_name": "New Name"})
    assert response.status_code == 202
    assert router_mod._user_photo_cache["uid-1"] == "/avatars/turban.svg"
    router_mod._user_name_cache["uid-1"] = (time.time(), "Old Name")
    fake_db.queue(ExecuteResult(data=[{"display_name": "New Name"}]), ExecuteResult(data=[]))
    response = client.post("/me/profile-sync", json={"photo_url": "/avatars/headscarf.svg"})
    assert response.status_code == 202
    assert router_mod._user_photo_cache["uid-1"] == "/avatars/headscarf.svg"
    assert "uid-1" not in router_mod._user_name_cache


def test_bulk_retry_uses_per_user_key_and_does_not_update_existing_attempts(app, client, monkeypatch, fake_db):
    from tests.conftest import _FakeChain
    _authed(app, uid='uid-1')
    captured = []
    class TrackingChain(_FakeChain):
        def upsert(self, rows, **kwargs):
            captured.append((rows, kwargs))
            return self
    monkeypatch.setattr(fake_db, 'table', lambda name: TrackingChain(fake_db, name))
    fake_db.queue(ExecuteResult(data=[]), RuntimeError('23505 duplicate key'), ExecuteResult(data=None))
    monkeypatch.setattr(router_mod, 'supabase', fake_db)
    response = client.post('/attempts/bulk', json={'attempts': [{**ATTEMPT_BODY,'question_id':'q1','client_attempt_id':'stable'}]})
    assert response.status_code == 200
    assert captured[0][1]['on_conflict'] == 'firebase_uid,client_attempt_id'
    assert captured[0][1]['ignore_duplicates'] is True


def test_bulk_storage_failure_is_not_reported_as_success(app, client, monkeypatch, fake_db):
    _authed(app, uid='uid-1')
    fake_db.queue(ExecuteResult(data=[]), RuntimeError('database down'))
    monkeypatch.setattr(router_mod, 'supabase', fake_db)
    response = client.post('/attempts/bulk', json={'attempts': [{**ATTEMPT_BODY,'question_id':'q1','client_attempt_id':'stable'}]})
    assert response.status_code == 503
