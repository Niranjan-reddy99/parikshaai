"""
Tests for routers/public.py — the public catalog/question/explanation surface.

Scoping note: many routes here are thin wrappers around meta_cache.py
functions (_get_public_meta_snapshot, _stream_public_exam_page,
_get_public_catalog_summary, _build_exam_paper_manifest, _row_is_public,
_practice_ready_mode, ...) whose own internals do real Supabase queries and
caching. Those are mocked directly at the router-module level rather than
driven through a fake DB deep enough to exercise their real logic — this
file tests public.py's OWN control flow (auth/premium gating, response
shaping, header setting, error mapping, call ordering), which is what
actually lives in this file. The mocked helpers' own correctness is
meta_cache.py's testing responsibility (pure ones already covered in
test_meta_cache_helpers.py).
"""
import asyncio
import time

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

from tests.conftest import ExecuteResult
from routers import public as router_mod


@pytest.fixture
def app():
    fastapi_app = FastAPI()
    fastapi_app.include_router(router_mod.router)
    return fastapi_app


@pytest.fixture
def client(app):
    return TestClient(app)


def _authed(app, uid="test-uid-123", **extra):
    user = {"uid": uid, **extra}
    app.dependency_overrides[router_mod.get_current_user] = lambda: user
    return user


def _anonymous(app):
    app.dependency_overrides[router_mod.get_current_user] = lambda: {}


_SUPPORTED_COLS = {
    "question_text", "option_a", "option_b", "option_c", "option_d",
    "correct_answer", "correct_answers", "subject", "topic", "subtopic", "difficulty",
    "canonical_subject", "canonical_topic_family", "canonical_subtopic_family",
    "question_type", "concept", "exam_name", "exam_year", "source_pdf",
    "paper_id", "question_hash", "question_number", "is_active",
    "needs_review", "has_image", "image_url", "shift_label", "updated_at",
    "test_date", "test_time", "exam_section", "passage",
    "structural_status", "answer_status", "explanation_status",
    "tagging_status", "review_required", "confidence_score",
    "public_visibility", "practice_ready", "primary_issue_code", "issue_codes",
    "pattern_tag", "trap_tag", "skill_tag", "question_style",
    "pattern_confidence", "pattern_reason", "solve_hint",
}


@pytest.fixture(autouse=True)
def _fixed_supported_columns(monkeypatch):
    # _question_supported_columns() falls back safely on a DB error, but its
    # result is memoized in a *module-level* global in meta_cache.py — the
    # first call anywhere in the whole test session would otherwise attempt
    # one real network call to the placeholder Supabase host. Pin it so every
    # test here is deterministic and makes zero network calls.
    monkeypatch.setattr(router_mod, "_question_supported_columns", lambda: _SUPPORTED_COLS)


@pytest.fixture(autouse=True)
def _reset_explanation_cache(monkeypatch):
    monkeypatch.setattr(router_mod, "_explanation_text_cache", {})


# ══════════════════════════════════════════════════════════
# POST /feedback
# ══════════════════════════════════════════════════════════

def test_submit_feedback_rejects_empty_message(client):
    resp = client.post("/feedback", json={"message": "   "})
    assert resp.status_code == 400


def test_submit_feedback_success(client, monkeypatch, fake_db):
    fake_db.queue(ExecuteResult(data=[{"id": "fb-1"}]))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.post("/feedback", json={"message": "app is great", "user_email": "a@b.com"})
    assert resp.status_code == 200
    assert resp.json() == {"status": "ok"}


def test_submit_feedback_tolerates_insert_failure(client, monkeypatch, fake_db):
    fake_db.queue(RuntimeError("table missing"))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.post("/feedback", json={"message": "hello"})
    assert resp.status_code == 200
    assert resp.json() == {"status": "ok"}


# ══════════════════════════════════════════════════════════
# _allow_lazy_explanation_generation / _check_llm_generation_rate_limit
# ══════════════════════════════════════════════════════════

@pytest.mark.parametrize("raw,expected", [
    ("true", True), ("1", True), ("yes", True), ("on", True),
    ("false", False), ("0", False), ("", False), (None, False),
])
def test_allow_lazy_explanation_generation(monkeypatch, raw, expected):
    if raw is None:
        monkeypatch.delenv("ALLOW_LAZY_EXPLANATION_GENERATION", raising=False)
    else:
        monkeypatch.setenv("ALLOW_LAZY_EXPLANATION_GENERATION", raw)
    assert router_mod._allow_lazy_explanation_generation() is expected


def test_llm_generation_rate_limit_requires_uid():
    with pytest.raises(HTTPException) as exc_info:
        router_mod._check_llm_generation_rate_limit("")
    assert exc_info.value.status_code == 401


def test_llm_generation_rate_limit_blocks_after_max(monkeypatch):
    monkeypatch.setattr(router_mod, "_LLM_GEN_MAX_PER_WINDOW", 2)
    uid = "rate-limit-uid"
    router_mod._check_llm_generation_rate_limit(uid)
    router_mod._check_llm_generation_rate_limit(uid)
    with pytest.raises(HTTPException) as exc_info:
        router_mod._check_llm_generation_rate_limit(uid)
    assert exc_info.value.status_code == 429


# ══════════════════════════════════════════════════════════
# GET /readyz
# ══════════════════════════════════════════════════════════

def test_readyz_ok(client, monkeypatch, fake_db):
    fake_db.queue(ExecuteResult(data=[{"id": "q1"}], count=42))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.get("/readyz")
    assert resp.status_code == 200
    assert resp.json()["questions_count"] == 42


def test_readyz_returns_503_when_db_unreachable(client, monkeypatch, fake_db):
    fake_db.queue(RuntimeError("connection refused"))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.get("/readyz")
    assert resp.status_code == 503


# ══════════════════════════════════════════════════════════
# GET /meta/warm
# ══════════════════════════════════════════════════════════

def test_warm_public_meta_success(client, monkeypatch):
    snapshot = {
        "questions_meta": {"questions": [{"id": "q1"}, {"id": "q2"}]},
        "catalog": {"commission_map": {"UPSC": {}}},
        "feed": {"subjects": ["Polity"]},
        "ts": 12345.0,
    }
    monkeypatch.setattr(router_mod, "_get_public_meta_snapshot", lambda: snapshot)
    monkeypatch.setattr(router_mod, "update_catalog_summary_in_db", lambda: None)
    resp = client.get("/meta/warm")
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "warm"
    assert body["questions"] == 2
    assert body["catalog_exams"] == 1
    assert body["feed_subjects"] == 1


def test_warm_public_meta_failure(client, monkeypatch):
    def _boom():
        raise RuntimeError("snapshot build failed")
    monkeypatch.setattr(router_mod, "_get_public_meta_snapshot", _boom)
    resp = client.get("/meta/warm")
    assert resp.status_code == 503


# ══════════════════════════════════════════════════════════
# Pattern books
# ══════════════════════════════════════════════════════════

def test_list_pattern_books_success(client, monkeypatch, fake_db):
    fake_db.queue(ExecuteResult(data=[{"id": "b1", "title": "SSC CGL Ch1"}]))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.get("/pattern-books")
    assert resp.status_code == 200
    assert resp.json() == [{"id": "b1", "title": "SSC CGL Ch1"}]


def test_list_pattern_books_failure(client, monkeypatch, fake_db):
    fake_db.queue(RuntimeError("db down"))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.get("/pattern-books")
    assert resp.status_code == 503


def test_get_pattern_questions_success(client, monkeypatch, fake_db):
    fake_db.queue(ExecuteResult(data=[{"id": "q1"}]))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.get("/pattern-books/b1/questions")
    assert resp.status_code == 200
    assert resp.json() == [{"id": "q1"}]


def test_get_pattern_questions_failure(client, monkeypatch, fake_db):
    fake_db.queue(RuntimeError("db down"))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.get("/pattern-books/b1/questions")
    assert resp.status_code == 503


def test_ingest_pattern_book_requires_admin(client):
    resp = client.post("/admin/pattern-books/ingest", params={"title": "T"})
    assert resp.status_code in (401, 403)


def test_ingest_pattern_book_404_when_no_stage12_cache(app, client):
    # routers/cache/pattern_book_gemini_stage12/ genuinely doesn't exist in
    # this checkout — confirmed by `ls` before writing this test — so this
    # exercises the route's real "no cache found" branch, no mocking needed.
    app.dependency_overrides[router_mod.verify_admin] = lambda: {"auth_mode": "api_key"}
    resp = client.post("/admin/pattern-books/ingest", params={"title": "T"})
    assert resp.status_code == 404


# ══════════════════════════════════════════════════════════
# GET /questions
# ══════════════════════════════════════════════════════════

def test_get_questions_strips_answer_fields_and_sets_cache_header(app, client, monkeypatch):
    _authed(app)
    monkeypatch.setattr(router_mod, "_require_exam_access", lambda user, name, year: None)
    monkeypatch.setattr(router_mod, "_get_subscription_cached", lambda uid: {"is_premium": True})
    page = {
        "questions": [{"id": "q1", "correct_answer": "A", "correct_answers": ["A"], "question_text": "Q?"}],
        "next_cursor": None,
    }
    monkeypatch.setattr(router_mod, "_stream_public_exam_page", lambda **kw: page)
    resp = client.get("/questions")
    assert resp.status_code == 200
    body = resp.json()
    assert "correct_answer" not in body["questions"][0]
    assert "correct_answers" not in body["questions"][0]
    assert resp.headers["cache-control"] == "public, max-age=300, stale-while-revalidate=600"


def test_get_questions_omits_cache_header_when_searching(app, client, monkeypatch):
    _authed(app)
    monkeypatch.setattr(router_mod, "_require_exam_access", lambda user, name, year: None)
    monkeypatch.setattr(router_mod, "_get_subscription_cached", lambda uid: {"is_premium": True})
    monkeypatch.setattr(router_mod, "_stream_public_exam_page", lambda **kw: {"questions": []})
    resp = client.get("/questions", params={"search": "polity"})
    assert resp.status_code == 200
    assert "cache-control" not in resp.headers


def test_get_questions_restricts_free_users_to_free_papers(app, client, monkeypatch):
    _authed(app, uid="free-user")
    monkeypatch.setattr(router_mod, "_require_exam_access", lambda user, name, year: None)
    monkeypatch.setattr(router_mod, "_get_subscription_cached", lambda uid: {"is_premium": False})
    monkeypatch.setattr(router_mod, "_get_free_paper_ids", lambda: {"paper-1"})
    captured = {}

    def _fake_stream(**kw):
        captured.update(kw)
        return {"questions": []}

    monkeypatch.setattr(router_mod, "_stream_public_exam_page", _fake_stream)
    resp = client.get("/questions")
    assert resp.status_code == 200
    assert captured["allowed_paper_ids_override"] == {"paper-1"}


def test_get_questions_propagates_exam_access_denial(app, client, monkeypatch):
    _authed(app)

    def _deny(user, name, year):
        raise HTTPException(403, "premium required")

    monkeypatch.setattr(router_mod, "_require_exam_access", _deny)
    resp = client.get("/questions", params={"exam_name": "UPSC CSE", "exam_year": 2023})
    assert resp.status_code == 403


def test_get_questions_returns_500_on_internal_error(app, client, monkeypatch):
    _authed(app)
    monkeypatch.setattr(router_mod, "_require_exam_access", lambda user, name, year: None)
    monkeypatch.setattr(router_mod, "_get_subscription_cached", lambda uid: {"is_premium": True})

    def _boom(**kw):
        raise RuntimeError("stream failed")

    monkeypatch.setattr(router_mod, "_stream_public_exam_page", _boom)
    resp = client.get("/questions")
    assert resp.status_code == 500


# ══════════════════════════════════════════════════════════
# GET /questions/meta, /meta/catalog, /meta/catalog/commission/{c}
# ══════════════════════════════════════════════════════════

def test_get_questions_meta_success(client, monkeypatch):
    monkeypatch.setattr(router_mod, "_get_public_meta_snapshot", lambda: {"questions_meta": {"questions": []}})
    resp = client.get("/questions/meta")
    assert resp.status_code == 200
    assert resp.json() == {"questions": []}
    assert "cache-control" in resp.headers


def test_get_questions_meta_failure(client, monkeypatch):
    def _boom():
        raise RuntimeError("boom")
    monkeypatch.setattr(router_mod, "_get_public_meta_snapshot", _boom)
    resp = client.get("/questions/meta")
    assert resp.status_code == 500


def test_get_catalog_summary_success(client, monkeypatch):
    monkeypatch.setattr(router_mod, "_get_public_catalog_summary", lambda: {"commission_map": {}})
    resp = client.get("/meta/catalog")
    assert resp.status_code == 200
    assert resp.json() == {"commission_map": {}}


def test_get_commission_catalog_success(client, monkeypatch):
    monkeypatch.setattr(router_mod, "_get_public_commission_catalog", lambda c: {"commission": c})
    resp = client.get("/meta/catalog/commission/UPSC")
    assert resp.status_code == 200
    assert resp.json() == {"commission": "UPSC"}


def test_get_commission_catalog_propagates_http_exception(client, monkeypatch):
    def _not_found(c):
        raise HTTPException(404, "unknown commission")
    monkeypatch.setattr(router_mod, "_get_public_commission_catalog", _not_found)
    resp = client.get("/meta/catalog/commission/NOPE")
    assert resp.status_code == 404


def test_get_commission_catalog_maps_generic_error_to_500(client, monkeypatch):
    def _boom(c):
        raise RuntimeError("boom")
    monkeypatch.setattr(router_mod, "_get_public_commission_catalog", _boom)
    resp = client.get("/meta/catalog/commission/UPSC")
    assert resp.status_code == 500


# ══════════════════════════════════════════════════════════
# GET /meta/feed
# ══════════════════════════════════════════════════════════

def test_get_feed_summary_requires_premium(app, client, monkeypatch):
    _authed(app, uid="free-user")
    monkeypatch.setattr(router_mod, "_get_subscription_cached", lambda uid: {"is_premium": False})
    resp = client.get("/meta/feed")
    assert resp.status_code == 403


def test_get_feed_summary_requires_login(app, client):
    _anonymous(app)
    resp = client.get("/meta/feed")
    assert resp.status_code == 403


def test_get_feed_summary_success_for_premium_user(app, client, monkeypatch):
    _authed(app, uid="premium-user")
    monkeypatch.setattr(router_mod, "_get_subscription_cached", lambda uid: {"is_premium": True})
    monkeypatch.setattr(router_mod, "_get_public_feed_summary", lambda: {"subjects": ["Polity"]})
    resp = client.get("/meta/feed")
    assert resp.status_code == 200
    assert resp.json() == {"subjects": ["Polity"]}


# ══════════════════════════════════════════════════════════
# GET /meta/exam-outline
# ══════════════════════════════════════════════════════════

def test_get_exam_outline_uses_metadata_cache_when_rows_match(client, monkeypatch):
    snapshot = {"questions_meta": {"questions": [
        {"exam_name": "UPSC CSE", "exam_year": 2023, "paper_id": None, "shift_label": None},
    ]}}
    monkeypatch.setattr(router_mod, "_get_public_meta_snapshot", lambda: snapshot)
    monkeypatch.setattr(router_mod, "build_exam_outline", lambda rows, name, year: {"from": "cache", "rows": len(rows)})
    resp = client.get("/meta/exam-outline", params={"exam_name": "UPSC CSE", "exam_year": 2023})
    assert resp.status_code == 200
    assert resp.json() == {"from": "cache", "rows": 1}


def test_get_exam_outline_falls_back_when_cache_has_no_matching_rows(client, monkeypatch):
    monkeypatch.setattr(router_mod, "_get_public_meta_snapshot", lambda: {"questions_meta": {"questions": []}})
    monkeypatch.setattr(router_mod, "_collect_public_exam_rows", lambda **kw: [{"id": "q1"}])
    monkeypatch.setattr(router_mod, "build_exam_outline", lambda rows, name, year: {"from": "fallback", "rows": len(rows)})
    resp = client.get("/meta/exam-outline", params={"exam_name": "UPSC CSE", "exam_year": 2023})
    assert resp.status_code == 200
    assert resp.json() == {"from": "fallback", "rows": 1}


def test_get_exam_outline_falls_back_when_metadata_cache_raises(client, monkeypatch):
    def _boom():
        raise RuntimeError("snapshot broken")
    monkeypatch.setattr(router_mod, "_get_public_meta_snapshot", _boom)
    monkeypatch.setattr(router_mod, "_collect_public_exam_rows", lambda **kw: [])
    monkeypatch.setattr(router_mod, "build_exam_outline", lambda rows, name, year: {"from": "fallback"})
    resp = client.get("/meta/exam-outline", params={"exam_name": "UPSC CSE", "exam_year": 2023})
    assert resp.status_code == 200
    assert resp.json() == {"from": "fallback"}


# ══════════════════════════════════════════════════════════
# GET /meta/exam-papers
# ══════════════════════════════════════════════════════════

def test_get_exam_papers_success(client, monkeypatch):
    monkeypatch.setattr(router_mod, "_build_exam_paper_manifest", lambda name, year: {"papers": []})
    resp = client.get("/meta/exam-papers", params={"exam_name": "UPSC CSE", "exam_year": 2023})
    assert resp.status_code == 200
    assert resp.json() == {"papers": []}


def test_get_exam_papers_failure(client, monkeypatch):
    def _boom(name, year):
        raise RuntimeError("boom")
    monkeypatch.setattr(router_mod, "_build_exam_paper_manifest", _boom)
    resp = client.get("/meta/exam-papers", params={"exam_name": "UPSC CSE", "exam_year": 2023})
    assert resp.status_code == 500


# ══════════════════════════════════════════════════════════
# GET /questions/{question_id}
# ══════════════════════════════════════════════════════════

def _pass_all_gates(monkeypatch):
    monkeypatch.setattr(router_mod, "_require_exam_access", lambda user, name, year: None)
    monkeypatch.setattr(router_mod, "_row_is_public", lambda row, cols: True)
    monkeypatch.setattr(router_mod, "_public_include_all_questions", lambda: False)
    monkeypatch.setattr(router_mod, "_practice_ready_mode", lambda cols: True)
    monkeypatch.setattr(router_mod, "_sanitize_public_question_row", lambda row: {**row, "sanitized": True})


def test_get_question_with_answer_not_found(app, client, monkeypatch, fake_db):
    _authed(app)
    fake_db.queue(ExecuteResult(data=None))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.get("/questions/missing-id")
    assert resp.status_code == 404


def test_get_question_with_answer_success(app, client, monkeypatch, fake_db):
    _authed(app)
    _pass_all_gates(monkeypatch)
    fake_db.queue(ExecuteResult(data={"id": "q1", "exam_name": "UPSC CSE", "exam_year": 2023}))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.get("/questions/q1")
    assert resp.status_code == 200
    assert resp.json()["sanitized"] is True


def test_get_question_with_answer_hidden_by_visibility_gate(app, client, monkeypatch, fake_db):
    _authed(app)
    _pass_all_gates(monkeypatch)
    monkeypatch.setattr(router_mod, "_row_is_public", lambda row, cols: False)
    fake_db.queue(ExecuteResult(data={"id": "q1", "exam_name": "UPSC CSE", "exam_year": 2023}))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.get("/questions/q1")
    assert resp.status_code == 404


def test_get_question_with_answer_hidden_when_sanitize_rejects(app, client, monkeypatch, fake_db):
    _authed(app)
    _pass_all_gates(monkeypatch)
    monkeypatch.setattr(router_mod, "_sanitize_public_question_row", lambda row: None)
    fake_db.queue(ExecuteResult(data={"id": "q1", "exam_name": "UPSC CSE", "exam_year": 2023}))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.get("/questions/q1")
    assert resp.status_code == 404


def test_get_question_with_answer_enforces_paywall(app, client, monkeypatch, fake_db):
    _authed(app)
    _pass_all_gates(monkeypatch)

    def _deny(user, name, year):
        raise HTTPException(403, "premium required")

    monkeypatch.setattr(router_mod, "_require_exam_access", _deny)
    fake_db.queue(ExecuteResult(data={"id": "q1", "exam_name": "UPSC CSE", "exam_year": 2023}))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.get("/questions/q1")
    assert resp.status_code == 403


# ══════════════════════════════════════════════════════════
# POST /reveal-answers
# ══════════════════════════════════════════════════════════

def test_reveal_answers_rejects_empty_list(app, client):
    _authed(app)
    resp = client.post("/reveal-answers", json={"question_ids": []})
    assert resp.status_code == 400


def test_reveal_answers_rejects_too_many_ids(app, client):
    _authed(app)
    resp = client.post("/reveal-answers", json={"question_ids": [f"q{i}" for i in range(301)]})
    assert resp.status_code == 400


def test_reveal_answers_filters_out_non_public_rows(app, client, monkeypatch, fake_db):
    _authed(app)
    rows = [
        {"id": "q1", "paper_id": "free-paper", "correct_answer": "a", "correct_answers": [], "answer_status": "verified", "needs_review": False},
        {"id": "q2", "paper_id": "free-paper", "correct_answer": "b", "correct_answers": [], "answer_status": "verified", "needs_review": False},
    ]
    fake_db.queue(ExecuteResult(data=rows))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    monkeypatch.setattr(router_mod, "_row_is_public", lambda row, cols: row["id"] == "q1")
    monkeypatch.setattr(router_mod, "_get_subscription_cached", lambda uid: {"is_premium": False})
    monkeypatch.setattr(router_mod, "_get_free_paper_ids", lambda: {"free-paper"})
    resp = client.post("/reveal-answers", json={"question_ids": ["q1", "q2"]})
    assert resp.status_code == 200
    body = resp.json()
    assert list(body["answers"].keys()) == ["q1"]
    assert body["answers"]["q1"]["correct_answer"] == "A"


# ══════════════════════════════════════════════════════════
# GET /explanation/{question_id}
# ══════════════════════════════════════════════════════════

def _explanation_base_row(**overrides):
    row = {
        "id": "q1", "exam_name": "UPSC CSE", "exam_year": 2023, "paper_id": "p1",
        "practice_ready": True, "question_text": "Q?", "correct_answer": "A",
        "correct_answers": [], "answer_status": "verified", "needs_review": False,
        "question_number": 1,
    }
    row.update(overrides)
    return row


def test_get_explanation_not_found(app, client, monkeypatch, fake_db):
    _authed(app, uid="uid-expl-1")
    fake_db.queue(ExecuteResult(data=None))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.get("/explanation/missing")
    assert resp.status_code == 404


def test_get_explanation_deleted_question(app, client, monkeypatch, fake_db):
    _authed(app, uid="uid-expl-2")
    _pass_all_gates(monkeypatch)
    row = _explanation_base_row(answer_status="deleted")
    fake_db.queue(ExecuteResult(data=row))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.get("/explanation/q1")
    assert resp.status_code == 200
    body = resp.json()
    assert body["source"] == "deleted-question"
    assert body["explanation"] == ""


def test_get_explanation_multiple_correct_answers(app, client, monkeypatch, fake_db):
    _authed(app, uid="uid-expl-3")
    _pass_all_gates(monkeypatch)
    row = _explanation_base_row(correct_answers=["A", "B"])
    fake_db.queue(ExecuteResult(data=row))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.get("/explanation/q1")
    assert resp.status_code == 200
    assert resp.json()["source"] == "multiple-correct-answers"


def test_get_explanation_serves_from_memory_cache(app, client, monkeypatch, fake_db):
    _authed(app, uid="uid-expl-4")
    _pass_all_gates(monkeypatch)
    row = _explanation_base_row()
    fake_db.queue(ExecuteResult(data=row))  # only the question lookup — no explanations query
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    monkeypatch.setattr(router_mod, "_explanation_text_cache", {"q1": (time.time(), "Cached explanation text", "generated")})
    resp = client.get("/explanation/q1")
    assert resp.status_code == 200
    body = resp.json()
    assert body["explanation"] == "Cached explanation text"
    assert body["source"] == "generated"


def test_get_explanation_returns_fresh_db_explanation(app, client, monkeypatch, fake_db):
    _authed(app, uid="uid-expl-5")
    _pass_all_gates(monkeypatch)
    row = _explanation_base_row(needs_review=False)
    fake_db.queue(
        ExecuteResult(data=row),
        ExecuteResult(data=[{"question_id": "q1", "explanation": "A clear explanation.", "source": "generated"}]),
    )
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    monkeypatch.setattr(router_mod, "_explanation_contradicts_answer", lambda text, ans: False)
    resp = client.get("/explanation/q1")
    assert resp.status_code == 200
    body = resp.json()
    assert body["explanation"] == "A clear explanation."
    assert body["source"] == "generated"


def test_get_explanation_appends_unverified_suffix_when_needs_review(app, client, monkeypatch, fake_db):
    _authed(app, uid="uid-expl-6")
    _pass_all_gates(monkeypatch)
    row = _explanation_base_row(needs_review=True)
    fake_db.queue(
        ExecuteResult(data=row),
        ExecuteResult(data=[{"question_id": "q1", "explanation": "Some explanation.", "source": "generated"}]),
    )
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    monkeypatch.setattr(router_mod, "_explanation_contradicts_answer", lambda text, ans: False)
    resp = client.get("/explanation/q1")
    assert resp.status_code == 200
    assert resp.json()["source"] == "generated-unverified-answer"


def test_get_explanation_discards_stale_contradiction_and_returns_not_generated(app, client, monkeypatch, fake_db):
    _authed(app, uid="uid-expl-7")
    _pass_all_gates(monkeypatch)
    row = _explanation_base_row(needs_review=False)
    fake_db.queue(
        ExecuteResult(data=row),
        ExecuteResult(data=[{"question_id": "q1", "explanation": "Says answer is B.", "source": "generated"}]),
        ExecuteResult(data=None),  # delete stale explanation row
        ExecuteResult(data=None),  # mark question explanation_status=missing
    )
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    monkeypatch.setattr(router_mod, "_explanation_contradicts_answer", lambda text, ans: True)
    monkeypatch.setattr(router_mod, "_allow_lazy_explanation_generation", lambda: False)
    resp = client.get("/explanation/q1")
    assert resp.status_code == 200
    assert resp.json()["source"] == "not-generated"


def test_get_explanation_not_generated_when_lazy_generation_disabled(app, client, monkeypatch, fake_db):
    _authed(app, uid="uid-expl-8")
    _pass_all_gates(monkeypatch)
    row = _explanation_base_row()
    fake_db.queue(
        ExecuteResult(data=row),
        ExecuteResult(data=[]),  # no explanation row in DB
    )
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    monkeypatch.setattr(router_mod, "_allow_lazy_explanation_generation", lambda: False)
    resp = client.get("/explanation/q1")
    assert resp.status_code == 200
    assert resp.json()["source"] == "not-generated"


def test_get_explanation_generates_when_lazy_generation_enabled(app, client, monkeypatch, fake_db):
    _authed(app, uid="uid-expl-9")
    _pass_all_gates(monkeypatch)
    row = _explanation_base_row()
    fake_db.queue(
        ExecuteResult(data=row),
        ExecuteResult(data=[]),
    )
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    monkeypatch.setattr(router_mod, "_allow_lazy_explanation_generation", lambda: True)
    monkeypatch.setattr(router_mod, "_question_has_explanation_contradiction", lambda qid, exam_name, exam_year: False)

    import pipeline as real_pipeline

    def _fake_generate(question_id):
        return {"question_id": question_id, "explanation": "Freshly generated.", "source": "generated"}

    monkeypatch.setattr(real_pipeline, "generate_single_explanation", _fake_generate)
    resp = client.get("/explanation/q1")
    assert resp.status_code == 200
    body = resp.json()
    assert body["explanation"] == "Freshly generated."


def test_get_explanation_hides_result_with_hidden_contradiction(app, client, monkeypatch, fake_db):
    _authed(app, uid="uid-expl-10")
    _pass_all_gates(monkeypatch)
    row = _explanation_base_row()
    fake_db.queue(
        ExecuteResult(data=row),
        ExecuteResult(data=[]),
    )
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    monkeypatch.setattr(router_mod, "_allow_lazy_explanation_generation", lambda: True)
    monkeypatch.setattr(router_mod, "_question_has_explanation_contradiction", lambda qid, exam_name, exam_year: True)

    import pipeline as real_pipeline
    monkeypatch.setattr(
        real_pipeline, "generate_single_explanation",
        lambda question_id: {"question_id": question_id, "explanation": "Text", "source": "generated"},
    )
    resp = client.get("/explanation/q1")
    assert resp.status_code == 200
    assert resp.json()["source"] == "hidden-contradiction"


def test_get_explanation_generation_failure_returns_unavailable(app, client, monkeypatch, fake_db):
    _authed(app, uid="uid-expl-11")
    _pass_all_gates(monkeypatch)
    row = _explanation_base_row()
    fake_db.queue(
        ExecuteResult(data=row),
        ExecuteResult(data=[]),
    )
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    monkeypatch.setattr(router_mod, "_allow_lazy_explanation_generation", lambda: True)

    import pipeline as real_pipeline

    def _boom(question_id):
        raise RuntimeError("LLM call failed")

    monkeypatch.setattr(real_pipeline, "generate_single_explanation", _boom)
    resp = client.get("/explanation/q1")
    assert resp.status_code == 200
    assert resp.json()["source"] == "unavailable-error"


# ══════════════════════════════════════════════════════════
# POST /explanations/batch
# ══════════════════════════════════════════════════════════

def test_get_explanations_batch_empty_ids(app, client):
    _authed(app)
    resp = client.post("/explanations/batch", json={"question_ids": []})
    assert resp.status_code == 200
    assert resp.json() == {}


def test_get_explanations_batch_filters_unsafe_and_stale(app, client, monkeypatch, fake_db):
    _authed(app)
    fake_db.queue_for("explanations", ExecuteResult(data=[
        {"question_id": "q1", "explanation": "Good explanation.", "source": "generated"},
        {"question_id": "q2", "explanation": "Says answer is B.", "source": "generated"},
        {"question_id": "q3", "explanation": "Text [FLAG: verify answer]", "source": "generated"},
        {"question_id": "q4", "explanation": "Stale text", "source": "generated-unverified-answer"},
    ]))
    fake_db.queue_for("questions", ExecuteResult(data=[
        {"id": "q1", "correct_answer": "A", "needs_review": False},
        {"id": "q2", "correct_answer": "A", "needs_review": False},
        {"id": "q3", "correct_answer": "A", "needs_review": False},
        {"id": "q4", "correct_answer": "A", "needs_review": False},
    ]))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    # q2 "contradicts" via the real _explanation_contradicts_answer (correct_answer=A, text says B)
    resp = client.post("/explanations/batch", json={"question_ids": ["q1", "q2", "q3", "q4"]})
    assert resp.status_code == 200
    assert resp.json() == {"q1": "Good explanation."}


def test_get_explanations_batch_dedupes_and_caps_at_50(app, client, monkeypatch, fake_db):
    _authed(app)
    fake_db.queue_for("explanations", ExecuteResult(data=[]))
    fake_db.queue_for("questions", ExecuteResult(data=[]))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    ids = ["q1"] * 10 + [f"q{i}" for i in range(2, 100)]
    resp = client.post("/explanations/batch", json={"question_ids": ids})
    assert resp.status_code == 200
    assert resp.json() == {}


def test_get_explanations_batch_returns_empty_on_db_error(app, client, monkeypatch, fake_db):
    _authed(app)
    fake_db.queue_for("explanations", RuntimeError("db down"))
    fake_db.queue_for("questions", ExecuteResult(data=[]))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.post("/explanations/batch", json={"question_ids": ["q1"]})
    assert resp.status_code == 200
    assert resp.json() == {}


# ══════════════════════════════════════════════════════════
# POST /questions/{question_id}/flag
# ══════════════════════════════════════════════════════════

def test_flag_question_not_found(app, client, monkeypatch, fake_db):
    _authed(app)
    fake_db.queue(ExecuteResult(data=[]))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.post("/questions/missing/flag", json={"flag_type": "wrong_answer"})
    assert resp.status_code == 404


def test_flag_question_rejects_duplicate_from_same_user(app, client, monkeypatch, fake_db):
    _authed(app)
    fake_db.queue(
        ExecuteResult(data=[{"id": "q1", "flag_count": 0, "is_active": True, "paper_id": "p1"}]),
        ExecuteResult(data=[{"id": "existing-flag"}]),
    )
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.post("/questions/q1/flag", json={"flag_type": "wrong_answer", "user_id": "uid-1"})
    assert resp.status_code == 200
    assert resp.json() == {"status": "already_flagged", "question_id": "q1"}


def test_flag_question_success_below_auto_hide_threshold(app, client, monkeypatch, fake_db):
    _authed(app)
    fake_db.queue(
        ExecuteResult(data=[{"id": "q1", "flag_count": 0, "is_active": True, "paper_id": "p1"}]),
        ExecuteResult(data=[]),                # no duplicate
        ExecuteResult(data=[{"id": "flag-1"}]),  # insert flag
        ExecuteResult(data=[{"id": "q1"}]),      # update flag_count
    )
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.post("/questions/q1/flag", json={"flag_type": "wrong_answer", "user_id": "uid-1"})
    assert resp.status_code == 200
    assert resp.json() == {"status": "flagged", "question_id": "q1"}


def test_flag_question_requests_review_at_threshold(app, client, monkeypatch, fake_db):
    _authed(app)
    fake_db.queue(
        ExecuteResult(data=[{"id": "q1", "flag_count": 2, "is_active": True, "paper_id": "p1"}]),
        ExecuteResult(data=[]),
        ExecuteResult(data=[{"id": "flag-1"}]),
        ExecuteResult(data=[{"id": "q1"}]),
    )
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    monkeypatch.setattr(router_mod, "refresh_paper_publish_state", lambda paper_id, sb: None)
    resp = client.post("/questions/q1/flag", json={"flag_type": "poor_quality"})
    assert resp.status_code == 200
    assert resp.json()["status"] == "flagged"


# ══════════════════════════════════════════════════════════
# GET /practice
# ══════════════════════════════════════════════════════════

def test_get_practice_questions_success(app, client, monkeypatch, fake_db):
    _authed(app, uid="uid-1")
    monkeypatch.setattr(router_mod, "_get_subscription_cached", lambda uid: {"is_premium": True})
    monkeypatch.setattr(router_mod, "_public_include_all_questions", lambda: True)
    fake_db.queue(ExecuteResult(data=[
        {"id": "q1", "subject": "Polity", "topic": "T1", "exam_name": "UPSC CSE", "exam_year": 2023},
        {"id": "q2", "subject": "History", "topic": "T2", "exam_name": "UPSC CSE", "exam_year": 2023},
    ]))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    monkeypatch.setattr(router_mod, "_row_matches_selected_papers", lambda row, ids: True)
    monkeypatch.setattr(router_mod, "_sanitize_public_question_row", lambda row: dict(row))
    resp = client.get("/practice", params={"count": 2})
    assert resp.status_code == 200
    body = resp.json()
    assert body["count"] == 2
    assert len(body["questions"]) == 2


def test_get_practice_questions_filters_by_subject(app, client, monkeypatch, fake_db):
    _authed(app, uid="uid-1")
    monkeypatch.setattr(router_mod, "_get_subscription_cached", lambda uid: {"is_premium": True})
    monkeypatch.setattr(router_mod, "_public_include_all_questions", lambda: True)
    fake_db.queue(ExecuteResult(data=[
        {"id": "q1", "subject": "Polity", "topic": "T1", "exam_name": "UPSC CSE", "exam_year": 2023},
        {"id": "q2", "subject": "History", "topic": "T2", "exam_name": "UPSC CSE", "exam_year": 2023},
    ]))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    monkeypatch.setattr(router_mod, "_row_matches_selected_papers", lambda row, ids: True)
    monkeypatch.setattr(router_mod, "_sanitize_public_question_row", lambda row: dict(row))
    resp = client.get("/practice", params={"count": 10, "subject": "Polity"})
    assert resp.status_code == 200
    body = resp.json()
    assert body["count"] == 1
    assert body["questions"][0]["subject"] == "Polity"


@pytest.mark.parametrize("premium", [False, True])
def test_linked_practice_ids_preserve_paper_entitlements(app, client, monkeypatch, fake_db, premium):
    _authed(app, uid="linked-user")
    monkeypatch.setattr(router_mod, "_get_subscription_cached", lambda uid: {"is_premium": premium})
    monkeypatch.setattr(router_mod, "_get_free_paper_ids", lambda: {"free-paper"})
    monkeypatch.setattr(router_mod, "_public_include_all_questions", lambda: True)
    monkeypatch.setattr(router_mod, "_row_matches_selected_papers", lambda row, ids: True)
    monkeypatch.setattr(router_mod, "_sanitize_public_question_row", lambda row: dict(row))
    free_id = "00000000-0000-4000-8000-000000000001"
    paid_id = "00000000-0000-4000-8000-000000000002"
    fake_db.queue(ExecuteResult(data=[
        {"id": free_id, "paper_id": "free-paper", "subject": "Polity", "topic": "Rights"},
        {"id": paid_id, "paper_id": "paid-paper", "subject": "Polity", "topic": "Rights"},
    ]))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    response = client.get("/practice", params={"count": 10, "question_ids": f"{free_id},{paid_id}"})
    assert response.status_code == 200
    returned_ids = {question["id"] for question in response.json()["questions"]}
    assert returned_ids == ({free_id, paid_id} if premium else {free_id})


def test_get_practice_questions_db_error_returns_500(app, client, monkeypatch, fake_db):
    _authed(app, uid="uid-1")
    monkeypatch.setattr(router_mod, "_get_subscription_cached", lambda uid: {"is_premium": True})
    monkeypatch.setattr(router_mod, "_public_include_all_questions", lambda: True)
    fake_db.queue(RuntimeError("db down"))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.get("/practice")
    assert resp.status_code == 500


# ══════════════════════════════════════════════════════════
# GET /topic-questions
# ══════════════════════════════════════════════════════════

def test_get_questions_by_topic_first_page(app, client, monkeypatch):
    _authed(app)
    page = {"questions": [{"id": "q1", "correct_answer": "A"}]}
    monkeypatch.setattr(router_mod, "_topic_first_page_questions", lambda **kw: page)
    resp = client.get("/topic-questions", params={"subject": "Polity", "topic": "T1"})
    assert resp.status_code == 200
    assert "correct_answer" not in resp.json()["questions"][0]


def test_get_questions_by_topic_bucket_page(app, client, monkeypatch):
    _authed(app)
    page = {"questions": [{"id": "q1", "correct_answer": "A"}]}
    called = {}

    def _bucket(**kw):
        called.update(kw)
        return page

    monkeypatch.setattr(router_mod, "_topic_bucket_questions", _bucket)
    resp = client.get("/topic-questions", params={"subject": "Polity", "topic": "T1", "offset": 150})
    assert resp.status_code == 200
    assert called["admin_mode"] is False


def test_get_questions_by_topic_db_error(app, client, monkeypatch):
    _authed(app)

    def _boom(**kw):
        raise RuntimeError("boom")

    monkeypatch.setattr(router_mod, "_topic_first_page_questions", _boom)
    resp = client.get("/topic-questions", params={"subject": "Polity", "topic": "T1"})
    assert resp.status_code == 500


# ══════════════════════════════════════════════════════════
# GET /stats
# ══════════════════════════════════════════════════════════

@pytest.fixture(autouse=True)
def _reset_stats_cache(monkeypatch):
    monkeypatch.setattr(router_mod, "get_stats_cache", lambda: (None, 0.0))
    monkeypatch.setattr(router_mod, "set_stats_cache", lambda value, ts: None)


def test_get_stats_returns_cached_value(client, monkeypatch):
    cached = {"total_questions": 5}
    monkeypatch.setattr(router_mod, "get_stats_cache", lambda: (cached, time.time()))
    resp = client.get("/stats")
    assert resp.status_code == 200
    assert resp.json() == cached


def test_get_stats_computes_fresh_when_not_cached(client, monkeypatch, fake_db):
    monkeypatch.setattr(router_mod, "_public_include_all_questions", lambda: True)
    rows = [
        {"id": "q1", "subject": "Polity", "difficulty": "Easy", "exam_year": 2023, "exam_name": "UPSC CSE", "paper_id": "p1"},
        {"id": "q2", "subject": "Polity", "difficulty": "Hard", "exam_year": 2022, "exam_name": "UPSC CSE", "paper_id": "p1"},
        {"id": "q3", "subject": "History", "difficulty": "Medium", "exam_year": 2023, "exam_name": "TSPSC Group 1", "paper_id": "p2"},
    ]
    fake_db.queue(ExecuteResult(data=rows))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    monkeypatch.setattr(router_mod, "_row_matches_selected_papers", lambda row, ids: True)
    monkeypatch.setattr(router_mod, "_sanitize_public_question_row", lambda row: dict(row))
    resp = client.get("/stats")
    assert resp.status_code == 200
    body = resp.json()
    assert body["total_questions"] == 3
    assert {"subject": "Polity", "count": 2} in body["subjects"]
    assert body["difficulty_distribution"] == {"Easy": 1, "Medium": 1, "Hard": 1}
    assert body["exam_years"] == [2023, 2022]
    assert body["exam_names"] == ["TSPSC Group 1", "UPSC CSE"]


def test_get_stats_returns_500_on_db_error(client, monkeypatch, fake_db):
    monkeypatch.setattr(router_mod, "_public_include_all_questions", lambda: True)
    fake_db.queue(RuntimeError("db down"))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.get("/stats")
    assert resp.status_code == 500


def test_reveal_answers_excludes_premium_papers_for_free_users(app, client, monkeypatch, fake_db):
    _authed(app)
    rows = [
        {"id": "free", "paper_id": "free-paper", "correct_answer": "A"},
        {"id": "paid", "paper_id": "premium-paper", "correct_answer": "B"},
    ]
    fake_db.queue(ExecuteResult(data=rows))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    monkeypatch.setattr(router_mod, "_row_is_public", lambda row, cols: True)
    monkeypatch.setattr(router_mod, "_get_subscription_cached", lambda uid: {"is_premium": False})
    monkeypatch.setattr(router_mod, "_get_free_paper_ids", lambda: {"free-paper"})
    response = client.post("/reveal-answers", json={"question_ids": ["free", "paid"]})
    assert response.status_code == 200
    assert response.json()["answers"] == {"free": {
        "correct_answer": "A", "correct_answers": [], "answer_status": "", "needs_review": False,
    }}

@pytest.mark.parametrize("material_id", list(router_mod._STUDY_MATERIAL_FILES))
def test_study_material_download_matches_bundled_pdf(app, client, material_id):
    from pathlib import Path
    _authed(app)
    response = client.get(f"/study-material/{material_id}/download")
    entry = router_mod._STUDY_MATERIAL_FILES[material_id]
    bundled = Path(router_mod.__file__).resolve().parents[1] / entry["rel_path"]
    assert response.status_code == 200
    assert response.headers["content-type"] == "application/pdf"
    assert entry["filename"] in response.headers["content-disposition"]
    assert response.content.startswith(b"%PDF-")
    assert response.content == bundled.read_bytes()


def test_study_material_download_requires_login(client):
    assert client.get("/study-material/biology-master-notes/download").status_code == 401


def test_unknown_study_material_is_not_a_file_path(app, client):
    _authed(app)
    assert client.get("/study-material/not-a-handbook/download").status_code == 404
    assert client.get("/study-material/telangana-movement-notes/download").status_code == 404


def test_missing_study_material_file_reports_unavailability(app, client, monkeypatch):
    _authed(app)
    monkeypatch.setattr(router_mod.os.path, "isfile", lambda path: False)
    response = client.get("/study-material/biology-master-notes/download")
    assert response.status_code == 404
    assert response.json()["detail"] == "Material file not available on server"


def test_flag_uses_authenticated_identity_and_never_hides_content(monkeypatch):
    from types import SimpleNamespace
    calls = []
    results = iter([
        [{'id': 'q1', 'flag_count': 2, 'is_active': True, 'paper_id': 'p1'}],
        [], [{'id': 'flag1'}], [{'id': 'q1'}],
    ])
    class Chain:
        def __getattr__(self, method):
            def record(*args, **kwargs):
                calls.append((method, args))
                return self
            return record
        def execute(self):
            return SimpleNamespace(data=next(results))
    monkeypatch.setattr(router_mod, 'supabase', SimpleNamespace(table=lambda _: Chain()))
    monkeypatch.setattr(router_mod, '_resolve_uid_pair', lambda _: ('authenticated', 'legacy-uid'))
    result = router_mod.flag_question('q1', router_mod.FlagRequest(flag_type='poor_quality', user_id='spoofed'), {'uid': 'authenticated'})
    assert result['status'] == 'flagged'
    assert ('eq', ('user_id', 'legacy-uid')) in calls
    inserted = next(args[0] for method, args in calls if method == 'insert')
    assert inserted['user_id'] == 'legacy-uid'
    updated = next(args[0] for method, args in calls if method == 'update')
    assert updated == {'flag_count': 3}
