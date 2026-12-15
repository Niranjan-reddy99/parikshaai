"""Tests for the Daily 10 router (routers/daily.py) and its premium-gating exception."""
import time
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


def _pool(per_subject: int = 12) -> dict[str, list[str]]:
    return {subject: [f"{subject[:3]}-{i}" for i in range(per_subject)] for subject in router_mod.CORE_SUBJECTS}


def _use_pool(monkeypatch, pool: dict[str, list[str]]):
    """Serve this pool and build question rows straight from the chosen ids."""
    subject_of = {qid: subject for subject, ids in pool.items() for qid in ids}
    monkeypatch.setattr(router_mod, "get_pool", lambda commission: pool)
    monkeypatch.setattr(
        router_mod, "_fetch_rows_by_ids",
        lambda ids, clean_only=False: {qid: _q(qid, subject=subject_of.get(qid, "Polity")) for qid in ids},
    )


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
    router_mod._pools.clear()
    router_mod._pool_refreshing.clear()
    monkeypatch.setattr(router_mod, "_publishable_paper_ids", lambda supported: None)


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
    _use_pool(monkeypatch, {"Polity": ["q1"], "Economy": ["q2"]})
    today = router_mod.ist_today()
    fake_db.queue_for("daily_sets", ExecuteResult(data=[{
        "id": "set-1", "commission": "APPSC", "question_ids": ["q1", "q2"],
        "revision_ids": ["q2"], "completed_at": None,
    }]))
    fake_db.queue_for("user_attempts", ExecuteResult(data=[{"question_id": "q1"}]))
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
    _use_pool(monkeypatch, _pool())
    fake_db.queue_for("daily_sets", ExecuteResult(data=[]))           # no set yet today
    fake_db.queue_for("user_attempts", ExecuteResult(data=[]), ExecuteResult(data=[]))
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


def test_revision_questions_take_their_subject_slots(monkeypatch):
    pool = _pool()
    _use_pool(monkeypatch, pool)
    wrong = [pool["Economy"][0], pool["Economy"][1], pool["Economy"][2], "aptitude-q"]
    monkeypatch.setattr(router_mod, "_pick_revision_ids", lambda key, commission: wrong)
    monkeypatch.setattr(router_mod, "_recently_attempted", lambda key: set())

    ids, revision, rows = router_mod._build_set("student-1", "APPSC")

    assert revision == wrong[:2]   # Economy has 2 slots; the aptitude question is not in the pool
    assert len(ids) == router_mod.DAILY_SIZE == len(set(ids))
    assert sum(1 for qid in ids if rows[qid]["subject"] == "Economy") == 2


def test_subject_plan_adds_up_to_the_daily_size():
    assert sum(n for _, n in router_mod.SUBJECT_PLAN) == router_mod.DAILY_SIZE


def test_short_subject_hands_its_slots_to_the_next():
    pool = _pool()
    pool["Polity"] = []
    chosen = router_mod._choose_from_pool(pool, dict(router_mod.SUBJECT_PLAN), set())
    assert len(chosen) == router_mod.DAILY_SIZE == len(set(chosen))
    assert not any(qid.startswith("Pol") for qid in chosen)


def test_saved_set_with_a_bad_question_is_rebuilt_before_any_answer(app, client, monkeypatch, fake_db):
    _authed(app)
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    pool = _pool()
    pool["Polity"].append("old-1")
    _use_pool(monkeypatch, pool)
    fake_db.queue_for("daily_sets", ExecuteResult(data=[{
        "id": "set-1", "commission": "APPSC", "question_ids": ["old-1", "old-2"],  # old-2: not clean
        "revision_ids": [], "completed_at": None,
    }]))
    fake_db.queue_for("user_attempts", ExecuteResult(data=[]), ExecuteResult(data=[]), ExecuteResult(data=[]))
    fake_db.queue_for("daily_sets", ExecuteResult(data=[]))
    fake_db.queue_for("user_stats_cache", ExecuteResult(data=[]))

    body = client.get("/daily/today", params={"commission": "APPSC"}).json()

    assert body["size"] == router_mod.DAILY_SIZE
    assert "old-2" not in [q["id"] for q in body["questions"]]


def test_pool_keeps_only_clean_questions_and_reads_every_page(monkeypatch, fake_db):
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    monkeypatch.setattr(router_mod, "POOL_PAGE", 2)
    fake_db.queue_for(
        "questions",
        ExecuteResult(data=[_q("a"), _q("b", subject="History")]),
        ExecuteResult(data=[_q("c", answer_status="unknown"), _q("d", option_d="")]),
        ExecuteResult(data=[_q("e", subject="Economy")]),          # short page: the last one
    )
    pool = router_mod._load_pool("APPSC")
    assert pool["Polity"] == ["a"] and pool["History"] == ["b"] and pool["Economy"] == ["e"]


def test_stale_pool_is_served_while_it_refreshes(monkeypatch):
    calls = []
    monkeypatch.setattr(router_mod, "_load_pool", lambda commission: calls.append(commission) or {"Polity": ["new"]})
    router_mod._pools["APPSC"] = (0.0, {"Polity": ["old"]})          # loaded long ago
    assert router_mod.get_pool("APPSC") == {"Polity": ["old"]}
    for _ in range(50):
        if router_mod._pools["APPSC"][1] == {"Polity": ["new"]}:
            break
        time.sleep(0.01)
    assert router_mod.get_pool("APPSC") == {"Polity": ["new"]}
    assert calls == ["APPSC"]


def test_today_rejects_unknown_board(app, client):
    _authed(app)
    resp = client.get("/daily/today", params={"commission": "app sc!"})
    assert resp.status_code == 400


def test_today_404_when_board_has_no_questions(app, client, monkeypatch, fake_db):
    _authed(app)
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    fake_db.queue_for("daily_sets", ExecuteResult(data=[]))
    fake_db.queue_for("user_attempts", ExecuteResult(data=[]), ExecuteResult(data=[]))
    _use_pool(monkeypatch, {subject: [] for subject in router_mod.CORE_SUBJECTS})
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


def test_recent_daily_question_ids_collects_both_days(monkeypatch, fake_db):
    from routers import daily as daily_mod
    from tests.conftest import ExecuteResult
    fake_db.queue(ExecuteResult(data=[{"question_ids": ["a", "b"]}, {"question_ids": ["c"]}]))
    monkeypatch.setattr(daily_mod, "supabase", fake_db)
    assert daily_mod.recent_daily_question_ids({"uid": "u1"}) == {"a", "b", "c"}


def test_recent_daily_question_ids_is_empty_when_read_fails(monkeypatch, fake_db):
    from routers import daily as daily_mod
    fake_db.queue(RuntimeError("db down"))
    monkeypatch.setattr(daily_mod, "supabase", fake_db)
    assert daily_mod.recent_daily_question_ids({"uid": "u1"}) == set()
