"""Free topic practice: the free-question list and how the routes use it."""
import time

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

import free_topic_sample as fts
from routers import public as router_mod
from tests.conftest import ExecuteResult


@pytest.fixture
def app():
    fastapi_app = FastAPI()
    fastapi_app.include_router(router_mod.router)
    return fastapi_app


@pytest.fixture
def client(app):
    return TestClient(app)


def _user(app, uid="free-user"):
    app.dependency_overrides[router_mod.get_current_user] = lambda: {"uid": uid}


def _free(monkeypatch):
    monkeypatch.setattr(router_mod, "_get_subscription_cached", lambda uid: {"is_premium": False})


def _set_list(monkeypatch, by_topic):
    monkeypatch.setattr(fts, "_by_topic", by_topic)
    monkeypatch.setattr(fts, "_ids", frozenset(q for ids in by_topic.values() for q in ids))
    monkeypatch.setattr(fts, "_loaded_at", time.time())


# ── The in-process list ──────────────────────────────────

def _list_rows(n_per_topic=6):
    rows = []
    for t in ("Parliament", "Judiciary"):
        for rank in range(1, n_per_topic + 1):
            rows.append({"question_id": f"{t[:3]}{rank}", "canonical_subject": "Polity",
                         "canonical_topic_family": t, "rank": rank})
    return rows


def test_load_groups_by_topic_caps_at_five_and_drops_contradictions(monkeypatch, fake_db):
    rows = _list_rows()
    ids = [r["question_id"] for r in rows]
    fake_db.queue_for("free_topic_questions", ExecuteResult(data=rows))
    fake_db.queue_for("explanations", ExecuteResult(data=[
        {"question_id": q, "explanation": ("Says answer is B." if q == "Par2" else "Article 79 explains it.")}
        for q in ids
    ]))
    fake_db.queue_for("questions", ExecuteResult(data=[{"id": q, "correct_answer": "A"} for q in ids]))
    monkeypatch.setattr(fts, "supabase", fake_db)
    monkeypatch.setattr(fts, "_loaded_at", 0.0)

    parliament = fts.free_question_ids_for_topic("Polity", "Parliament")
    assert parliament == ["Par1", "Par3", "Par4", "Par5", "Par6"]  # Par2 argues for B, key is A
    assert fts.free_question_ids_for_topic(" polity ", "JUDICIARY") == ["Jud1", "Jud2", "Jud3", "Jud4", "Jud5"]
    assert fts.is_free_topic_question("Jud5") and not fts.is_free_topic_question("Jud6")
    assert fts.free_counts_by_topic() == {"polity::parliament": 5, "polity::judiciary": 5}


def test_failed_refresh_keeps_last_good_list(monkeypatch, fake_db):
    _set_list(monkeypatch, {("polity", "parliament"): ["q1", "q2"]})
    monkeypatch.setattr(fts, "_loaded_at", time.time() - fts._TTL_S - 1)  # stale
    fake_db.queue_for("free_topic_questions", RuntimeError("db down"))
    monkeypatch.setattr(fts, "supabase", fake_db)
    assert fts.free_question_ids_for_topic("Polity", "Parliament") == ["q1", "q2"]
    # The next attempt waits about a minute instead of hammering the database.
    assert time.time() - fts._loaded_at < fts._TTL_S


def test_missing_table_means_empty_list(monkeypatch, fake_db):
    monkeypatch.setattr(fts, "_loaded_at", 0.0)
    fake_db.queue_for("free_topic_questions", RuntimeError('relation "free_topic_questions" does not exist'))
    monkeypatch.setattr(fts, "supabase", fake_db)
    assert fts.free_question_ids_for_topic("Polity", "Parliament") == []
    assert fts.free_counts_by_topic() == {}


# ── GET /topic-questions for a free student ──────────────

def test_free_student_gets_only_free_questions_in_order(app, client, monkeypatch, fake_db):
    _user(app)
    _free(monkeypatch)
    _set_list(monkeypatch, {("polity", "parliament"): ["q3", "q1", "q2"]})
    fake_db.queue(ExecuteResult(data=[
        {"id": "q1", "correct_answer": "A", "question_text": "one"},
        {"id": "q2", "correct_answer": "B", "question_text": "two (hidden since the list was built)"},
        {"id": "q3", "correct_answer": "C", "question_text": "three"},
    ]))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    monkeypatch.setattr(router_mod, "_row_is_public", lambda row, cols: row["id"] != "q2")
    monkeypatch.setattr(router_mod, "_sanitize_public_question_row", lambda row: dict(row))
    monkeypatch.setattr(router_mod, "_topic_first_page_questions", lambda **kw: {"total": 184})

    resp = client.get("/topic-questions", params={"subject": "Polity", "topic": "Parliament"})
    assert resp.status_code == 200
    body = resp.json()
    assert [q["id"] for q in body["questions"]] == ["q3", "q1"]
    assert all("correct_answer" not in q for q in body["questions"])
    assert body["free_sample"] is True
    assert body["has_more"] is False
    assert body["total"] == 2
    assert body["topic_total"] == 184
    assert body["locked_count"] == 182
    assert resp.headers["cache-control"].startswith("private")


def test_free_student_topic_without_free_questions_is_empty(app, client, monkeypatch):
    _user(app)
    _free(monkeypatch)
    monkeypatch.setattr(router_mod, "_topic_first_page_questions", lambda **kw: {"total": 18})
    resp = client.get("/topic-questions", params={"subject": "Professional Skill", "topic": "Aviation Security"})
    assert resp.status_code == 200
    body = resp.json()
    assert body["questions"] == [] and body["locked_count"] == 18 and body["free_sample"] is True


def test_free_student_never_gets_later_pages(app, client, monkeypatch):
    _user(app)
    _free(monkeypatch)
    _set_list(monkeypatch, {("polity", "parliament"): ["q1"]})
    monkeypatch.setattr(router_mod, "_topic_first_page_questions", lambda **kw: {"total": 184})
    resp = client.get("/topic-questions", params={"subject": "Polity", "topic": "Parliament", "offset": 20})
    assert resp.status_code == 200
    assert resp.json()["questions"] == []


def test_premium_student_still_gets_the_full_topic(app, client, monkeypatch):
    _user(app, uid="premium")
    monkeypatch.setattr(router_mod, "_get_subscription_cached", lambda uid: {"is_premium": True})
    monkeypatch.setattr(router_mod, "_topic_first_page_questions",
                        lambda **kw: {"questions": [{"id": f"q{i}"} for i in range(20)], "total": 184, "has_more": True})
    resp = client.get("/topic-questions", params={"subject": "Polity", "topic": "Parliament"})
    body = resp.json()
    assert len(body["questions"]) == 20 and body["has_more"] is True and "free_sample" not in body


# ── Answers and explanations ─────────────────────────────

def test_access_gate_allows_free_topic_question_only(monkeypatch):
    def _deny(user, name, year):
        raise HTTPException(403, "premium required")

    monkeypatch.setattr(router_mod, "_require_exam_access", _deny)
    monkeypatch.setattr(router_mod, "question_in_recent_daily_set", lambda user, qid: False)
    _set_list(monkeypatch, {("polity", "parliament"): ["free-q"]})
    router_mod._require_exam_access_or_daily({"uid": "u"}, "TSPSC GROUP 1", 2024, "free-q")
    with pytest.raises(HTTPException) as exc:
        router_mod._require_exam_access_or_daily({"uid": "u"}, "TSPSC GROUP 1", 2024, "other-q")
    assert exc.value.status_code == 403


def test_reveal_answers_includes_free_topic_question(app, client, monkeypatch, fake_db):
    _user(app)
    _free(monkeypatch)
    _set_list(monkeypatch, {("polity", "parliament"): ["q1"]})
    monkeypatch.setattr(router_mod, "_get_free_paper_ids", lambda: {"free-paper"})
    monkeypatch.setattr(router_mod, "_row_is_public", lambda row, cols: True)
    fake_db.queue(ExecuteResult(data=[
        {"id": "q1", "correct_answer": "a", "paper_id": "premium-paper"},
        {"id": "q2", "correct_answer": "b", "paper_id": "premium-paper"},
        {"id": "q3", "correct_answer": "c", "paper_id": "free-paper"},
    ]))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.post("/reveal-answers", json={"question_ids": ["q1", "q2", "q3"]})
    assert sorted(resp.json()["answers"]) == ["q1", "q3"]


def test_explanations_batch_for_free_student_skips_premium_questions(app, client, monkeypatch, fake_db):
    _user(app)
    _free(monkeypatch)
    _set_list(monkeypatch, {("polity", "parliament"): ["q1"]})
    monkeypatch.setattr(router_mod, "_get_free_paper_ids", lambda: {"free-paper"})
    fake_db.queue_for("explanations", ExecuteResult(data=[
        {"question_id": q, "explanation": f"Explanation {q}.", "source": "generated"} for q in ("q1", "q2", "q3")
    ]))
    fake_db.queue_for("questions", ExecuteResult(data=[
        {"id": "q1", "correct_answer": "A", "needs_review": False, "paper_id": "premium-paper"},
        {"id": "q2", "correct_answer": "A", "needs_review": False, "paper_id": "premium-paper"},
        {"id": "q3", "correct_answer": "A", "needs_review": False, "paper_id": "free-paper"},
    ]))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.post("/explanations/batch", json={"question_ids": ["q1", "q2", "q3"]})
    assert resp.json() == {"q1": "Explanation q1.", "q3": "Explanation q3."}
