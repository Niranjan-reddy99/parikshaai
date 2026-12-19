"""Tests for the Test Series router (routers/test_series.py)."""
from datetime import datetime, timedelta, timezone

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from tests.conftest import ExecuteResult
from routers import test_series as mod

NOW = datetime(2026, 12, 20, 4, 0, tzinfo=timezone.utc)      # Sunday 9:30 AM IST
STUDENT = {"uid": "fb-1", "name": "Ravi Kumar Reddy", "auth_provider": "firebase"}


def _event(**changes):
    base = {
        "id": "ev-1", "slug": "appsc-g1-mock-1", "title": "APPSC Group 1 Open Mock 1",
        "exam_name": "APPSC Group 1 Prelims", "description": "",
        "start_opens_at": (NOW - timedelta(minutes=30)).isoformat(),
        "start_closes_at": (NOW + timedelta(minutes=30)).isoformat(),
        "duration_minutes": 120,
        "results_at": (NOW + timedelta(hours=11, minutes=30)).isoformat(),
        "marking": {"correct": 2, "wrong": 0.66}, "status": "locked", "question_count": 3,
        "pdf_url": "https://example.com/key.pdf", "pdf_url_te": None, "published_at": None,
    }
    return {**base, **changes}


def _q(qid, position, correct, subject="Polity"):
    return {
        "id": qid, "position": position, "question_text": f"Question number {position} text?",
        "passage": None, "options": {"A": "one", "B": "two", "C": "three", "D": "four"},
        "correct_answer": correct, "subject": subject, "topic": "t", "explanation": f"Because {correct}.",
        "explanation_te": "", "image_url": None, "source_question_id": None,
    }


PAPER = [_q("q1", 1, "A"), _q("q2", 2, "B", "History"), _q("q3", 3, "C", "History")]


@pytest.fixture
def app():
    fastapi_app = FastAPI()
    fastapi_app.include_router(mod.router)
    return fastapi_app


@pytest.fixture
def client(app):
    return TestClient(app)


@pytest.fixture(autouse=True)
def _isolate(monkeypatch, fake_db):
    mod._event_cache.clear()
    mod._paper_cache.clear()
    mod._board_cache.clear()
    mod._district_cache.clear()
    monkeypatch.setattr(mod, "supabase", fake_db)
    monkeypatch.setattr(mod, "_now", lambda: NOW)


def _as(app, user=None):
    app.dependency_overrides[mod.optional_user] = lambda: (user or {})
    if user:
        app.dependency_overrides[mod.get_current_user] = lambda: user


# ── Pure helpers ────────────────────────────────────────────────────────────

def test_phase_follows_the_clock():
    ev = _event()
    assert mod.phase(ev, NOW - timedelta(hours=1)) == "upcoming"
    assert mod.phase(ev, NOW) == "live"
    assert mod.phase(ev, NOW + timedelta(minutes=31)) == "closed"
    assert mod.phase(_event(status="draft"), NOW) == "draft"
    assert mod.phase(_event(status="published"), NOW) == "results"


def test_last_deadline_is_window_close_plus_duration():
    assert mod.last_deadline(_event()) == NOW + timedelta(minutes=150)


def test_question_order_is_stable_per_seed_and_complete():
    ids = [f"q{i}" for i in range(50)]
    first = mod.question_order(ids, 42)
    assert first == mod.question_order(ids, 42)
    assert sorted(first) == sorted(ids)
    assert first != mod.question_order(ids, 43)


def test_clean_answers_drops_unknown_questions_and_letters():
    raw = {"q1": "a", "q2": "E", "zz": "A", "q3": ""}
    assert mod.clean_answers(raw, PAPER) == {"q1": "A"}


def test_clean_marked_keeps_known_ids_once():
    assert mod.clean_marked(["q2", "q2", "nope", "q1"], PAPER) == ["q2", "q1"]


def test_score_attempt_with_negative_marking():
    marks = mod.score_attempt({"q1": "A", "q2": "C"}, PAPER, (2, 0.66))
    assert marks["score"] == 1.34
    assert (marks["correct"], marks["wrong"], marks["unattempted"]) == (1, 1, 1)
    assert marks["subject_scores"]["Polity"] == {"total": 1, "correct": 1, "wrong": 0, "score": 2.0}
    assert marks["subject_scores"]["History"] == {"total": 2, "correct": 0, "wrong": 1, "score": -0.66}


def test_rank_results_tie_breaks_and_percentile():
    rows = [
        {"firebase_uid": "a", "score": 10, "wrong": 2, "time_taken_s": 100},
        {"firebase_uid": "b", "score": 10, "wrong": 1, "time_taken_s": 500},
        {"firebase_uid": "c", "score": 10, "wrong": 1, "time_taken_s": 500},
        {"firebase_uid": "d", "score": 4, "wrong": 0, "time_taken_s": 50},
    ]
    ranked = {r["firebase_uid"]: r for r in mod.rank_results(rows)}
    assert ranked["b"]["rank"] == 1 and ranked["c"]["rank"] == 1     # identical on every key
    assert ranked["a"]["rank"] == 3                                    # more wrong answers
    assert ranked["d"]["rank"] == 4
    assert ranked["b"]["percentile"] == pytest.approx(33.33)          # 1 of 3 others scored lower
    assert ranked["d"]["percentile"] == 0


def test_rank_results_single_student():
    only = mod.rank_results([{"firebase_uid": "a", "score": 1, "wrong": 0, "time_taken_s": 1}])
    assert only[0]["rank"] == 1 and only[0]["percentile"] == 100.0


def test_time_taken_caps_at_deadline():
    start = NOW
    attempt = {"started_at": start.isoformat(), "deadline_at": (start + timedelta(minutes=120)).isoformat(),
               "submitted_at": (start + timedelta(minutes=125)).isoformat()}
    assert mod.time_taken_s(attempt) == 7200
    assert mod.time_taken_s({**attempt, "submitted_at": None}) == 7200
    assert mod.time_taken_s({**attempt, "submitted_at": (start + timedelta(minutes=30)).isoformat()}) == 1800


def test_public_question_hides_answer_and_explanation():
    shown = mod.public_question(PAPER[0], 1)
    assert "correct_answer" not in shown and "explanation" not in shown
    assert shown["options"] == {"A": "one", "B": "two", "C": "three", "D": "four"}


def test_paper_problems():
    bad = {**_q("x", 4, "E"), "options": {"A": "1", "B": "2", "C": "", "D": "4"}, "question_text": "short"}
    problems = mod.paper_problems(PAPER + [bad])
    assert any("Q4: question text" in p for p in problems)
    assert any("Q4: fewer than 4" in p for p in problems)
    assert any("Q4: correct answer" in p for p in problems)
    assert mod.paper_problems(PAPER) == []
    assert mod.paper_problems([]) == ["The paper has no questions."]


def test_board_name_respects_privacy():
    assert mod.board_name({"display_name": "Ravi R.", "district": "Guntur"}, 3) == "Ravi R., Guntur"
    assert mod.board_name({"display_name": "Ravi R.", "show_on_leaderboard": False}, 3) == "Aspirant #3"
    assert mod.board_name(None, 9) == "Aspirant #9"


def test_event_public_hides_pdf_until_published():
    assert mod.event_public(_event(), NOW)["pdf_url"] is None
    assert mod.event_public(_event(status="published"), NOW)["pdf_url"] == "https://example.com/key.pdf"


def test_event_problems():
    good = mod.EventIn(
        slug="appsc-g1-mock-1", title="Mock 1", exam_name="APPSC G1", start_opens_at=NOW,
        start_closes_at=NOW + timedelta(hours=1), duration_minutes=120, results_at=NOW + timedelta(hours=12),
    )
    assert mod.event_problems(good) == []
    early = good.model_copy(update={"results_at": NOW + timedelta(hours=2)})
    assert any("Results time" in p for p in mod.event_problems(early))
    assert any("Slug" in p for p in mod.event_problems(good.model_copy(update={"slug": "mine"})))


# ── Routes ──────────────────────────────────────────────────────────────────

def test_start_creates_attempt_and_never_sends_answers(app, client, fake_db):
    _as(app, STUDENT)
    fake_db.queue_for(mod.EVENTS, ExecuteResult(data=[_event()]))
    fake_db.queue_for(mod.ATTEMPTS, ExecuteResult(data=[]), ExecuteResult(data=[{"id": "at-1"}]))
    fake_db.queue_for(mod.REGISTRATIONS, ExecuteResult(data=[]), ExecuteResult(data=[{"id": 1}]))
    fake_db.queue_for(mod.QUESTIONS, ExecuteResult(data=PAPER))
    res = client.post("/test-series/appsc-g1-mock-1/start")
    assert res.status_code == 200
    body = res.json()
    assert len(body["questions"]) == 3
    assert all("correct_answer" not in q and "explanation" not in q for q in body["questions"])
    assert body["attempt"]["deadline_at"] == (NOW + timedelta(minutes=120)).isoformat()
    assert body["answers"] == {}


def test_resume_returns_saved_answers(app, client, fake_db):
    _as(app, STUDENT)
    attempt = {"id": "at-1", "status": "in_progress", "started_at": NOW.isoformat(),
               "deadline_at": (NOW + timedelta(hours=2)).isoformat(), "order_seed": 7,
               "answers": {"q1": "B"}, "marked": ["q2"]}
    fake_db.queue_for(mod.EVENTS, ExecuteResult(data=[_event()]))
    fake_db.queue_for(mod.ATTEMPTS, ExecuteResult(data=[attempt]))
    fake_db.queue_for(mod.QUESTIONS, ExecuteResult(data=PAPER))
    body = client.post("/test-series/appsc-g1-mock-1/start").json()
    assert body["answers"] == {"q1": "B"} and body["marked"] == ["q2"]
    assert [q["id"] for q in body["questions"]] == mod.question_order(["q1", "q2", "q3"], 7)


def test_start_before_window_is_refused(app, client, fake_db):
    _as(app, STUDENT)
    fake_db.queue_for(mod.EVENTS, ExecuteResult(data=[_event(start_opens_at=(NOW + timedelta(hours=1)).isoformat(),
                                                             start_closes_at=(NOW + timedelta(hours=2)).isoformat())]))
    fake_db.queue_for(mod.ATTEMPTS, ExecuteResult(data=[]))
    res = client.post("/test-series/appsc-g1-mock-1/start")
    assert res.status_code == 409 and "not opened" in res.json()["detail"]


def test_start_after_submit_is_refused(app, client, fake_db):
    _as(app, STUDENT)
    fake_db.queue_for(mod.EVENTS, ExecuteResult(data=[_event()]))
    fake_db.queue_for(mod.ATTEMPTS, ExecuteResult(data=[{"status": "submitted", "deadline_at": NOW.isoformat()}]))
    assert client.post("/test-series/appsc-g1-mock-1/start").status_code == 409


def test_draft_test_is_not_found(app, client, fake_db):
    _as(app)
    fake_db.queue_for(mod.EVENTS, ExecuteResult(data=[_event(status="draft")]))
    assert client.get("/test-series/appsc-g1-mock-1").status_code == 404


def test_save_after_deadline_is_not_written(app, client, fake_db):
    _as(app, STUDENT)
    late = {"id": "at-1", "status": "in_progress", "started_at": (NOW - timedelta(hours=3)).isoformat(),
            "deadline_at": (NOW - timedelta(hours=1)).isoformat(), "order_seed": 1}
    fake_db.queue_for(mod.EVENTS, ExecuteResult(data=[_event()]))
    fake_db.queue_for(mod.ATTEMPTS, ExecuteResult(data=[late]))
    fake_db.queue_for(mod.QUESTIONS, ExecuteResult(data=PAPER))
    body = client.post("/test-series/appsc-g1-mock-1/save", json={"answers": {"q1": "A"}}).json()
    assert body["saved"] is False and body["reason"] == "closed"
    assert not fake_db._table_queues[mod.ATTEMPTS]          # no update was attempted


def test_submit_is_idempotent(app, client, fake_db):
    _as(app, STUDENT)
    fake_db.queue_for(mod.EVENTS, ExecuteResult(data=[_event()]))
    fake_db.queue_for(mod.ATTEMPTS, ExecuteResult(data=[{"id": "at-1", "status": "submitted"}]))
    fake_db.queue_for(mod.QUESTIONS, ExecuteResult(data=PAPER))
    body = client.post("/test-series/appsc-g1-mock-1/submit", json={"answers": {}}).json()
    assert body == {"submitted": True, "already": True, "results_at": _event()["results_at"]}


def test_result_is_hidden_until_published(app, client, fake_db):
    _as(app, STUDENT)
    fake_db.queue_for(mod.EVENTS, ExecuteResult(data=[_event(status="scored")]))
    assert client.get("/test-series/appsc-g1-mock-1/result").status_code == 409


def test_result_review_after_publish(app, client, fake_db):
    _as(app, STUDENT)
    attempt = {"id": "at-1", "status": "submitted", "ranked": True, "answers": {"q1": "A", "q2": "D"},
               "marked": ["q3"]}
    mine = {"score": 1.34, "correct": 1, "wrong": 1, "unattempted": 1, "time_taken_s": 600,
            "subject_scores": {}, "rank": 2, "percentile": 50}
    fake_db.queue_for(mod.EVENTS, ExecuteResult(data=[_event(status="published")]))
    fake_db.queue_for(mod.ATTEMPTS, ExecuteResult(data=[attempt]))
    fake_db.queue_for(mod.RESULTS, ExecuteResult(data=[mine]), ExecuteResult(data=[{"score": 4}, {"score": 1.34}]))
    fake_db.queue_for(mod.QUESTIONS, ExecuteResult(data=PAPER))
    fake_db.queue_for(mod.REGISTRATIONS, ExecuteResult(data=[{"district": ""}]))
    body = client.get("/test-series/appsc-g1-mock-1/result").json()
    assert body["result"]["district"] is None
    assert [r["status"] for r in body["review"]] == ["correct", "wrong", "unattempted"]
    assert body["review"][1]["correct_answer"] == "B" and body["review"][1]["your_answer"] == "D"
    assert body["review"][2]["marked"] is True
    assert body["stats"] == {"students": 2, "topper_score": 4.0, "average_score": 2.67}
    assert body["result"]["rank"] == 2


def test_run_requires_cron_key(client, monkeypatch):
    from routers import reminders
    monkeypatch.setattr(reminders, "_cached", lambda *_a, **_k: "secret")
    assert client.post("/test-series/run", headers={"X-Cron-Key": "wrong"}).status_code == 403


def test_run_scores_then_publishes(client, fake_db, monkeypatch):
    from routers import reminders
    monkeypatch.setattr(reminders, "_cached", lambda *_a, **_k: "secret")
    monkeypatch.setattr(mod, "_notify_results", lambda _e: 0)
    over = _event(start_opens_at=(NOW - timedelta(hours=12)).isoformat(),
                  start_closes_at=(NOW - timedelta(hours=11)).isoformat(),
                  results_at=(NOW - timedelta(minutes=1)).isoformat())
    attempts = [
        {"firebase_uid": "a", "answers": {"q1": "A", "q2": "B", "q3": "C"}, "started_at": over["start_closes_at"],
         "deadline_at": (NOW - timedelta(hours=9)).isoformat(), "submitted_at": None},
        {"firebase_uid": "b", "answers": {"q1": "B"}, "started_at": over["start_closes_at"],
         "deadline_at": (NOW - timedelta(hours=9)).isoformat(), "submitted_at": None},
    ]
    fake_db.queue_for(mod.EVENTS, ExecuteResult(data=[over]), ExecuteResult(data=[]),
                      ExecuteResult(data=[{"id": "ev-1"}]))
    fake_db.queue_for(mod.ATTEMPTS, ExecuteResult(data=[]), ExecuteResult(data=attempts))
    fake_db.queue_for(mod.QUESTIONS, ExecuteResult(data=PAPER))
    fake_db.queue_for(mod.RESULTS, ExecuteResult(data=[]), ExecuteResult(data=[]))
    body = client.post("/test-series/run", headers={"X-Cron-Key": "secret"}).json()
    assert body["done"] == [{"slug": "appsc-g1-mock-1", "scored": 2},
                            {"slug": "appsc-g1-mock-1", "published": True, "pushes": 0}]


def test_run_leaves_live_tests_alone(client, fake_db, monkeypatch):
    from routers import reminders
    monkeypatch.setattr(reminders, "_cached", lambda *_a, **_k: "secret")
    fake_db.queue_for(mod.EVENTS, ExecuteResult(data=[_event(reminded_soon_at=NOW.isoformat())]))
    assert client.post("/test-series/run", headers={"X-Cron-Key": "secret"}).json()["done"] == []


# ── Series, practice after results, paper from the bank ─────────────────────

def test_pick_balanced_keeps_subject_shares_and_is_repeatable():
    pool = [{"id": f"p{i}", "subject": "Polity"} for i in range(60)] + \
           [{"id": f"h{i}", "subject": "History"} for i in range(30)] + \
           [{"id": f"e{i}", "subject": "Economy"} for i in range(10)]
    picked = mod.pick_balanced(pool, 20, seed=5)
    counts = {}
    for q in picked:
        counts[q["subject"]] = counts.get(q["subject"], 0) + 1
    assert counts == {"Polity": 12, "History": 6, "Economy": 2}
    assert [q["id"] for q in picked] == [q["id"] for q in mod.pick_balanced(pool, 20, seed=5)]
    assert len({q["id"] for q in picked}) == 20
    assert len(mod.pick_balanced(pool[:5], 50, seed=1)) == 5
    assert mod.pick_balanced([], 10, seed=1) == []


def test_bank_ready_needs_text_four_options_and_a_key():
    good = {"question_text": "Which article deals with X?", "option_a": "1", "option_b": "2",
            "option_c": "3", "option_d": "4", "correct_answer": "c"}
    assert mod.bank_ready(good)
    assert not mod.bank_ready({**good, "option_d": " "})
    assert not mod.bank_ready({**good, "correct_answer": "E"})
    assert not mod.bank_ready({**good, "question_text": "short"})


def test_event_problems_checks_series():
    good = mod.EventIn(
        slug="appsc-g2-mock-1", series="appsc-group-2", title="Mock 1", exam_name="APPSC G2",
        start_opens_at=NOW, start_closes_at=NOW + timedelta(hours=1), duration_minutes=150,
        results_at=NOW + timedelta(hours=12),
    )
    assert mod.event_problems(good) == []
    assert any("Series" in p for p in mod.event_problems(good.model_copy(update={"series": "Group 2!"})))


def test_event_public_includes_series():
    assert mod.event_public(_event(series="appsc-group-1"), NOW)["series"] == "appsc-group-1"


def test_start_while_scoring_is_refused(app, client, fake_db):
    _as(app, STUDENT)
    closed = _event(start_opens_at=(NOW - timedelta(hours=3)).isoformat(),
                    start_closes_at=(NOW - timedelta(hours=2)).isoformat(), status="scored")
    fake_db.queue_for(mod.EVENTS, ExecuteResult(data=[closed]))
    fake_db.queue_for(mod.ATTEMPTS, ExecuteResult(data=[]))
    res = client.post("/test-series/appsc-g1-mock-1/start")
    assert res.status_code == 409 and "closed" in res.json()["detail"]


def test_start_after_results_is_unranked_practice(app, client, fake_db):
    _as(app, STUDENT)
    fake_db.queue_for(mod.EVENTS, ExecuteResult(data=[_event(status="published")]))
    fake_db.queue_for(mod.ATTEMPTS, ExecuteResult(data=[]), ExecuteResult(data=[{"id": "at-9"}]))
    fake_db.queue_for(mod.QUESTIONS, ExecuteResult(data=PAPER))
    body = client.post("/test-series/appsc-g1-mock-1/start").json()
    assert body["attempt"]["ranked"] is False
    assert len(body["questions"]) == 3
    assert all("correct_answer" not in q for q in body["questions"])
    assert not fake_db._table_queues.get(mod.REGISTRATIONS)   # practice does not register


def test_practice_result_is_scored_on_the_fly(app, client, fake_db):
    _as(app, STUDENT)
    attempt = {"id": "at-9", "status": "submitted", "ranked": False, "answers": {"q1": "A", "q2": "C"},
               "marked": [], "started_at": NOW.isoformat(),
               "deadline_at": (NOW + timedelta(hours=2)).isoformat(),
               "submitted_at": (NOW + timedelta(minutes=10)).isoformat()}
    fake_db.queue_for(mod.EVENTS, ExecuteResult(data=[_event(status="published")]))
    fake_db.queue_for(mod.ATTEMPTS, ExecuteResult(data=[attempt]))
    fake_db.queue_for(mod.QUESTIONS, ExecuteResult(data=PAPER))
    fake_db.queue_for(mod.RESULTS, ExecuteResult(data=[{"score": 6}]))      # only the stats read
    body = client.get("/test-series/appsc-g1-mock-1/result").json()
    assert body["ranked"] is False
    assert body["result"]["score"] == 1.34 and body["result"]["rank"] is None
    assert body["result"]["time_taken_s"] == 600
    assert body["stats"]["students"] == 1


def test_practice_result_waits_for_submit(app, client, fake_db):
    _as(app, STUDENT)
    attempt = {"id": "at-9", "status": "in_progress", "ranked": False, "answers": {},
               "started_at": NOW.isoformat(), "deadline_at": (NOW + timedelta(hours=2)).isoformat()}
    fake_db.queue_for(mod.EVENTS, ExecuteResult(data=[_event(status="published")]))
    fake_db.queue_for(mod.ATTEMPTS, ExecuteResult(data=[attempt]))
    fake_db.queue_for(mod.QUESTIONS, ExecuteResult(data=PAPER))
    assert client.get("/test-series/appsc-g1-mock-1/result").status_code == 409


def test_admin_fill_picks_ready_unused_questions(app, client, fake_db):
    app.dependency_overrides[mod.verify_admin] = lambda: True

    def bank(qid, subject, text=None, d="4"):
        return {"id": qid, "question_text": text or f"Bank question {qid} asks what?", "passage": None,
                "option_a": "1", "option_b": "2", "option_c": "3", "option_d": d, "correct_answer": "A",
                "subject": subject, "canonical_subject": subject, "topic": "", "image_url": None,
                "exam_name": "APPSC GROUP 2 PRELIMS", "exam_year": 2023}

    pool = [bank("b1", "Polity"), bank("b2", "Polity"), bank("b3", "History"),
            bank("b4", "History", d=""),                             # missing option: left out
            bank("b5", "Polity", text="Bank question b1 asks what?"),  # same text as b1... different id
            bank("used", "History")]
    draft = {"id": "ev-2", "slug": "g2-mock", "status": "draft"}
    fake_db.queue_for(mod.EVENTS, ExecuteResult(data=[draft]), ExecuteResult(data=[draft]), ExecuteResult(data=[]))
    fake_db.queue_for("questions", ExecuteResult(data=pool),
                      ExecuteResult(data=[q for q in pool if q["id"] in ("b1", "b2", "b3")]))
    fake_db.queue_for(mod.QUESTIONS, ExecuteResult(data=[{"source_question_id": "used", "event_id": "ev-1"}]),
                      ExecuteResult(data=[]), ExecuteResult(data=[]))
    fake_db.queue_for("explanations", ExecuteResult(data=[]))
    res = client.post("/admin/test-series/g2-mock/fill",
                      json={"exam_names": ["APPSC GROUP 2 PRELIMS"], "count": 5, "seed": 3})
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["pool"] == 3 and body["saved"] == 3 and body["short_by"] == 2
    assert body["seed"] == 3 and body["problems"] == []


def test_admin_fill_refuses_locked_test(app, client, fake_db):
    app.dependency_overrides[mod.verify_admin] = lambda: True
    fake_db.queue_for(mod.EVENTS, ExecuteResult(data=[{"id": "ev-2", "slug": "g2-mock", "status": "locked"}]))
    res = client.post("/admin/test-series/g2-mock/fill", json={"exam_names": ["X"], "count": 5})
    assert res.status_code == 409


# ── Hall ticket, district rank, reminders ───────────────────────────────────

def test_roll_no_uses_series_prefix():
    assert mod.roll_no("appsc-group-2", 427) == "G2-00427"
    assert mod.roll_no("appsc-group-1", "12") == "G1-00012"
    assert mod.roll_no("", 5) == "TS-00005"
    assert mod.roll_no("appsc-group-1", None) is None


def test_district_ranks_and_standing():
    regs = [{"firebase_uid": "a", "district": "Guntur"}, {"firebase_uid": "b", "district": " guntur "},
            {"firebase_uid": "c", "district": "Krishna"}, {"firebase_uid": "d", "district": ""}]
    results = [{"firebase_uid": "a", "rank": 7}, {"firebase_uid": "b", "rank": 2},
               {"firebase_uid": "c", "rank": 1}, {"firebase_uid": "d", "rank": 3}]
    ranks = mod.district_ranks(regs, results)
    assert ranks == {"guntur": [2, 7], "krishna": [1]}
    assert mod.district_standing(ranks["guntur"], 7) == {"rank": 2, "students": 2}
    assert mod.district_standing(ranks["guntur"], 2) == {"rank": 1, "students": 2}


def test_result_includes_district_rank(app, client, fake_db):
    _as(app, STUDENT)
    attempt = {"id": "at-1", "status": "submitted", "ranked": True, "answers": {"q1": "A"}, "marked": []}
    mine = {"score": 2, "correct": 1, "wrong": 0, "unattempted": 2, "time_taken_s": 600,
            "subject_scores": {}, "rank": 5, "percentile": 50}
    fake_db.queue_for(mod.EVENTS, ExecuteResult(data=[_event(status="published")]))
    fake_db.queue_for(mod.ATTEMPTS, ExecuteResult(data=[attempt]))
    fake_db.queue_for(mod.QUESTIONS, ExecuteResult(data=PAPER))
    fake_db.queue_for(
        mod.RESULTS, ExecuteResult(data=[mine]),
        ExecuteResult(data=[{"firebase_uid": "fb-1", "rank": 5}, {"firebase_uid": "x", "rank": 1},
                            {"firebase_uid": "y", "rank": 9}]),
        ExecuteResult(data=[{"score": 2}]),
    )
    fake_db.queue_for(
        mod.REGISTRATIONS, ExecuteResult(data=[{"district": "Guntur"}]),
        ExecuteResult(data=[{"firebase_uid": "fb-1", "district": "Guntur"}, {"firebase_uid": "x", "district": "guntur"},
                            {"firebase_uid": "y", "district": "Guntur"}]),
    )
    body = client.get("/test-series/appsc-g1-mock-1/result").json()
    assert body["result"]["district"] == {"name": "Guntur", "rank": 2, "students": 3}


def test_detail_gives_roll_no(app, client, fake_db):
    _as(app, STUDENT)
    fake_db.queue_for(mod.EVENTS, ExecuteResult(data=[_event(series="appsc-group-2")]))
    fake_db.queue_for(mod.REGISTRATIONS, ExecuteResult(data=[], count=3),
                      ExecuteResult(data=[{"id": 42, "display_name": "Ravi R.", "district": "Guntur", "medium": "te",
                                          "show_on_leaderboard": True}]))
    fake_db.queue_for(mod.ATTEMPTS, ExecuteResult(data=[]))
    body = client.get("/test-series/appsc-g1-mock-1").json()
    assert body["me"]["registration"] == {"name": "Ravi R.", "district": "Guntur", "medium": "te", "show_on_leaderboard": True,
                                          "roll_no": "G2-00042"}


def test_reminder_due_windows():
    opens = NOW + timedelta(hours=24)
    upcoming = _event(start_opens_at=opens.isoformat(), start_closes_at=(opens + timedelta(minutes=30)).isoformat())
    assert mod.reminder_due(upcoming, NOW) == "day"
    assert mod.reminder_due({**upcoming, "reminded_day_at": NOW.isoformat()}, NOW) is None
    assert mod.reminder_due(upcoming, NOW - timedelta(hours=3)) is None              # too early
    assert mod.reminder_due(upcoming, opens - timedelta(hours=2)) is None            # day one skipped this close
    assert mod.reminder_due(upcoming, opens - timedelta(minutes=30)) == "soon"
    assert mod.reminder_due(upcoming, opens + timedelta(minutes=10)) == "soon"       # window open, not yet sent
    assert mod.reminder_due(upcoming, opens + timedelta(minutes=31)) is None         # window closed
    assert mod.reminder_due({**upcoming, "status": "draft"}, opens) is None


def test_reminder_message_says_tomorrow_in_india_time():
    opens = datetime(2026, 12, 21, 4, 30, tzinfo=timezone.utc)                     # Mon 10:00 AM IST
    event = _event(start_opens_at=opens.isoformat(), start_closes_at=(opens + timedelta(minutes=30)).isoformat())
    day = mod.reminder_message(event, "day", NOW)
    assert day["title"].startswith("Tomorrow: ") and "10:00 AM" in day["body"] and "10:30 AM" in day["body"]
    soon = mod.reminder_message(event, "soon", opens - timedelta(minutes=30))
    assert soon["title"].startswith("Starts at 10:00 AM") and soon["url"] == "/test-series/appsc-g1-mock-1"


def test_run_sends_the_reminder_once(client, fake_db, monkeypatch):
    from routers import reminders
    monkeypatch.setattr(reminders, "_cached", lambda *_a, **_k: "secret")
    sent = []
    monkeypatch.setattr(mod, "_push_to", lambda uids, message: sent.append((uids, message["tag"])) or len(uids))
    opens = NOW + timedelta(hours=20)
    event = _event(start_opens_at=opens.isoformat(), start_closes_at=(opens + timedelta(minutes=30)).isoformat(),
                   results_at=(opens + timedelta(hours=8)).isoformat())
    fake_db.queue_for(mod.EVENTS, ExecuteResult(data=[event]), ExecuteResult(data=[{"id": "ev-1"}]))
    fake_db.queue_for(mod.REGISTRATIONS, ExecuteResult(data=[{"firebase_uid": "a"}, {"firebase_uid": "b"}]))
    body = client.post("/test-series/run", headers={"X-Cron-Key": "secret"}).json()
    assert body["done"] == [{"slug": "appsc-g1-mock-1", "reminded": "day", "pushes": 2}]
    assert sent == [(["a", "b"], "test-series-appsc-g1-mock-1-day")]

    # Another run already claimed it: nothing is sent.
    sent.clear()
    fake_db.queue_for(mod.EVENTS, ExecuteResult(data=[event]), ExecuteResult(data=[]))
    assert client.post("/test-series/run", headers={"X-Cron-Key": "secret"}).json()["done"] == []
    assert sent == []
