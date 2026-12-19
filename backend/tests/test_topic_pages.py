"""Tests for the public topic-pages data (routers/topic_pages.py)."""
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from tests.conftest import ExecuteResult
from routers import topic_pages as mod


def make_row(i, **over):
    row = {
        "id": f"q{i}",
        "exam_name": ["TSPSC GROUP 1 PRELIMS", "APPSC GROUP 2 PRELIMS", "TSLPRB SI MAINS GS"][i % 3],
        "exam_year": 2018 + (i % 6),
        "question_number": i,
        "question_text": f"Which one of the following statements about the movement, item {i}, is correct?",
        "option_a": "First", "option_b": "Second", "option_c": "Third", "option_d": "Fourth",
        "correct_answer": "C",
        "answer_status": "verified",
        "subject": "History",
        "topic": "Telangana Movement",
        "question_type": "MCQ",
        "public_visibility": "visible",
        "needs_review": False,
        "has_image": False,
        "passage": None,
        "practice_ready": True,
        "canonical_subject": "History",
        "canonical_topic_family": "Telangana Movement",
        "canonical_subtopic_family": ["1969 agitation", "Mulki rules"][i % 2],
        "explanation_status": "generated",
        "structural_status": "valid",
        "flag_count": 0,
        "review_required": False,
    }
    row.update(over)
    return row


def rows(n=40, start=1, **over):
    return [make_row(i, **over) for i in range(start, start + n)]


def all_explained(ids):
    return {i: f"Because {i}." for i in ids}


@pytest.fixture(autouse=True)
def _isolate(monkeypatch, fake_db):
    mod._cache.update({"at": 0.0, "data": None})
    monkeypatch.setattr(mod, "supabase", fake_db)


# ── Pure helpers ────────────────────────────────────────────────────────────

def test_topic_key_skips_generic_and_missing():
    assert mod.topic_key(make_row(1)) == ("History", "Telangana Movement")
    assert mod.topic_key(make_row(1, canonical_topic_family="General")) is None
    assert mod.topic_key(make_row(1, canonical_topic_family=None)) is None
    assert mod.topic_key(make_row(1, canonical_subject="  ")) is None


def test_spread_takes_from_every_exam_in_turn():
    picked = mod.spread_across_exams(rows(30), 6)
    assert len(picked) == 6
    assert {r["exam_name"] for r in picked[:3]} == {
        "TSPSC GROUP 1 PRELIMS", "APPSC GROUP 2 PRELIMS", "TSLPRB SI MAINS GS"}
    assert mod.spread_across_exams([], 5) == []
    assert len(mod.spread_across_exams(rows(4), 10)) == 4


def test_spread_puts_verified_and_newer_first():
    a = make_row(1, exam_name="X", exam_year=2015)
    b = make_row(2, exam_name="X", exam_year=2023)
    c = make_row(3, exam_name="X", exam_year=2024, answer_status="unknown")
    assert [r["id"] for r in mod.spread_across_exams([a, b, c], 3)] == ["q2", "q1", "q3"]


def test_build_topic_page_counts_papers_subtopics_and_samples():
    topics = mod.build_topic_pages(rows(40), all_explained)
    assert len(topics) == 1
    t = topics[0]
    assert (t["subject"], t["topic"], t["total"]) == ("History", "Telangana Movement", 40)
    assert t["first_year"] == 2018 and t["last_year"] == 2023
    assert sum(p["count"] for p in t["papers"]) == 40
    assert {s["name"] for s in t["subtopics"]} == {"1969 agitation", "Mulki rules"}
    assert len(t["samples"]) == mod.TOPIC_SAMPLE_COUNT
    s = t["samples"][0]
    assert s["answer"] == "C" and s["explanation"].startswith("Because")
    assert s["exam_name"] and isinstance(s["exam_year"], int)
    assert "id" not in s


def test_small_hidden_or_unready_topics_are_left_out():
    few = rows(mod.MIN_TOPIC_QUESTIONS - 1)
    assert mod.build_topic_pages(few, all_explained) == []
    hidden = rows(40, public_visibility="hidden_quality")
    assert mod.build_topic_pages(hidden, all_explained) == []
    unready = rows(40, practice_ready=False)
    assert mod.build_topic_pages(unready, all_explained) == []


def test_topic_needs_enough_explained_samples():
    some = lambda ids: {i: "Why." for i in ids[: mod.MIN_TOPIC_SAMPLES - 1]}
    assert mod.build_topic_pages(rows(40), some) == []


@pytest.mark.parametrize("over", [
    {"answer_status": "unknown"},
    {"answer_status": "ai_inferred"},
    {"explanation_status": "contradiction"},
    {"structural_status": "invalid"},
    {"flag_count": 2},
    {"review_required": True},
    {"option_d": "first"},
    {"question_text": "Which one of these broken \ufffd characters is the right answer here?"},
])
def test_only_error_free_questions_are_shown(over):
    assert not mod.is_clean_sample(make_row(1, **over))
    assert mod.is_clean_sample(make_row(1))


def test_explanation_naming_another_answer_is_rejected():
    row = make_row(1)  # key C
    assert mod.is_clean_sample(row, "The correct answer is (C) because ...")
    assert not mod.is_clean_sample(row, "Hence the correct answer is (B).")
    assert mod.is_clean_sample(row, "No letter named here.")


def test_unsuitable_questions_never_become_samples():
    bad = rows(40, has_image=True)
    assert mod.build_topic_pages(bad, all_explained) == []


# ── Endpoint ────────────────────────────────────────────────────────────────

@pytest.fixture
def client():
    app = FastAPI()
    app.include_router(mod.router)
    return TestClient(app)


def test_endpoint_reads_and_caches(client, fake_db):
    data = rows(40)
    fake_db.queue_for("questions", ExecuteResult(data=data))
    fake_db.queue_for("explanations", ExecuteResult(data=[
        {"question_id": r["id"], "explanation": "Newest", "created_at": "2026-12-02"} for r in data
    ]))
    first = client.get("/meta/topic-pages")
    assert first.status_code == 200
    body = first.json()
    assert len(body["topics"]) == 1
    assert all(s["explanation"] == "Newest" for s in body["topics"][0]["samples"])
    assert "max-age" in first.headers["cache-control"]
    assert client.get("/meta/topic-pages").status_code == 200  # from the cache


def test_endpoint_503_when_database_fails_and_nothing_cached(client, fake_db):
    fake_db.queue_for("questions", RuntimeError("db down"))
    assert client.get("/meta/topic-pages").status_code == 503


def test_endpoint_keeps_last_good_copy(client, fake_db, monkeypatch):
    mod._cache.update({"at": 1.0, "data": {"generated_at": 1, "topics": []}})
    monkeypatch.setattr(mod, "_now", lambda: 1.0 + mod.CACHE_TTL_S + 5)
    fake_db.queue_for("questions", RuntimeError("db down"))
    assert client.get("/meta/topic-pages").json() == {"generated_at": 1, "topics": []}
