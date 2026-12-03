"""Tests for the Daily 10 router (routers/daily.py) and its premium-gating exception."""
from datetime import date, timedelta

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

from tests.conftest import ExecuteResult
from routers import daily as router_mod
from routers import public as public_mod


QUESTION_FIELDS = {
    "question_text": "Which Article of the Constitution deals with the Finance Commission?",
    "option_a": "Article 270", "option_b": "Article 280", "option_c": "Article 300", "option_d": "Article 324",
    "correct_answer": "B", "correct_answers": None, "answer_status": "verified",
    "structural_status": "valid", "explanation_status": "generated", "primary_issue_code": None,
    "needs_review": False, "review_required": False, "flag_count": 0, "public_visibility": "visible",
    "has_image": False, "image_url": None, "passage": None,
    "subject": "Polity", "topic": "T", "exam_name": "APPSC GROUP 1 PRELIMS", "exam_year": 2024,
}


def _q(qid: str, **overrides) -> dict:
    return {"id": qid, **QUESTION_FIELDS, **overrides}


def _queue_subject_pools(fake_db, per_subject: int = 12):
    """Queue a count and one window of clean questions for each subject, in plan order."""
    for subject, _ in router_mod.SUBJECT_PLAN:
        pool = [_q(f"{subject[:3]}-{i}", subject=subject) for i in range(per_subject)]
        fake_db.queue_for("questions", ExecuteResult(data=[{"id": "x"}], count=per_subject), ExecuteResult(data=pool))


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
    router_mod._subject_count_cache.clear()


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


def test_today_builds_a_new_set_from_core_subjects(app, client, monkeypatch, fake_db):
    _authed(app)
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    fake_db.queue_for("daily_sets", ExecuteResult(data=[]))           # no set yet today
    fake_db.queue_for("user_attempts",
                      ExecuteResult(data=[]),                         # no recent mistakes
                      ExecuteResult(data=[]))                         # nothing attempted recently
    _queue_subject_pools(fake_db)
    fake_db.queue_for("daily_sets", ExecuteResult(data=[]))         # the upsert
    fake_db.queue_for("user_stats_cache", ExecuteResult(data=[]))

    resp = client.get("/daily/today", params={"commission": "APPSC"})

    assert resp.status_code == 200
    body = resp.json()
    ids = [q["id"] for q in body["questions"]]
    assert body["size"] == router_mod.DAILY_SIZE == len(ids) == len(set(ids))
    by_subject: dict[str, int] = {}
    for q in body["questions"]:
        by_subject[q["subject"]] = by_subject.get(q["subject"], 0) + 1
    assert by_subject == dict(router_mod.SUBJECT_PLAN)
    leaked = router_mod._ANSWER_FIELDS | router_mod._INTERNAL_FIELDS
    assert all(not (leaked & set(q)) for q in body["questions"])
    assert body["answered_ids"] == [] and body["completed"] is False


def test_subject_plan_adds_up_to_the_daily_size():
    assert sum(n for _, n in router_mod.SUBJECT_PLAN) == router_mod.DAILY_SIZE


def test_short_subject_hands_its_slots_to_the_next(monkeypatch, fake_db):
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    fake_db.queue_for("questions", ExecuteResult(data=[], count=0))  # no Polity at all
    for subject, _ in router_mod.SUBJECT_PLAN[1:]:
        pool = [_q(f"{subject[:3]}-{i}", subject=subject) for i in range(12)]
        fake_db.queue_for("questions", ExecuteResult(data=[{"id": "x"}], count=12), ExecuteResult(data=pool))
    rows = router_mod._fill_by_subject("APPSC", dict(router_mod.SUBJECT_PLAN), set())
    assert len(rows) == router_mod.DAILY_SIZE
    assert not any(r["subject"] == "Polity" for r in rows)


def test_saved_set_with_a_bad_question_is_rebuilt_before_any_answer(app, client, monkeypatch, fake_db):
    _authed(app)
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    fake_db.queue_for("daily_sets", ExecuteResult(data=[{
        "id": "set-1", "commission": "APPSC", "question_ids": ["old-1", "old-2"],
        "revision_ids": [], "completed_at": None,
    }]))
    fake_db.queue_for("user_attempts", ExecuteResult(data=[]))       # nothing answered today
    fake_db.queue_for("questions", ExecuteResult(data=[
        _q("old-1"), _q("old-2", subject="Quantitative Aptitude"),    # aptitude: no longer allowed
    ]))
    fake_db.queue_for("user_attempts", ExecuteResult(data=[]), ExecuteResult(data=[]))
    _queue_subject_pools(fake_db)
    fake_db.queue_for("daily_sets", ExecuteResult(data=[]))
    fake_db.queue_for("user_stats_cache", ExecuteResult(data=[]))

    body = client.get("/daily/today", params={"commission": "APPSC"}).json()

    assert body["size"] == router_mod.DAILY_SIZE
    assert "old-2" not in [q["id"] for q in body["questions"]]


def test_today_rejects_unknown_board(app, client):
    _authed(app)
    resp = client.get("/daily/today", params={"commission": "app sc!"})
    assert resp.status_code == 400


def test_today_404_when_board_has_no_questions(app, client, monkeypatch, fake_db):
    _authed(app)
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    fake_db.queue_for("daily_sets", ExecuteResult(data=[]))
    fake_db.queue_for("user_attempts", ExecuteResult(data=[]), ExecuteResult(data=[]))
    fake_db.queue_for("questions", *[ExecuteResult(data=[], count=0) for _ in router_mod.SUBJECT_PLAN])
    resp = client.get("/daily/today", params={"commission": "UPSC"})
    assert resp.status_code == 404


# ── POST /daily/complete ──────────────────────────────────────────────────────

def test_complete_marks_done_and_returns_the_weak_subject(app, client, monkeypatch, fake_db):
    _authed(app)
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    fake_db.queue_for("daily_sets",
                      ExecuteResult(data=[{"id": "set-1", "commission": "APPSC", "question_ids": ["q1", "q2"], "completed_at": None}]),
                      ExecuteResult(data=[{"id": "set-1"}]))  # the completed_at update
    fake_db.queue_for("user_attempts",
                      ExecuteResult(data=[{"question_id": "q1"}, {"question_id": "q2"}]),
                      ExecuteResult(data=[                     # today's answers
                          {"question_id": "q1", "subject": "Polity", "is_correct": True},
                          {"question_id": "q2", "subject": "Economy", "is_correct": False},
                      ]),
                      ExecuteResult(data=[]))                  # no history yet
    fake_db.queue_for("user_stats_cache", ExecuteResult(data=[{"daily_activity": {router_mod.ist_today().isoformat(): 2}}]))
    fake_db.queue_for("questions", ExecuteResult(data=[{"id": "x"}], count=349))

    resp = client.post("/daily/complete")

    assert resp.status_code == 200
    body = resp.json()
    assert (body["completed"], body["remaining"], body["streak"]) == (True, 0, 1)
    insight = body["insight"]
    assert insight["basis"] == "today"
    assert insight["weakest"] == {"subject": "Economy", "correct": 0, "total": 1, "accuracy": 0}
    assert insight["weakest_bank_count"] == 349


def test_insight_prefers_history_once_there_is_enough():
    history = (
        [{"subject": "Polity", "is_correct": True}] * 8
        + [{"subject": "History", "is_correct": i < 2} for i in range(6)]
        + [{"subject": "Economy", "is_correct": False}] * 2             # too few to call weak
        + [{"subject": "Logical Reasoning", "is_correct": False}] * 5   # not a core subject
    )
    subjects = router_mod.summarise_subjects(history)
    assert [s["subject"] for s in subjects] == ["Economy", "History", "Polity"]
    assert router_mod.pick_weakest(subjects, router_mod.WEAK_SUBJECT_MIN)["subject"] == "History"
    assert router_mod.pick_weakest([], 3) is None


def test_complete_reports_remaining_questions(app, client, monkeypatch, fake_db):
    _authed(app)
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    fake_db.queue_for("daily_sets", ExecuteResult(data=[{"id": "set-1", "question_ids": ["q1", "q2", "q3"], "completed_at": None}]))
    fake_db.queue_for("user_attempts", ExecuteResult(data=[{"question_id": "q1"}]))
    fake_db.queue_for("user_stats_cache", ExecuteResult(data=[]))

    resp = client.post("/daily/complete")

    assert resp.json() == {"completed": False, "remaining": 2, "streak": 0, "insight": None}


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


# ── Question quality rules ───────────────────────────────────────────────────

@pytest.mark.parametrize("overrides", [
    {"subject": "Quantitative Aptitude"},
    {"subject": "Current Affairs"},
    {"answer_status": "unknown"},
    {"answer_status": "ai_inferred"},
    {"structural_status": "broken"},
    {"explanation_status": "missing"},
    {"primary_issue_code": "incomplete-options"},
    {"needs_review": True},
    {"flag_count": 2},
    {"public_visibility": "hidden_quality"},
    {"has_image": True},
    {"passage": "Read the passage below."},
    {"option_d": ""},
    {"option_d": "article 270"},                                        # duplicate option
    {"question_text": "Who?"},
    {"question_text": "Consider the following statements:",
     "option_a": "1 only", "option_b": "2 only", "option_c": "Both 1 and 2", "option_d": "Neither 1 nor 2"},
    {"question_text": "Match List I with the correct codes given in the table",
     "option_a": "A-3, B-4", "option_b": "A-1, B-2", "option_c": "A-2, B-1", "option_d": "A-4, B-3"},
    {"option_a": "1, 2,"},                                              # truncated option
])
def test_unclean_questions_are_rejected(overrides):
    assert router_mod.is_clean_daily_question(_q("q", **overrides)) is False


@pytest.mark.parametrize("overrides", [
    {},
    {"question_text": "Which of the following is a plateau desert in Asia?"},
    {"question_text": "Which of the following statements are correct?\n1. The Governor is appointed by the President.\n2. The Governor can be removed by the Assembly.",
     "option_a": "1 only", "option_b": "2 only", "option_c": "Both 1 and 2", "option_d": "Neither 1 nor 2"},
    {"question_text": "Which statements are correct?\nA. Aditya-L1 studies the Sun.\nB. It was launched in 2023.\nChoose the correct answer:",
     "option_a": "A only", "option_b": "B only", "option_c": "A and B", "option_d": "None"},
    {"question_text": "Match List I with List II\n__MATCH__:{\"col1\": [\"a\"], \"col2\": [\"b\"]}",
     "option_a": "A-3, B-4", "option_b": "A-1, B-2", "option_c": "A-2, B-1", "option_d": "A-4, B-3"},
    {"public_visibility": None, "flag_count": None},
    {"question_text": "Identify the incorrect statement about earthquakes :"},
    {"question_text": "How many deprivation indicators did SECC 2011 use?",
     "option_a": "5", "option_b": "7", "option_c": "9", "option_d": "11"},
    {"question_text": "Select the leaders of the Visalandhra movement.\n1.Devulapalli Ramanuja Rao\n2.Paga Pullareddy\n3.T. Prakasam",
     "option_a": "1, 2 and 3", "option_b": "1 and 2", "option_c": "2 and 3", "option_d": "1 and 3"},
])
def test_clean_questions_pass(overrides):
    assert router_mod.is_clean_daily_question(_q("q", **overrides)) is True
