"""Tests for the public paper-pages data (routers/paper_pages.py)."""
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from tests.conftest import ExecuteResult
from routers import paper_pages as mod

SUBJECTS = ["History", "Polity", "Geography", "Economy"]


def make_row(i, **over):
    row = {
        "id": f"q{i}",
        "exam_name": "APPSC GROUP 2 PRELIMS",
        "exam_year": 2023,
        "question_number": i,
        "question_text": f"Which one of the following statements about topic number {i} is correct?",
        "option_a": "First", "option_b": "Second", "option_c": "Third", "option_d": "Fourth",
        "correct_answer": "B",
        "answer_status": "verified",
        "subject": SUBJECTS[i % len(SUBJECTS)],
        "topic": f"Topic {i % 3}",
        "question_type": "MCQ",
        "public_visibility": "visible",
        "needs_review": False,
        "has_image": False,
        "passage": None,
    }
    row.update(over)
    return row


def paper(n=40, **over):
    return [make_row(i, **over) for i in range(1, n + 1)]


@pytest.fixture(autouse=True)
def _isolate(monkeypatch, fake_db):
    mod._cache.update({"at": 0.0, "data": None})
    monkeypatch.setattr(mod, "supabase", fake_db)
    # The free list lives in subscriptions.py; tests that need it set their own.
    monkeypatch.setattr(mod, "_free_paper_keys", lambda: None)


# ── Pure helpers ────────────────────────────────────────────────────────────

@pytest.mark.parametrize("text,qtype,expected", [
    ("Consider the following statements: 1. ... 2. ...", "MCQ", "statement"),
    ("How many of the above are correct?", "MCQ", "howMany"),
    ("Match the following: List-I ... List-II ...", "MCQ", "match"),
    ("Assertion (A): ... Reason (R): ...", "MCQ", "assertion"),
    ("Who wrote Romaka Siddhanta?", "MCQ", "direct"),
    ("Pick the right pair", "Match", "match"),
])
def test_detect_format(text, qtype, expected):
    assert mod.detect_format({"question_text": text, "question_type": qtype}) == expected


def test_hidden_questions_are_not_counted():
    assert mod.is_visible({"public_visibility": "visible"})
    assert mod.is_visible({"public_visibility": None})
    assert not mod.is_visible({"public_visibility": "hidden_quality"})
    assert not mod.is_visible({"public_visibility": "hidden_structural"})


@pytest.mark.parametrize("over", [
    {"has_image": True},
    {"needs_review": True},
    {"passage": "Read the passage"},
    {"correct_answer": "E"},
    {"answer_status": "ai_inferred"},
    {"question_text": "Too short?"},
    {"question_text": "Study the figure and choose the right option for this question"},
    {"option_c": ""},
    {"subject": "Quantitative Aptitude"},
])
def test_unsuitable_questions_are_not_samples(over):
    assert not mod.is_sample_candidate(make_row(1, **over))


def test_reasoning_allowed_only_when_asked():
    row = make_row(1, subject="Logical Reasoning")
    assert not mod.is_sample_candidate(row)
    assert mod.is_sample_candidate(row, allow_any_subject=True)


def test_spread_covers_every_subject_in_paper_order():
    rows = paper(40)
    picked = mod.spread_across_subjects(rows, 8, SUBJECTS)
    assert len(picked) == 8
    assert {r["subject"] for r in picked} == set(SUBJECTS)
    numbers = [r["question_number"] for r in picked]
    assert numbers == sorted(numbers)
    assert len(set(numbers)) == 8


def test_spread_handles_empty_and_small_inputs():
    assert mod.spread_across_subjects([], 10, SUBJECTS) == []
    assert len(mod.spread_across_subjects(paper(3), 10, SUBJECTS)) == 3


def test_summary_counts_subjects_topics_and_formats():
    rows = paper(40)
    rows[0]["question_text"] = "Consider the following statements about this question"
    summary = mod.summarise_paper(rows)
    assert summary["total"] == 40
    assert sum(s["count"] for s in summary["subjects"]) == 40
    assert summary["formats"]["statement"] == 1
    assert summary["formats"]["direct"] == 39
    assert all(t["count"] >= 2 for t in summary["topics"])
    assert len(summary["topics"]) <= 8


def test_build_gives_ten_samples_with_answers_and_skips_tiny_papers():
    rows = paper(40) + [make_row(100 + i, exam_name="TINY PAPER", id=f"t{i}") for i in range(5)]
    papers = mod.build_paper_pages(rows, lambda ids: {i: f"Because {i}" for i in ids})
    assert [p["exam_name"] for p in papers] == ["APPSC GROUP 2 PRELIMS"]
    p = papers[0]
    assert p["total"] == 40
    assert len(p["samples"]) == mod.SAMPLE_COUNT
    s = p["samples"][0]
    assert s["answer"] == "B"
    assert set(s["options"]) == {"A", "B", "C", "D"}
    assert s["explanation"].startswith("Because")
    assert s["unofficial"] is False
    # Never more than the samples' answers leave the backend.
    assert "correct_answer" not in s


def test_samples_need_an_explanation():
    rows = paper(40)
    with_expl = {r["id"] for r in rows[:4]}
    papers = mod.build_paper_pages(rows, lambda ids: {i: "Why" for i in ids if i in with_expl})
    assert len(papers[0]["samples"]) <= 4


def test_unofficial_answers_used_only_when_too_few_verified():
    rows = paper(40, answer_status="unknown")
    papers = mod.build_paper_pages(rows, lambda ids: {i: "Why" for i in ids})
    assert papers[0]["samples"]
    assert all(s["unofficial"] for s in papers[0]["samples"])

    mixed = paper(40)
    for r in mixed[:5]:
        r["answer_status"] = "unknown"
    papers = mod.build_paper_pages(mixed, lambda ids: {i: "Why" for i in ids})
    assert not any(s["unofficial"] for s in papers[0]["samples"])


# ── Endpoint ────────────────────────────────────────────────────────────────

@pytest.fixture
def client():
    app = FastAPI()
    app.include_router(mod.router)
    return TestClient(app)


def test_endpoint_reads_pages_and_caches(client, fake_db):
    rows = paper(40)
    fake_db.queue_for("questions", ExecuteResult(data=rows))
    fake_db.queue_for("explanations", ExecuteResult(data=[
        {"question_id": r["id"], "explanation": "Newest", "created_at": "2026-12-02"} for r in rows
    ] + [{"question_id": rows[0]["id"], "explanation": "Older", "created_at": "2026-01-01"}]))

    first = client.get("/meta/paper-pages")
    assert first.status_code == 200
    body = first.json()
    assert len(body["papers"]) == 1
    assert len(body["papers"][0]["samples"]) == 10
    assert all(s["explanation"] == "Newest" for s in body["papers"][0]["samples"])
    assert "max-age" in first.headers["cache-control"]

    # Second call comes from the cache: no more queued database results needed.
    assert client.get("/meta/paper-pages").status_code == 200


def test_endpoint_returns_503_when_database_fails_and_nothing_cached(client, fake_db):
    fake_db.queue_for("questions", RuntimeError("db down"))
    assert client.get("/meta/paper-pages").status_code == 503


def test_endpoint_keeps_last_good_copy_when_rebuild_fails(client, fake_db, monkeypatch):
    mod._cache.update({"at": 1.0, "data": {"generated_at": 1, "papers": []}})
    monkeypatch.setattr(mod, "_now", lambda: 1.0 + mod.CACHE_TTL_S + 5)
    fake_db.queue_for("questions", RuntimeError("db down"))
    resp = client.get("/meta/paper-pages")
    assert resp.status_code == 200
    assert resp.json() == {"generated_at": 1, "papers": []}


# ── Free flags ──────────────────────────────────────────────────────────────

def test_free_flags_mark_each_paper_and_leave_cache_alone():
    data = {"generated_at": 1, "papers": [
        {"exam_name": "TSLPRB  Constable Prelims", "exam_year": 2022},
        {"exam_name": "TSLPRB Constable Mains", "exam_year": 2022},
    ]}
    out = mod.with_free_flags(data, frozenset({("tslprb constable prelims", 2022)}))
    assert [p["free"] for p in out["papers"]] == [True, False]
    assert "free" not in data["papers"][0]


def test_free_flags_unknown_when_free_list_unreadable():
    out = mod.with_free_flags({"papers": [{"exam_name": "X", "exam_year": 2020}]}, None)
    assert out["papers"][0]["free"] is None


def test_endpoint_adds_free_flags(client, fake_db, monkeypatch):
    rows = paper(40)
    fake_db.queue_for("questions", ExecuteResult(data=rows))
    fake_db.queue_for("explanations", ExecuteResult(data=[
        {"question_id": r["id"], "explanation": "Text", "created_at": "2026-12-02"} for r in rows
    ]))
    monkeypatch.setattr(mod, "_free_paper_keys", lambda: frozenset({("appsc group 2 prelims", 2023)}))
    body = client.get("/meta/paper-pages").json()
    assert body["papers"][0]["free"] is True
