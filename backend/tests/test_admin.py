"""
Tests for routers/admin.py — the largest router (62 routes): PDF upload
pipeline, pattern-book AI extraction pilots, question CRUD/repair, taxonomy
tools, jobs, flags, catalog/meta admin views.

Scoping, consistent with test_public.py: heavy external calls (extractor
pipeline functions, the Gemini client, background job execution) are mocked
at the module-attribute level. This file tests admin.py's own orchestration
— validation, branching, DB call sequencing, error mapping — not the
internals of the pipeline/extractor modules it calls into.

Every route here is gated by `dependencies=[Depends(verify_admin)]`, always
the same dependency object, so "requires admin" is exercised a couple of
times (not once per route) — verify_admin's own logic already has direct
coverage in test_auth_helpers.py. Every other test authenticates as admin
via dependency_overrides so it can reach the route's real logic.
"""
import json
import shutil
import time
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from tests.conftest import ExecuteResult
from routers import admin as router_mod


@pytest.fixture
def app():
    fastapi_app = FastAPI()
    fastapi_app.include_router(router_mod.router)
    fastapi_app.dependency_overrides[router_mod.verify_admin] = lambda: {"auth_mode": "api_key"}
    return fastapi_app


@pytest.fixture
def client(app):
    return TestClient(app)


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
    monkeypatch.setattr(router_mod, "_question_supported_columns", lambda: _SUPPORTED_COLS)


@pytest.fixture(autouse=True)
def _cleanup_report_cache_dirs():
    # _load_latest_or_named_json_artifact does directory.mkdir(exist_ok=True)
    # as a real side effect before raising 404 for "no reports found" — that's
    # genuine route behavior worth exercising unmocked, but it litters empty
    # dirs under routers/cache/ on disk. Clean up afterward.
    yield
    cache_root = Path(__file__).resolve().parent.parent / "routers" / "cache"
    if cache_root.exists():
        shutil.rmtree(cache_root, ignore_errors=True)


def test_admin_route_requires_admin_auth():
    app_no_override = FastAPI()
    app_no_override.include_router(router_mod.router)
    resp = TestClient(app_no_override).get("/admin/pattern-tag-values")
    assert resp.status_code in (401, 403)


# ══════════════════════════════════════════════════════════
# Pattern-book pilot routes — admin-gating + validation branches.
# These are dev/pilot tools with real file I/O; happy paths that require a
# genuine PDF are out of scope here (mocking PDF bytes convincingly enough
# to drive PyMuPDF/classify_pattern_book_pdf would test the mock, not the
# route). The validation/error branches below are real, cheap, and valuable.
# ══════════════════════════════════════════════════════════

def test_classify_pages_requires_file_or_path(client):
    resp = client.post("/admin/pattern-book/classify-pages")
    assert resp.status_code == 400


def test_classify_pages_rejects_non_pdf_upload(client):
    resp = client.post(
        "/admin/pattern-book/classify-pages",
        files={"file": ("notes.txt", b"hello", "text/plain")},
    )
    assert resp.status_code == 400


def test_classify_pages_rejects_path_traversal(client):
    resp = client.post(
        "/admin/pattern-book/classify-pages",
        data={"pdf_path": "/etc/passwd"},
    )
    assert resp.status_code == 400


def test_classify_pages_404_when_path_does_not_exist(client):
    allowed_base = Path(__file__).resolve().parent.parent / "routers" / "uploads"
    fake_path = allowed_base / "does-not-exist.pdf"
    resp = client.post(
        "/admin/pattern-book/classify-pages",
        data={"pdf_path": str(fake_path)},
    )
    assert resp.status_code == 404


def test_extract_raw_blocks_requires_file_or_path(client):
    resp = client.post("/admin/pattern-book/extract-raw-blocks")
    assert resp.status_code == 400


def test_gemini_question_pilot_requires_file_or_path(client):
    resp = client.post("/admin/pattern-book/gemini-question-pilot")
    assert resp.status_code == 400


def test_gemini_stage12_requires_file_or_path(client):
    resp = client.post("/admin/pattern-book/gemini-stage12")
    assert resp.status_code == 400


@pytest.mark.parametrize("path", [
    "/admin/pattern-book/raw-report",
    "/admin/pattern-book/classification-report",
    "/admin/pattern-book/readiness-audit",
    "/admin/pattern-book/normalized-draft",
    "/admin/pattern-book/gemini-question-pilot",
    "/admin/pattern-book/gemini-stage12",
])
def test_report_getters_404_when_no_reports_exist(client, path):
    # routers/cache/<subdir>/ genuinely doesn't exist in this checkout.
    resp = client.get(path)
    assert resp.status_code == 404


def test_build_normalized_draft_404_when_no_raw_report(client):
    resp = client.post("/admin/pattern-book/build-normalized-draft")
    assert resp.status_code == 404


def test_readiness_audit_builds_when_missing_from_report(client, monkeypatch):
    report_dir = Path(__file__).resolve().parent.parent / "routers" / "cache" / "pattern_book_raw_blocks"
    report_dir.mkdir(parents=True, exist_ok=True)
    (report_dir / "sample.json").write_text(json.dumps({
        "report_path": "sample.json", "pdf_path": "x.pdf", "page_count": 3, "summary": {"ok": True},
    }))
    monkeypatch.setattr(router_mod, "build_phase_c_readiness_audit", lambda report: {"built": True})
    resp = client.get("/admin/pattern-book/readiness-audit")
    assert resp.status_code == 200
    body = resp.json()
    assert body["phase_c_readiness_audit"] == {"built": True}
    assert body["page_count"] == 3


def test_readiness_audit_reuses_audit_already_in_report(client, monkeypatch):
    report_dir = Path(__file__).resolve().parent.parent / "routers" / "cache" / "pattern_book_raw_blocks"
    report_dir.mkdir(parents=True, exist_ok=True)
    (report_dir / "sample.json").write_text(json.dumps({
        "report_path": "sample.json", "pdf_path": "x.pdf", "page_count": 1,
        "summary": {}, "phase_c_readiness_audit": {"already": "computed"},
    }))

    def _should_not_be_called(report):
        raise AssertionError("build_phase_c_readiness_audit should not run when audit is already cached")

    monkeypatch.setattr(router_mod, "build_phase_c_readiness_audit", _should_not_be_called)
    resp = client.get("/admin/pattern-book/readiness-audit")
    assert resp.status_code == 200
    assert resp.json()["phase_c_readiness_audit"] == {"already": "computed"}


def test_build_normalized_draft_success(client, monkeypatch):
    report_dir = Path(__file__).resolve().parent.parent / "routers" / "cache" / "pattern_book_raw_blocks"
    report_dir.mkdir(parents=True, exist_ok=True)
    (report_dir / "sample.json").write_text(json.dumps({"pdf_path": "x.pdf"}))
    monkeypatch.setattr(router_mod, "build_pattern_book_normalized_draft", lambda report, write_report: {"draft": True})
    resp = client.post("/admin/pattern-book/build-normalized-draft")
    assert resp.status_code == 200
    assert resp.json() == {"draft": True}


# ══════════════════════════════════════════════════════════
# POST /admin/explanations/batch (admin variant — skips visibility checks)
# ══════════════════════════════════════════════════════════

def test_admin_explanations_batch_empty_ids(client):
    resp = client.post("/admin/explanations/batch", json={"question_ids": []})
    assert resp.status_code == 200
    assert resp.json() == {}


def test_admin_explanations_batch_filters_stale_and_contradictory(client, monkeypatch, fake_db):
    fake_db.queue_for("explanations", ExecuteResult(data=[
        {"question_id": "q1", "explanation": "Good one.", "source": "generated"},
        {"question_id": "q2", "explanation": "Says answer is B.", "source": "generated"},
    ]))
    fake_db.queue_for("questions", ExecuteResult(data=[
        {"id": "q1", "correct_answer": "A", "needs_review": False},
        {"id": "q2", "correct_answer": "A", "needs_review": False},
    ]))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.post("/admin/explanations/batch", json={"question_ids": ["q1", "q2"]})
    assert resp.status_code == 200
    assert resp.json() == {"q1": "Good one."}


# ══════════════════════════════════════════════════════════
# Pattern tags / tagging jobs
# ══════════════════════════════════════════════════════════

def test_get_pattern_tag_values(client):
    resp = client.get("/admin/pattern-tag-values")
    assert resp.status_code == 200
    body = resp.json()
    assert body["pattern_tags"] == router_mod.PATTERN_TAG_VALUES
    assert body["trap_tags"] == router_mod.TRAP_TAG_VALUES


def test_tag_patterns_runs_synchronously(client, monkeypatch):
    import pattern_tagger as real_pattern_tagger
    monkeypatch.setattr(real_pattern_tagger, "run_pattern_tagger", lambda paper_id, limit: {"tagged": 5})
    resp = client.post("/admin/tag-patterns", params={"limit": 10})
    assert resp.status_code == 200
    assert resp.json() == {"tagged": 5}


@pytest.fixture(autouse=True)
def _reset_bulk_tag_job(monkeypatch):
    monkeypatch.setattr(router_mod, "_bulk_tag_job", {
        "running": False, "tagged": 0, "total": 0, "errors": 0,
        "started_at": None, "finished_at": None, "error": None,
    })


def test_tag_patterns_all_short_circuits_when_already_running(client, monkeypatch):
    monkeypatch.setattr(router_mod, "_bulk_tag_job", {"running": True, "tagged": 1, "total": 10, "errors": 0})
    resp = client.post("/admin/tag-patterns-all")
    assert resp.status_code == 200
    assert resp.json()["status"] == "already_running"


def test_tag_patterns_all_starts_and_returns_immediately(client):
    # The background thread does its own real (best-effort) work after the
    # response is sent; only the immediate response is asserted on here.
    resp = client.post("/admin/tag-patterns-all", params={"limit": 5})
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "started"
    assert body["running"] is True
    time.sleep(0.05)  # let the daemon thread's early import/failure settle before the test tears down fixtures


def test_tag_patterns_status_merges_untagged_count(client, monkeypatch, fake_db):
    fake_db.queue(ExecuteResult(data=[], count=7))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.get("/admin/tag-patterns-status")
    assert resp.status_code == 200
    assert resp.json()["untagged_remaining"] == 7


def test_tag_patterns_status_defaults_to_minus_one_on_db_error(client, monkeypatch, fake_db):
    fake_db.queue(RuntimeError("db down"))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.get("/admin/tag-patterns-status")
    assert resp.status_code == 200
    assert resp.json()["untagged_remaining"] == -1


# ══════════════════════════════════════════════════════════
# POST /admin/upload-pdf — the single largest/most branchy route.
# ══════════════════════════════════════════════════════════

class _FakeFuture:
    def __init__(self):
        self.callback = None

    def add_done_callback(self, fn):
        self.callback = fn

    def exception(self):
        return None


class _FakeJobExecutor:
    def __init__(self):
        self.submissions = []  # list of (fn, args)

    def submit(self, fn, *args):
        self.submissions.append((fn, args))
        return _FakeFuture()


@pytest.fixture
def fake_job_executor(monkeypatch):
    executor = _FakeJobExecutor()
    monkeypatch.setattr(router_mod, "_JOB_EXECUTOR", executor)
    return executor


@pytest.fixture(autouse=True)
def _fake_persist_upload(monkeypatch):
    # Route writes real bytes to backend/uploads/pdfs/ otherwise — not needed
    # to test the route's own branching/orchestration logic.
    monkeypatch.setattr(router_mod, "_persist_uploaded_pdf", lambda content, storage_key, filename: "/tmp/fake-upload.pdf")


def _pdf_upload_files(filename="paper.pdf", content=b"%PDF-1.4 fake pdf content"):
    return {"file": (filename, content, "application/pdf")}


def _pdf_upload_form(**overrides):
    form = {"exam_name": "UPSC CSE Prelims", "exam_year": "2023"}
    form.update({k: str(v) for k, v in overrides.items()})
    return form


def test_upload_pdf_rejects_non_pdf(client):
    resp = client.post(
        "/admin/upload-pdf",
        files={"file": ("notes.txt", b"hello", "text/plain")},
        data=_pdf_upload_form(),
    )
    assert resp.status_code == 400


def test_upload_pdf_rejects_duplicate_completed_job(client, monkeypatch, fake_db):
    monkeypatch.setattr(router_mod, "_repair_target_numbers_for_exam", lambda exam_name, exam_year, expected_count: [])
    fake_db.queue(ExecuteResult(data=[{
        "id": "job-existing", "status": "completed", "exam_name": "Old Exam", "exam_year": 2022,
    }]))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.post("/admin/upload-pdf", files=_pdf_upload_files(), data=_pdf_upload_form())
    assert resp.status_code == 409
    assert resp.json()["error"] == "duplicate_file"


def test_upload_pdf_rejects_when_exam_already_exists(client, monkeypatch, fake_db):
    monkeypatch.setattr(router_mod, "_repair_target_numbers_for_exam", lambda exam_name, exam_year, expected_count: [])
    fake_db.queue(
        ExecuteResult(data=[]),               # no existing job for this file hash
        ExecuteResult(data=[{"id": "q1"}]),   # exam_name+year already has questions
    )
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.post("/admin/upload-pdf", files=_pdf_upload_files(), data=_pdf_upload_form())
    assert resp.status_code == 409
    assert resp.json()["error"] == "exam_exists"


def test_upload_pdf_resets_stale_processing_job_and_reuses_it(client, monkeypatch, fake_db, fake_job_executor):
    import datetime as _dt
    stale_updated_at = (_dt.datetime.now(_dt.timezone.utc) - _dt.timedelta(minutes=30)).isoformat()
    monkeypatch.setattr(router_mod, "_repair_target_numbers_for_exam", lambda exam_name, exam_year, expected_count: [])
    fake_db.queue(
        ExecuteResult(data=[{
            "id": "job-stale", "status": "processing", "exam_name": "UPSC CSE Prelims",
            "exam_year": 2023, "updated_at": stale_updated_at,
        }]),
        ExecuteResult(data=None),             # stale-processing reset update
        ExecuteResult(data=None),             # "superseded" update in the for-loop
        ExecuteResult(data=[]),               # exam doesn't have questions yet
        ExecuteResult(data=[{"id": "job-stale"}]),  # reuse existing job row (update, not insert)
    )
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    monkeypatch.setattr(router_mod, "ensure_paper_for_upload", lambda *a, **kw: {"id": "paper-1"})
    monkeypatch.setattr(router_mod, "link_job_to_paper", lambda paper_id, job_id, sb: None)

    import extractor.router as real_extractor_router
    monkeypatch.setattr(real_extractor_router, "detect_format", lambda pdf_path, source_filename=None: real_extractor_router.ExamFormat.DIGITAL_MCQ)

    resp = client.post("/admin/upload-pdf", files=_pdf_upload_files(), data=_pdf_upload_form())
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "queued"
    assert body["job_id"] == "job-stale"
    assert len(fake_job_executor.submissions) == 1


def test_upload_pdf_happy_path_routes_to_universal_extractor(client, monkeypatch, fake_db, fake_job_executor):
    monkeypatch.setattr(router_mod, "_repair_target_numbers_for_exam", lambda exam_name, exam_year, expected_count: [])
    fake_db.queue(
        ExecuteResult(data=[]),                    # no existing job
        ExecuteResult(data=[]),                    # exam doesn't exist yet
        ExecuteResult(data=[{"id": "job-new"}]),    # job insert
    )
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    monkeypatch.setattr(router_mod, "ensure_paper_for_upload", lambda *a, **kw: {"id": "paper-1"})
    monkeypatch.setattr(router_mod, "link_job_to_paper", lambda paper_id, job_id, sb: None)

    import extractor.router as real_extractor_router
    monkeypatch.setattr(real_extractor_router, "detect_format", lambda pdf_path, source_filename=None: real_extractor_router.ExamFormat.DIGITAL_MCQ)

    resp = client.post("/admin/upload-pdf", files=_pdf_upload_files(), data=_pdf_upload_form())
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "queued"
    assert body["job_id"] == "job-new"
    assert body["paper_id"] == "paper-1"
    assert len(fake_job_executor.submissions) == 1
    fn, fn_args = fake_job_executor.submissions[0]
    from extractor.universal_extractor import process_universal_job_background
    assert fn is process_universal_job_background
    assert fn_args[0] == "job-new"


def test_upload_pdf_admin_override_routes_to_cbt_pipeline(client, monkeypatch, fake_db, fake_job_executor):
    monkeypatch.setattr(router_mod, "_repair_target_numbers_for_exam", lambda exam_name, exam_year, expected_count: [])
    fake_db.queue(
        ExecuteResult(data=[]),
        ExecuteResult(data=[]),
        ExecuteResult(data=[{"id": "job-cbt"}]),
    )
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    monkeypatch.setattr(router_mod, "ensure_paper_for_upload", lambda *a, **kw: {"id": "paper-1"})
    monkeypatch.setattr(router_mod, "link_job_to_paper", lambda paper_id, job_id, sb: None)

    import extractor.router as real_extractor_router
    # is_cbt=True forces CBT regardless of what detection would say.
    monkeypatch.setattr(real_extractor_router, "detect_format", lambda pdf_path, source_filename=None: real_extractor_router.ExamFormat.DIGITAL_MCQ)

    resp = client.post("/admin/upload-pdf", files=_pdf_upload_files(), data=_pdf_upload_form(is_cbt=True))
    assert resp.status_code == 200
    fn, _ = fake_job_executor.submissions[0]
    from extractor.cbt_pipeline import process_cbt_job_background
    assert fn is process_cbt_job_background


def test_upload_pdf_missing_reupload_mode(client, monkeypatch, fake_db, fake_job_executor):
    monkeypatch.setattr(router_mod, "_repair_target_numbers_for_exam", lambda exam_name, exam_year, expected_count: [5, 9, 14])
    fake_db.queue(
        ExecuteResult(data=[]),
        ExecuteResult(data=[{"id": "q1"}]),         # exam already has questions — fine, missing_reupload_mode bypasses the 409
        ExecuteResult(data=[{"id": "job-repair"}]),  # job insert
    )
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    monkeypatch.setattr(router_mod, "ensure_paper_for_existing_exam", lambda *a, **kw: {"id": "paper-1"})
    monkeypatch.setattr(router_mod, "link_job_to_paper", lambda paper_id, job_id, sb: None)

    import extractor.router as real_extractor_router
    monkeypatch.setattr(real_extractor_router, "detect_format", lambda pdf_path, source_filename=None: real_extractor_router.ExamFormat.DIGITAL_MCQ)

    resp = client.post("/admin/upload-pdf", files=_pdf_upload_files(), data=_pdf_upload_form(repair_missing_only=True))
    assert resp.status_code == 200
    body = resp.json()
    assert body["missing_reupload_mode"] is True
    assert "Gap repair queued" in body["message"]


def test_upload_pdf_returns_500_when_paper_lookup_fails_in_repair_mode(client, monkeypatch, fake_db):
    monkeypatch.setattr(router_mod, "_repair_target_numbers_for_exam", lambda exam_name, exam_year, expected_count: [5])
    fake_db.queue(
        ExecuteResult(data=[]),
        ExecuteResult(data=[{"id": "q1"}]),
    )
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    monkeypatch.setattr(router_mod, "ensure_paper_for_existing_exam", lambda *a, **kw: None)

    resp = client.post("/admin/upload-pdf", files=_pdf_upload_files(), data=_pdf_upload_form(repair_missing_only=True))
    assert resp.status_code == 500


# ══════════════════════════════════════════════════════════
# POST /admin/upload-pattern-book
# ══════════════════════════════════════════════════════════

def test_upload_pattern_book_rejects_non_pdf(client):
    resp = client.post(
        "/admin/upload-pattern-book",
        files={"file": ("notes.txt", b"hello", "text/plain")},
        data={"exam_name": "SSC CGL", "exam_year": "2023"},
    )
    assert resp.status_code == 400


def test_upload_pattern_book_rejects_duplicate_active_job(client, monkeypatch, fake_db):
    fake_db.queue(ExecuteResult(data=[{
        "id": "job-existing", "status": "completed", "exam_name": "SSC CGL", "exam_year": 2023,
    }]))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.post(
        "/admin/upload-pattern-book",
        files=_pdf_upload_files(), data={"exam_name": "SSC CGL", "exam_year": "2023"},
    )
    assert resp.status_code == 409
    assert resp.json()["error"] == "duplicate_file"


def test_upload_pattern_book_success(client, monkeypatch, fake_db, fake_job_executor):
    fake_db.queue(
        ExecuteResult(data=[]),                      # no existing job
        ExecuteResult(data=[{"id": "pb-job-1"}]),     # job insert
    )
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.post(
        "/admin/upload-pattern-book",
        files=_pdf_upload_files(), data={"exam_name": "SSC CGL", "exam_year": "2023"},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "queued"
    assert body["job_id"] == "pb-job-1"
    assert len(fake_job_executor.submissions) == 1
    fn, fn_args = fake_job_executor.submissions[0]
    from extractor.pattern_book_pipeline import process_pattern_book_job_background
    assert fn is process_pattern_book_job_background


def test_upload_pattern_book_force_replace_reuses_existing_job(client, monkeypatch, fake_db, fake_job_executor):
    fake_db.queue(
        ExecuteResult(data=[{"id": "job-old", "status": "completed", "exam_name": "SSC CGL", "exam_year": 2023}]),
        ExecuteResult(data=None),          # superseded update in the for-loop
        ExecuteResult(data=[{"id": "job-old"}]),  # reuse: update, not insert
    )
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.post(
        "/admin/upload-pattern-book",
        files=_pdf_upload_files(), data={"exam_name": "SSC CGL", "exam_year": "2023", "force_replace": "true"},
    )
    assert resp.status_code == 200
    assert resp.json()["job_id"] == "job-old"


# ══════════════════════════════════════════════════════════
# POST /admin/inject-answers
# ══════════════════════════════════════════════════════════

def test_inject_answers_422_when_nothing_parsed(client, monkeypatch):
    import extractor.answer_key_parser as real_ak_parser
    monkeypatch.setattr(real_ak_parser, "parse_answer_key", lambda pdf_path, expected_count: {})
    resp = client.post(
        "/admin/inject-answers",
        files={"answer_key_file": _pdf_upload_files()["file"]},
        data={"exam_name": "UPSC CSE", "exam_year": "2023"},
    )
    assert resp.status_code == 422


def test_inject_answers_success(client, monkeypatch):
    import extractor.answer_key_parser as real_ak_parser
    import pipeline as real_pipeline
    monkeypatch.setattr(real_ak_parser, "parse_answer_key", lambda pdf_path, expected_count: {1: "A", 2: "B"})
    monkeypatch.setattr(real_pipeline, "inject_answers", lambda answer_map, exam_name, exam_year: {"updated": 2})
    monkeypatch.setattr(real_pipeline, "generate_explanations_bulk", lambda exam_name, exam_year: {"generated": 0})
    resp = client.post(
        "/admin/inject-answers",
        files={"answer_key_file": _pdf_upload_files()["file"]},
        data={"exam_name": "UPSC CSE", "exam_year": "2023"},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["answers_parsed"] == 2
    assert body["questions_updated"] == 2
    time.sleep(0.05)  # let the background explanation-generation thread settle


# ══════════════════════════════════════════════════════════
# GET /admin/status (HTML dashboard)
# ══════════════════════════════════════════════════════════

def test_status_page_empty(client, monkeypatch, fake_db):
    fake_db.queue(ExecuteResult(data=[]))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.get("/admin/status")
    assert resp.status_code == 200
    assert "No jobs yet" in resp.text


def test_status_page_escapes_job_fields(client, monkeypatch, fake_db):
    fake_db.queue(ExecuteResult(data=[{
        "id": "job-1", "filename": "<script>alert(1)</script>.pdf", "exam_name": "UPSC",
        "exam_year": 2023, "status": "failed", "progress": 40,
        "error_log": "<b>boom</b>", "updated_at": "2023-01-01T00:00:00",
    }]))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.get("/admin/status")
    assert resp.status_code == 200
    assert "<script>alert(1)</script>" not in resp.text
    assert "&lt;script&gt;" in resp.text


# ══════════════════════════════════════════════════════════
# GET /admin/jobs, /admin/jobs/{id}
# ══════════════════════════════════════════════════════════

def test_list_jobs_basic(client, monkeypatch, fake_db):
    fake_db.queue(ExecuteResult(data=[{"id": "job-1", "status": "completed"}]))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.get("/admin/jobs")
    assert resp.status_code == 200
    assert resp.json()["jobs"][0]["id"] == "job-1"


def test_list_jobs_with_quality_attaches_report(client, monkeypatch, fake_db):
    fake_db.queue(ExecuteResult(data=[
        {"id": "job-1", "status": "completed", "exam_name": "UPSC CSE", "exam_year": 2023},
    ]))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    monkeypatch.setattr(router_mod, "_compute_publish_gate", lambda: {"reports": [
        {"exam_name": "UPSC CSE", "exam_year": 2023, "publishable": True, "question_count": 100, "reasons": [], "samples": []},
    ]})
    resp = client.get("/admin/jobs", params={"include_quality": True})
    assert resp.status_code == 200
    job = resp.json()["jobs"][0]
    assert job["quality_report"]["publishable"] is True


def test_get_job_not_found(client, monkeypatch, fake_db):
    fake_db.queue(ExecuteResult(data=[]))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.get("/admin/jobs/missing")
    assert resp.status_code == 404


def test_get_job_success_with_quality(client, monkeypatch, fake_db):
    fake_db.queue(ExecuteResult(data=[
        {"id": "job-1", "status": "completed", "exam_name": "UPSC CSE", "exam_year": 2023},
    ]))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    monkeypatch.setattr(router_mod, "_exam_quality_report", lambda exam_name, exam_year: {"ok": True})
    resp = client.get("/admin/jobs/job-1", params={"include_quality": True})
    assert resp.status_code == 200
    assert resp.json()["quality_report"] == {"ok": True}


def test_get_job_quality_failure_is_swallowed(client, monkeypatch, fake_db):
    fake_db.queue(ExecuteResult(data=[
        {"id": "job-1", "status": "completed", "exam_name": "UPSC CSE", "exam_year": 2023},
    ]))
    monkeypatch.setattr(router_mod, "supabase", fake_db)

    def _boom(exam_name, exam_year):
        raise RuntimeError("quality report failed")

    monkeypatch.setattr(router_mod, "_exam_quality_report", _boom)
    resp = client.get("/admin/jobs/job-1", params={"include_quality": True})
    assert resp.status_code == 200
    assert resp.json()["quality_report"] is None


# ══════════════════════════════════════════════════════════
# GET /admin/exam-quality, /admin/publish-readiness, /admin/repair-queue
# ══════════════════════════════════════════════════════════

def test_exam_quality_success(client, monkeypatch):
    monkeypatch.setattr(router_mod, "_exam_quality_report", lambda exam_name, exam_year: {"ok": True})
    resp = client.get("/admin/exam-quality", params={"exam_name": "UPSC CSE", "exam_year": 2023})
    assert resp.status_code == 200
    assert resp.json() == {"ok": True}


def test_exam_quality_failure(client, monkeypatch):
    def _boom(exam_name, exam_year):
        raise RuntimeError("boom")
    monkeypatch.setattr(router_mod, "_exam_quality_report", _boom)
    resp = client.get("/admin/exam-quality", params={"exam_name": "UPSC CSE", "exam_year": 2023})
    assert resp.status_code == 500


def test_publish_readiness_aggregates_reports(client, monkeypatch):
    monkeypatch.setattr(router_mod, "_compute_publish_gate", lambda: {
        "computed_at": "2023-01-01T00:00:00Z",
        "reports": [
            {"exam_name": "UPSC CSE", "exam_year": 2023, "publishable": True, "question_count": 100},
            {"exam_name": "SSC CGL", "exam_year": 2022, "publishable": False, "question_count": 50},
        ],
    })
    monkeypatch.setattr(router_mod, "_question_rows_for_exam", lambda exam_name, exam_year: [])
    monkeypatch.setattr(router_mod, "_contradiction_map", lambda exam_name, exam_year: {})
    monkeypatch.setattr(router_mod, "_build_exam_repair_queue", lambda exam_name, exam_year, rows, contradiction_by_qid=None: [])
    monkeypatch.setattr(router_mod, "_paper_publish_assessment", lambda rows, queue: {
        "likely_publishable_with_hidden_rows": False, "reupload_needed": False,
        "visible_question_count": 10, "hidden_question_count": 0,
        "paper_blocker_count": 0, "row_blocker_count": 0,
    })
    monkeypatch.setattr(router_mod, "_canonical_student_question_count", lambda exam_name, exam_year: 10)
    resp = client.get("/admin/publish-readiness")
    assert resp.status_code == 200
    body = resp.json()
    assert body["publishable_exams"] == 1
    assert body["blocked_exams"] == 1
    assert len(body["reports"]) == 2


def test_publish_readiness_failure(client, monkeypatch):
    def _boom():
        raise RuntimeError("boom")
    monkeypatch.setattr(router_mod, "_compute_publish_gate", _boom)
    resp = client.get("/admin/publish-readiness")
    assert resp.status_code == 500


def test_repair_queue_scoped_to_one_exam(client, monkeypatch):
    monkeypatch.setattr(router_mod, "_resolve_admin_exam_name", lambda name, year: name)
    monkeypatch.setattr(router_mod, "_question_rows_for_exam", lambda *a, **kw: [{"id": "q1"}])
    monkeypatch.setattr(router_mod, "_build_exam_repair_queue", lambda exam_name, exam_year, rows, contradiction_by_qid=None: [
        {"exam_year": exam_year, "exam_name": exam_name, "issue_type": "missing_answer", "question_number": 1},
    ])
    monkeypatch.setattr(router_mod, "_paper_publish_assessment", lambda active_rows, queue: {"publishable": True})
    monkeypatch.setattr(router_mod, "_explanation_coverage_summary", lambda rows: {"eligible_total": 0, "eligible_generated": 0})
    resp = client.get("/admin/repair-queue", params={"exam_name": "UPSC CSE", "exam_year": 2023})
    assert resp.status_code == 200
    body = resp.json()
    assert body["total"] == 1
    assert body["papers"][0]["exam_name"] == "UPSC CSE"


def test_repair_queue_global_scans_publish_gate(client, monkeypatch):
    monkeypatch.setattr(router_mod, "_compute_publish_gate", lambda: {"reports": [
        {"exam_name": "UPSC CSE", "exam_year": 2023},
    ]})
    monkeypatch.setattr(router_mod, "_question_rows_for_exam", lambda *a, **kw: [])
    resp = client.get("/admin/repair-queue")
    assert resp.status_code == 200
    assert resp.json()["total"] == 0


def test_repair_queue_failure(client, monkeypatch):
    def _boom():
        raise RuntimeError("boom")
    monkeypatch.setattr(router_mod, "_compute_publish_gate", _boom)
    resp = client.get("/admin/repair-queue")
    assert resp.status_code == 500


# ══════════════════════════════════════════════════════════
# POST /admin/retry-job/{id}
# ══════════════════════════════════════════════════════════

def test_retry_job_not_found(client, monkeypatch, fake_db):
    fake_db.queue(ExecuteResult(data=None))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.post("/admin/retry-job/missing")
    assert resp.status_code == 404


def test_retry_job_rejects_completed(client, monkeypatch, fake_db):
    fake_db.queue(ExecuteResult(data={"status": "completed"}))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.post("/admin/retry-job/job-1")
    assert resp.status_code == 400


def test_retry_job_rejects_still_running(client, monkeypatch, fake_db):
    fake_db.queue(ExecuteResult(data={"status": "processing"}))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.post("/admin/retry-job/job-1")
    assert resp.status_code == 409


def test_retry_job_rejects_unretryable_status(client, monkeypatch, fake_db):
    fake_db.queue(ExecuteResult(data={"status": "archived"}))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.post("/admin/retry-job/job-1")
    assert resp.status_code == 400


def test_retry_job_rejects_when_pdf_missing_from_disk(client, monkeypatch, fake_db):
    fake_db.queue(ExecuteResult(data={"status": "failed", "pdf_path": "/nonexistent/path.pdf"}))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    monkeypatch.setattr(router_mod, "_resolve_job_pdf_path", lambda job: "/nonexistent/path.pdf")
    resp = client.post("/admin/retry-job/job-1")
    assert resp.status_code == 400


def test_retry_job_success(client, monkeypatch, fake_db, fake_job_executor, tmp_path):
    real_pdf = tmp_path / "existing.pdf"
    real_pdf.write_bytes(b"%PDF-1.4 fake")
    fake_db.queue(
        ExecuteResult(data={"id": "job-1", "status": "failed", "exam_name": "UPSC CSE", "exam_year": 2023, "filename": "x.pdf"}),
        ExecuteResult(data=None),  # status reset update
    )
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    monkeypatch.setattr(router_mod, "_resolve_job_pdf_path", lambda job: str(real_pdf))
    monkeypatch.setattr(router_mod, "mark_paper_lifecycle", lambda paper_id, status, last_job_id=None, sb=None: None)
    import extractor.router as real_extractor_router
    monkeypatch.setattr(real_extractor_router, "detect_format", lambda pdf_path, source_filename=None: real_extractor_router.ExamFormat.DIGITAL_MCQ)
    resp = client.post("/admin/retry-job/job-1")
    assert resp.status_code == 200
    assert resp.json()["status"] == "retrying"
    assert len(fake_job_executor.submissions) == 1


# ══════════════════════════════════════════════════════════
# POST /admin/practice-ready/rebuild, /admin/catalog/freeze-current, /admin/jobs/{id}/reset
# ══════════════════════════════════════════════════════════

def test_rebuild_practice_ready_rejects_partial_params(client):
    resp = client.post("/admin/practice-ready/rebuild", params={"exam_name": "UPSC CSE"})
    assert resp.status_code == 400


def test_rebuild_practice_ready_scoped(client, monkeypatch):
    monkeypatch.setattr(router_mod, "recompute_practice_ready_for_exam", lambda exam_name, exam_year, sb: {"updated": 5})
    resp = client.post("/admin/practice-ready/rebuild", params={"exam_name": "UPSC CSE", "exam_year": 2023})
    assert resp.status_code == 200
    assert resp.json()["updated"] == 5


def test_rebuild_practice_ready_global(client, monkeypatch):
    monkeypatch.setattr(router_mod, "recompute_practice_ready_for_all", lambda sb: {"updated": 100})
    resp = client.post("/admin/practice-ready/rebuild")
    assert resp.status_code == 200
    assert resp.json()["updated"] == 100


def test_freeze_current_catalog_success(client, monkeypatch):
    monkeypatch.setattr(router_mod, "freeze_current_admin_catalog", lambda snapshot_label: {"frozen": 10})
    resp = client.post("/admin/catalog/freeze-current")
    assert resp.status_code == 200
    assert resp.json()["frozen"] == 10


def test_freeze_current_catalog_failure(client, monkeypatch):
    def _boom(snapshot_label):
        raise RuntimeError("boom")
    monkeypatch.setattr(router_mod, "freeze_current_admin_catalog", _boom)
    resp = client.post("/admin/catalog/freeze-current")
    assert resp.status_code == 500


def test_reset_job_not_found(client, monkeypatch, fake_db):
    fake_db.queue(ExecuteResult(data=None))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.post("/admin/jobs/missing/reset")
    assert resp.status_code == 404


def test_reset_job_success(client, monkeypatch, fake_db):
    fake_db.queue(
        ExecuteResult(data={"id": "job-1", "status": "processing", "progress": 40}),
        ExecuteResult(data=None),
    )
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.post("/admin/jobs/job-1/reset")
    assert resp.status_code == 200
    body = resp.json()
    assert body["reset_to"] == "failed"
    assert body["previous_status"] == "processing"


# ══════════════════════════════════════════════════════════
# PATCH /admin/questions/{id}
# ══════════════════════════════════════════════════════════

@pytest.fixture(autouse=True)
def _noop_bg_sync(monkeypatch):
    # Runs synchronously within TestClient's response cycle (BackgroundTasks
    # execute before the client call returns) and has its own DB calls not
    # relevant to what admin_update_question itself is being tested for.
    monkeypatch.setattr(router_mod, "_bg_sync_question_paper", lambda question_id: None)


def test_update_question_rejects_empty_body(client):
    resp = client.patch("/admin/questions/q1", json={})
    assert resp.status_code == 400


def test_update_question_success_minimal_field(client, monkeypatch, fake_db):
    monkeypatch.setattr(router_mod, "merge_quality_fields", lambda row, *a, **kw: {})
    fake_db.queue(
        ExecuteResult(data=None),                              # initial update
        ExecuteResult(data=[{"id": "q1", "is_active": True, "needs_review": False,
                              "question_text": "x" * 20,
                              "option_a": "a", "option_b": "b", "option_c": "c", "option_d": "d",
                              "correct_answer": "A"}]),          # select current
        ExecuteResult(data=[]),                                # explanations select
        ExecuteResult(data=None),                              # quality_patch update (always attempted)
    )
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.patch("/admin/questions/q1", json={"is_active": True})
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "updated"
    assert "is_active" in body["updated_fields"]


def test_update_question_derives_canonical_taxonomy(client, monkeypatch, fake_db):
    monkeypatch.setattr(router_mod, "merge_quality_fields", lambda row, *a, **kw: {})
    monkeypatch.setattr(router_mod, "derive_canonical_taxonomy", lambda subject, topic, subtopic: {"canonical_subject": "Polity & Governance"})
    fake_db.queue(
        ExecuteResult(data=None),
        ExecuteResult(data=[{"id": "q1", "is_active": False}]),
        ExecuteResult(data=[]),
        ExecuteResult(data=None),
    )
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.patch("/admin/questions/q1", json={"subject": "Polity"})
    assert resp.status_code == 200
    assert "canonical_subject" in resp.json()["updated_fields"]


def test_update_question_deletes_explanation_when_answer_changes(client, monkeypatch, fake_db):
    monkeypatch.setattr(router_mod, "merge_quality_fields", lambda row, *a, **kw: {})
    fake_db.queue(
        ExecuteResult(data=None),           # initial update
        ExecuteResult(data=[]),             # select current -> no row found, quality recompute skipped
        ExecuteResult(data=None),           # explanations delete (answer field changed)
    )
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.patch("/admin/questions/q1", json={"correct_answer": "B"})
    assert resp.status_code == 200


def test_update_question_returns_500_when_db_update_fails(client, monkeypatch, fake_db):
    fake_db.queue(RuntimeError("db down"))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.patch("/admin/questions/q1", json={"is_active": True})
    assert resp.status_code == 500


# ══════════════════════════════════════════════════════════
# POST /admin/questions/{id}/image
# ══════════════════════════════════════════════════════════

class _FakeStorageBucket:
    def __init__(self, upload_exception=None, public_url="https://cdn.example.com/img.png?"):
        self.uploaded = []
        self._upload_exception = upload_exception
        self._public_url = public_url

    def upload(self, path, file, file_options=None):
        if self._upload_exception:
            raise self._upload_exception
        self.uploaded.append((path, file, file_options))

    def get_public_url(self, path):
        return self._public_url


class _FakeStorage:
    def __init__(self, bucket):
        self._bucket = bucket

    def from_(self, name):
        return self._bucket


def _b64_image_payload():
    import base64
    return {"base64_image": "data:image/png;base64," + base64.b64encode(b"fake-image-bytes").decode()}


def test_upload_question_image_requires_base64(client):
    resp = client.post("/admin/questions/q1/image", json={"base64_image": ""})
    assert resp.status_code == 400


def test_upload_question_image_rejects_invalid_base64(client):
    resp = client.post("/admin/questions/q1/image", json={"base64_image": "data:image/png;base64,not-valid-base64!!"})
    assert resp.status_code == 400


def test_upload_question_image_success(client, monkeypatch, fake_db):
    bucket = _FakeStorageBucket()
    fake_db.storage = _FakeStorage(bucket)
    fake_db.queue(ExecuteResult(data=[{"id": "q1"}]))  # DB update after upload
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.post("/admin/questions/q1/image", json=_b64_image_payload())
    assert resp.status_code == 200
    body = resp.json()
    assert body["image_url"] == "https://cdn.example.com/img.png"  # trailing '?' stripped
    assert len(bucket.uploaded) == 1


def test_upload_question_image_storage_failure_returns_500(client, monkeypatch, fake_db):
    monkeypatch.setattr(time, "sleep", lambda s: None)
    bucket = _FakeStorageBucket(upload_exception=RuntimeError("storage down"))
    fake_db.storage = _FakeStorage(bucket)
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.post("/admin/questions/q1/image", json=_b64_image_payload())
    assert resp.status_code == 500


# ══════════════════════════════════════════════════════════
# DELETE /admin/questions/{id}
# ══════════════════════════════════════════════════════════

def test_delete_question_success_syncs_paper_counts(client, monkeypatch, fake_db):
    fake_db.queue(
        ExecuteResult(data={"paper_id": "paper-1", "exam_name": "UPSC CSE", "exam_year": 2023}),
        ExecuteResult(data=[{"id": "q1"}]),
    )
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    called = {}
    monkeypatch.setattr(router_mod, "sync_paper_question_counts", lambda paper_id, sb: called.setdefault("paper_id", paper_id))
    resp = client.delete("/admin/questions/q1")
    assert resp.status_code == 200
    assert resp.json() == {"status": "deleted", "question_id": "q1"}
    assert called["paper_id"] == "paper-1"


def test_delete_question_failure_returns_500(client, monkeypatch, fake_db):
    fake_db.queue(RuntimeError("db down"))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.delete("/admin/questions/q1")
    assert resp.status_code == 500


# ══════════════════════════════════════════════════════════
# PATCH /admin/rename-exam
# ══════════════════════════════════════════════════════════

def test_rename_exam_rejects_empty_new_name(client):
    resp = client.patch("/admin/rename-exam", params={"old_name": "A", "new_name": "  ", "exam_year": 2023})
    assert resp.status_code == 400


def test_rename_exam_rejects_invalid_year(client):
    resp = client.patch("/admin/rename-exam", params={"old_name": "A", "new_name": "B", "exam_year": 2023, "new_year": 1500})
    assert resp.status_code == 400


def test_rename_exam_noop_when_unchanged(client, monkeypatch):
    monkeypatch.setattr(router_mod, "_resolve_admin_exam_name", lambda name, year: "UPSC CSE")
    resp = client.patch("/admin/rename-exam", params={"old_name": "UPSC CSE", "new_name": "UPSC CSE", "exam_year": 2023})
    assert resp.status_code == 200
    assert resp.json()["status"] == "unchanged"


def test_rename_exam_success(client, monkeypatch, fake_db):
    monkeypatch.setattr(router_mod, "_resolve_admin_exam_name", lambda name, year: "UPSC CSE Old")
    fake_db.queue(
        ExecuteResult(data=[{"paper_id": "paper-1"}]),   # linked papers lookup
        ExecuteResult(data=[{"id": "q1"}, {"id": "q2"}]),  # questions update
        ExecuteResult(data=None),                        # papers update (by linked_paper_ids)
        ExecuteResult(data=None),                        # jobs update
    )
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.patch("/admin/rename-exam", params={"old_name": "UPSC CSE Old", "new_name": "UPSC CSE New", "exam_year": 2023})
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "renamed"
    assert body["updated"] == 2


# ══════════════════════════════════════════════════════════
# POST /admin/publish-paper
# ══════════════════════════════════════════════════════════

def _mock_publish_assessment(monkeypatch, *, publishable, hidden=0, reupload_needed=False):
    monkeypatch.setattr(router_mod, "_resolve_admin_exam_name", lambda name, year: name)
    monkeypatch.setattr(router_mod, "sync_paper_question_counts", lambda paper_id, sb: None)
    monkeypatch.setattr(router_mod, "_question_rows_for_exam", lambda *a, **kw: [])
    monkeypatch.setattr(router_mod, "_build_exam_repair_queue", lambda *a, **kw: [])
    monkeypatch.setattr(router_mod, "_paper_publish_assessment", lambda active_rows, queue: {
        "publishable": publishable, "reupload_needed": reupload_needed,
        "visible_question_count": 10, "hidden_question_count": hidden,
        "paper_blocker_count": 0, "row_blocker_count": 0,
    })
    monkeypatch.setattr(router_mod, "_explanation_coverage_summary", lambda rows: {"eligible_total": 0, "eligible_generated": 0})


def test_publish_paper_not_found(client, monkeypatch):
    monkeypatch.setattr(router_mod, "_resolve_admin_exam_name", lambda name, year: name)
    monkeypatch.setattr(router_mod, "resolve_paper_id", lambda exam_name, exam_year, sb: None)
    monkeypatch.setattr(router_mod, "ensure_paper_for_existing_exam", lambda exam_name, exam_year, sb: None)
    resp = client.post("/admin/publish-paper", params={"exam_name": "UPSC CSE", "exam_year": 2023})
    assert resp.status_code == 404


def test_publish_paper_blocked_when_not_ready(client, monkeypatch, fake_db):
    monkeypatch.setattr(router_mod, "resolve_paper_id", lambda exam_name, exam_year, sb: "paper-1")
    _mock_publish_assessment(monkeypatch, publishable=False)
    fake_db.queue(
        ExecuteResult(data=None),  # papers update
        ExecuteResult(data=[{"id": "paper-1", "lifecycle_status": "processing"}]),  # papers refetch
    )
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.post("/admin/publish-paper", params={"exam_name": "UPSC CSE", "exam_year": 2023})
    assert resp.status_code == 409


def test_publish_paper_success(client, monkeypatch, fake_db):
    monkeypatch.setattr(router_mod, "resolve_paper_id", lambda exam_name, exam_year, sb: "paper-1")
    _mock_publish_assessment(monkeypatch, publishable=True, hidden=0)
    monkeypatch.setattr(router_mod, "mark_paper_lifecycle", lambda paper_id, status, publish_status=None, sb=None: None)
    fake_db.queue(
        ExecuteResult(data=None),  # papers update
        ExecuteResult(data=[{"id": "paper-1", "lifecycle_status": "processing"}]),  # papers refetch
    )
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.post("/admin/publish-paper", params={"exam_name": "UPSC CSE", "exam_year": 2023})
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "published"
    assert body["paper"]["publish_status"] == "publishable"


def test_publish_paper_publishable_with_hidden_rows(client, monkeypatch, fake_db):
    monkeypatch.setattr(router_mod, "resolve_paper_id", lambda exam_name, exam_year, sb: "paper-1")
    _mock_publish_assessment(monkeypatch, publishable=True, hidden=3)
    monkeypatch.setattr(router_mod, "mark_paper_lifecycle", lambda paper_id, status, publish_status=None, sb=None: None)
    fake_db.queue(
        ExecuteResult(data=None),
        ExecuteResult(data=[{"id": "paper-1", "lifecycle_status": "ingested"}]),
    )
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.post("/admin/publish-paper", params={"exam_name": "UPSC CSE", "exam_year": 2023})
    assert resp.status_code == 200
    assert resp.json()["paper"]["publish_status"] == "publishable_with_hidden_rows"


# ══════════════════════════════════════════════════════════
# POST /admin/add-blank-question
# ══════════════════════════════════════════════════════════

def test_add_blank_question_success(client, monkeypatch, fake_db):
    monkeypatch.setattr(router_mod, "resolve_paper_id", lambda exam_name, exam_year, sb: "paper-1")
    monkeypatch.setattr(router_mod, "merge_quality_fields", lambda row, *a, **kw: {})
    fake_db.queue(ExecuteResult(data=[{"id": "new-q"}]))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    monkeypatch.setattr(router_mod, "sync_paper_question_counts", lambda paper_id, sb: None)
    resp = client.post("/admin/add-blank-question", json={"exam_name": "UPSC CSE", "exam_year": 2023, "question_number": 5})
    assert resp.status_code == 200
    assert resp.json()["status"] == "success"


def test_add_blank_question_failure_returns_500(client, monkeypatch, fake_db):
    monkeypatch.setattr(router_mod, "resolve_paper_id", lambda exam_name, exam_year, sb: "paper-1")
    monkeypatch.setattr(router_mod, "merge_quality_fields", lambda row, *a, **kw: {})
    fake_db.queue(RuntimeError("db down"))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.post("/admin/add-blank-question", json={"exam_name": "UPSC CSE", "exam_year": 2023})
    assert resp.status_code == 500


# ══════════════════════════════════════════════════════════
# DELETE /admin/delete-exam
# ══════════════════════════════════════════════════════════

def test_delete_exam_soft_delete_default(client, monkeypatch, fake_db):
    fake_db.queue(
        ExecuteResult(data=[{"id": "paper-1"}]),
        ExecuteResult(data=[{"id": "q1"}, {"id": "q2"}]),
    )
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    monkeypatch.setattr(router_mod, "refresh_paper_publish_state", lambda paper_id, sb: None)
    resp = client.delete("/admin/delete-exam", params={"exam_name": "UPSC CSE", "exam_year": 2023})
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "soft_deleted"
    assert body["affected"] == 2


def test_delete_exam_hard_delete(client, monkeypatch, fake_db):
    fake_db.queue(
        ExecuteResult(data=[]),
        ExecuteResult(data=[{"id": "q1"}]),
    )
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.delete("/admin/delete-exam", params={"exam_name": "UPSC CSE", "exam_year": 2023, "hard_delete": True})
    assert resp.status_code == 200
    assert resp.json()["status"] == "hard_deleted"


def test_delete_exam_failure_returns_500(client, monkeypatch, fake_db):
    fake_db.queue(RuntimeError("db down"))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.delete("/admin/delete-exam", params={"exam_name": "UPSC CSE", "exam_year": 2023})
    assert resp.status_code == 500


# ══════════════════════════════════════════════════════════
# retag / retag-all / normalize-taxonomy / generate-explanations / validate-answers
# ══════════════════════════════════════════════════════════

def test_retag_success(client, monkeypatch):
    import pipeline as real_pipeline
    monkeypatch.setattr(real_pipeline, "retag_exam", lambda exam_name, exam_year: {"tagged": 10})
    resp = client.post("/admin/retag", params={"exam_name": "UPSC CSE", "exam_year": 2023})
    assert resp.status_code == 200
    assert resp.json() == {"tagged": 10}


def test_retag_failure(client, monkeypatch):
    import pipeline as real_pipeline

    def _boom(exam_name, exam_year):
        raise RuntimeError("boom")

    monkeypatch.setattr(real_pipeline, "retag_exam", _boom)
    resp = client.post("/admin/retag", params={"exam_name": "UPSC CSE", "exam_year": 2023})
    assert resp.status_code == 500


def test_retag_all_success(client, monkeypatch):
    import pipeline as real_pipeline
    monkeypatch.setattr(real_pipeline, "retag_all_exams", lambda: {"tagged": 500})
    resp = client.post("/admin/retag-all")
    assert resp.status_code == 200
    assert resp.json() == {"tagged": 500}


def test_normalize_taxonomy_success(client, monkeypatch):
    import pipeline as real_pipeline
    monkeypatch.setattr(real_pipeline, "normalize_subject_taxonomy", lambda: {"renamed": 3})
    resp = client.post("/admin/normalize-taxonomy")
    assert resp.status_code == 200
    assert resp.json() == {"renamed": 3}


def test_generate_explanations_success(client, monkeypatch):
    import pipeline as real_pipeline
    monkeypatch.setattr(router_mod, "_resolve_admin_exam_name", lambda name, year: name)
    monkeypatch.setattr(real_pipeline, "generate_explanations_bulk", lambda exam_name, exam_year: {"generated": 5})
    monkeypatch.setattr(router_mod, "_question_rows_for_exam", lambda *a, **kw: [])
    monkeypatch.setattr(router_mod, "_explanation_coverage_summary", lambda rows: {"eligible_total": 10, "eligible_generated": 8})
    resp = client.post("/admin/generate-explanations", params={"exam_name": "UPSC CSE", "exam_year": 2023})
    assert resp.status_code == 200
    body = resp.json()
    assert body["generated"] == 5
    assert body["coverage"]["eligible_generated"] == 8
    assert "8/10" in body["message"]


def test_generate_explanations_failure(client, monkeypatch):
    import pipeline as real_pipeline

    def _boom(exam_name, exam_year):
        raise RuntimeError("boom")

    monkeypatch.setattr(router_mod, "_resolve_admin_exam_name", lambda name, year: name)
    monkeypatch.setattr(real_pipeline, "generate_explanations_bulk", _boom)
    resp = client.post("/admin/generate-explanations", params={"exam_name": "UPSC CSE", "exam_year": 2023})
    assert resp.status_code == 500


def test_validate_answers_success(client, monkeypatch):
    import pipeline as real_pipeline
    monkeypatch.setattr(real_pipeline, "validate_answers_bulk", lambda exam_name, exam_year: {"validated": 20})
    resp = client.post("/admin/validate-answers", params={"exam_name": "UPSC CSE", "exam_year": 2023})
    assert resp.status_code == 200
    assert resp.json() == {"validated": 20}


# ══════════════════════════════════════════════════════════
# POST /admin/fix-explanation-mismatches
# ══════════════════════════════════════════════════════════

def test_fix_explanation_mismatches_no_flagged_questions(client, monkeypatch, fake_db):
    fake_db.queue(ExecuteResult(data=[]))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.post("/admin/fix-explanation-mismatches")
    assert resp.status_code == 200
    assert resp.json()["deleted"] == 0


def test_fix_explanation_mismatches_dry_run(client, monkeypatch, fake_db):
    fake_db.queue(
        ExecuteResult(data=[{"id": "q1", "correct_answer": "A", "exam_name": "UPSC"}]),
        ExecuteResult(data=[{"question_id": "q1"}]),
    )
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.post("/admin/fix-explanation-mismatches", params={"dry_run": True})
    assert resp.status_code == 200
    body = resp.json()
    assert body["dry_run"] is True
    assert body["explanations_to_delete"] == 1


def test_fix_explanation_mismatches_deletes_and_regenerates_status(client, monkeypatch, fake_db):
    fake_db.queue(
        ExecuteResult(data=[{"id": "q1", "correct_answer": "A", "exam_name": "UPSC"}]),
        ExecuteResult(data=[{"question_id": "q1"}]),
        ExecuteResult(data=None),  # explanations delete
        ExecuteResult(data=None),  # questions update explanation_status=missing
    )
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.post("/admin/fix-explanation-mismatches", params={"dry_run": False})
    assert resp.status_code == 200
    assert resp.json()["deleted"] == 1


# ══════════════════════════════════════════════════════════
# _is_cbt_answer_verification_candidate (pure)
# ══════════════════════════════════════════════════════════

def test_is_cbt_candidate_requires_needs_review():
    row = {"needs_review": False, "correct_answer": "A"}
    assert router_mod._is_cbt_answer_verification_candidate(row, {}) is False


def test_is_cbt_candidate_requires_valid_answer_letter():
    row = {"needs_review": True, "correct_answer": "Z"}
    assert router_mod._is_cbt_answer_verification_candidate(row, {}) is False


def test_is_cbt_candidate_true_for_cbt_extractor_type():
    row = {"needs_review": True, "correct_answer": "A", "paper_id": "p1", "exam_name": "X", "shift_label": ""}
    paper_by_id = {"p1": {"extractor_type": "cbt"}}
    assert router_mod._is_cbt_answer_verification_candidate(row, paper_by_id) is True


def test_is_cbt_candidate_true_for_shift_label():
    row = {"needs_review": True, "correct_answer": "A", "paper_id": "", "exam_name": "X", "shift_label": "Shift 1"}
    assert router_mod._is_cbt_answer_verification_candidate(row, {}) is True


def test_is_cbt_candidate_false_for_plain_exam():
    row = {"needs_review": True, "correct_answer": "A", "paper_id": "", "exam_name": "UPSC CSE Prelims", "shift_label": ""}
    assert router_mod._is_cbt_answer_verification_candidate(row, {}) is False


# ══════════════════════════════════════════════════════════
# POST /admin/verify-cbt-answers
# ══════════════════════════════════════════════════════════

def test_verify_cbt_answers_requires_exam_name_with_year(client):
    resp = client.post("/admin/verify-cbt-answers", params={"exam_year": 2023})
    assert resp.status_code == 400


def test_verify_cbt_answers_dry_run_preview(client, monkeypatch):
    candidates = [
        {"id": "q1", "exam_name": "UPSC CBT", "exam_year": 2023, "paper_id": "p1", "shift_label": ""},
        {"id": "q2", "exam_name": "UPSC CBT", "exam_year": 2023, "paper_id": "p1", "shift_label": "Shift 2"},
    ]
    paper_by_id = {"p1": {"extractor_type": "cbt"}}
    monkeypatch.setattr(router_mod, "_collect_cbt_answer_verification_candidates", lambda **kw: (candidates, paper_by_id))
    resp = client.post("/admin/verify-cbt-answers", params={"dry_run": True})
    assert resp.status_code == 200
    body = resp.json()
    assert body["candidate_count"] == 2
    assert body["exams"][0]["count"] == 2


def test_verify_cbt_answers_applies_updates(client, monkeypatch, fake_db):
    candidates = [{"id": "q1", "exam_name": "UPSC CBT", "exam_year": 2023, "paper_id": "p1",
                   "shift_label": "", "explanation_status": ""}]
    paper_by_id = {"p1": {"extractor_type": "cbt"}}
    monkeypatch.setattr(router_mod, "_collect_cbt_answer_verification_candidates", lambda **kw: (candidates, paper_by_id))
    monkeypatch.setattr(router_mod, "merge_quality_fields", lambda row, *a, **kw: {})
    monkeypatch.setattr(router_mod, "recompute_practice_ready_for_exam", lambda exam_name, exam_year, sb: None)
    fake_db.queue(ExecuteResult(data=None))  # questions.update(...).eq("id", "q1").execute()
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.post("/admin/verify-cbt-answers", params={"dry_run": False})
    assert resp.status_code == 200
    body = resp.json()
    assert body["updated"] == 1
    assert body["dry_run"] is False


# ══════════════════════════════════════════════════════════
# GET /admin/explanation-mismatches, POST /admin/repair-explanation-mismatches
# ══════════════════════════════════════════════════════════

def test_list_explanation_mismatches(client, monkeypatch):
    monkeypatch.setattr(router_mod, "_find_explanation_answer_mismatches", lambda exam_name, exam_year: [
        {"question_id": "q1"}, {"question_id": "q2"},
    ])
    resp = client.get("/admin/explanation-mismatches", params={"limit": 1})
    assert resp.status_code == 200
    body = resp.json()
    assert body["total"] == 2
    assert len(body["items"]) == 1


def test_repair_explanation_mismatches_dry_run(client, monkeypatch):
    monkeypatch.setattr(router_mod, "_find_explanation_answer_mismatches", lambda exam_name, exam_year: [
        {"question_id": "q1", "question_number": 1},
    ])
    resp = client.post("/admin/repair-explanation-mismatches", params={"dry_run": True})
    assert resp.status_code == 200
    body = resp.json()
    assert body["dry_run"] is True
    assert body["count"] == 1


def test_repair_explanation_mismatches_none_found(client, monkeypatch):
    monkeypatch.setattr(router_mod, "_find_explanation_answer_mismatches", lambda exam_name, exam_year: [])
    resp = client.post("/admin/repair-explanation-mismatches")
    assert resp.status_code == 200
    assert resp.json() == {"repaired": 0, "attempted": 0, "failed": []}


def test_repair_explanation_mismatches_success_without_answer_change(client, monkeypatch, fake_db):
    monkeypatch.setattr(router_mod, "_find_explanation_answer_mismatches", lambda exam_name, exam_year: [
        {"question_id": "q1", "question_number": 1},
    ])
    import pipeline as real_pipeline
    import question_repairs as real_question_repairs
    monkeypatch.setattr(real_pipeline, "generate_single_explanation", lambda qid: {"explanation": "x"})
    monkeypatch.setattr(real_question_repairs, "apply_latest_answer_correction", lambda qid, sb: False)
    fake_db.queue(ExecuteResult(data=None), ExecuteResult(data=None))  # delete + status update
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.post("/admin/repair-explanation-mismatches")
    assert resp.status_code == 200
    body = resp.json()
    assert body["repaired"] == 1
    assert body["answer_repairs_applied"] == 0


def test_repair_explanation_mismatches_reruns_after_answer_correction(client, monkeypatch, fake_db):
    monkeypatch.setattr(router_mod, "_find_explanation_answer_mismatches", lambda exam_name, exam_year: [
        {"question_id": "q1", "question_number": 1},
    ])
    import pipeline as real_pipeline
    import question_repairs as real_question_repairs
    monkeypatch.setattr(real_pipeline, "generate_single_explanation", lambda qid: {"explanation": "x"})
    monkeypatch.setattr(real_question_repairs, "apply_latest_answer_correction", lambda qid, sb: True)
    fake_db.queue(
        ExecuteResult(data=None), ExecuteResult(data=None),  # first delete + status update
        ExecuteResult(data=None), ExecuteResult(data=None),  # second pass delete + status update
    )
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.post("/admin/repair-explanation-mismatches")
    assert resp.status_code == 200
    body = resp.json()
    assert body["repaired"] == 1
    assert body["answer_repairs_applied"] == 1


def test_repair_explanation_mismatches_generation_failure_recorded(client, monkeypatch, fake_db):
    monkeypatch.setattr(router_mod, "_find_explanation_answer_mismatches", lambda exam_name, exam_year: [
        {"question_id": "q1", "question_number": 1},
    ])
    import pipeline as real_pipeline
    monkeypatch.setattr(real_pipeline, "generate_single_explanation", lambda qid: None)
    fake_db.queue(ExecuteResult(data=None), ExecuteResult(data=None))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.post("/admin/repair-explanation-mismatches")
    assert resp.status_code == 200
    body = resp.json()
    assert body["repaired"] == 0
    assert body["failed"] == [{"question_id": "q1", "question_number": 1}]


# ══════════════════════════════════════════════════════════
# GET /admin/question-repairs, POST /admin/apply-question-repair/{id}
# ══════════════════════════════════════════════════════════

def test_list_question_repairs_basic(client, monkeypatch, fake_db):
    fake_db.queue(ExecuteResult(data=[{"id": "r1", "question_id": "q1", "status": "proposed"}]))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.get("/admin/question-repairs")
    assert resp.status_code == 200
    assert resp.json()["total"] == 1


def test_list_question_repairs_filtered_by_exam(client, monkeypatch, fake_db):
    fake_db.queue(
        ExecuteResult(data=[{"id": "r1", "question_id": "q1", "status": "proposed"},
                            {"id": "r2", "question_id": "q2", "status": "proposed"}]),
        ExecuteResult(data=[{"id": "q1", "exam_name": "UPSC CSE", "exam_year": 2023, "question_number": 1},
                            {"id": "q2", "exam_name": "SSC CGL", "exam_year": 2022, "question_number": 5}]),
    )
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.get("/admin/question-repairs", params={"exam_name": "UPSC CSE", "exam_year": 2023})
    assert resp.status_code == 200
    body = resp.json()
    assert body["total"] == 1
    assert body["items"][0]["question_id"] == "q1"


def test_apply_question_repair_not_found(client, monkeypatch, fake_db):
    fake_db.queue(ExecuteResult(data=None))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.post("/admin/apply-question-repair/missing")
    assert resp.status_code == 404


def test_apply_question_repair_already_applied(client, monkeypatch, fake_db):
    fake_db.queue(ExecuteResult(data={"id": "r1", "status": "applied"}))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.post("/admin/apply-question-repair/r1")
    assert resp.status_code == 200
    assert resp.json()["status"] == "already_applied"


def test_apply_question_repair_success(client, monkeypatch, fake_db):
    fake_db.queue(ExecuteResult(data={"id": "r1", "status": "proposed"}))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    import question_repairs as real_question_repairs
    monkeypatch.setattr(real_question_repairs, "apply_question_repair", lambda repair, sb: True)
    resp = client.post("/admin/apply-question-repair/r1")
    assert resp.status_code == 200
    assert resp.json()["status"] == "applied"


def test_apply_question_repair_rejected_by_helper(client, monkeypatch, fake_db):
    fake_db.queue(ExecuteResult(data={"id": "r1", "status": "proposed"}))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    import question_repairs as real_question_repairs
    monkeypatch.setattr(real_question_repairs, "apply_question_repair", lambda repair, sb: False)
    resp = client.post("/admin/apply-question-repair/r1")
    assert resp.status_code == 400


# ══════════════════════════════════════════════════════════
# POST /admin/ai-detect-answers
# ══════════════════════════════════════════════════════════

def test_ai_detect_answers_dry_run(client, monkeypatch, fake_db):
    fake_db.queue(ExecuteResult(data=[
        {"id": "q1", "question_number": 1, "question_text": "Q1", "option_a": "a", "option_b": "b",
         "option_c": "c", "option_d": "d", "correct_answer": ""},
        {"id": "q2", "question_number": 2, "question_text": "Q2", "option_a": "a", "option_b": "b",
         "option_c": "c", "option_d": "d", "correct_answer": "A"},
    ]))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.post("/admin/ai-detect-answers", params={"exam_name": "UPSC CSE", "dry_run": True})
    assert resp.status_code == 200
    body = resp.json()
    assert body["total"] == 2
    assert body["missing_answers"] == 1


def test_ai_detect_answers_nothing_pending(client, monkeypatch, fake_db):
    fake_db.queue(ExecuteResult(data=[
        {"id": "q1", "question_number": 1, "question_text": "Q1", "option_a": "a", "option_b": "b",
         "option_c": "c", "option_d": "d", "correct_answer": "A"},
    ]))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.post("/admin/ai-detect-answers", params={"exam_name": "UPSC CSE"})
    assert resp.status_code == 200
    assert resp.json()["message"] == "All questions already have answers"


class _FakeGenaiModels:
    def __init__(self, response_text):
        self._response_text = response_text

    def generate_content(self, model, contents, config):
        class _Resp:
            text = self._response_text
        return _Resp()


class _FakeGenaiClient:
    def __init__(self, response_text):
        self.models = _FakeGenaiModels(response_text)


def test_ai_detect_answers_applies_detected_answer(client, monkeypatch, fake_db):
    fake_db.queue(
        ExecuteResult(data=[
            {"id": "q1", "question_number": 1, "question_text": "Q1", "option_a": "a", "option_b": "b",
             "option_c": "c", "option_d": "d", "correct_answer": ""},
        ]),
        ExecuteResult(data=None),  # per-question update after AI detection
    )
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    monkeypatch.setattr(
        router_mod, "_get_main_genai_client",
        lambda: _FakeGenaiClient('[{"id": 1, "answer": "A"}]'),
    )
    resp = client.post("/admin/ai-detect-answers", params={"exam_name": "UPSC CSE"})
    assert resp.status_code == 200
    body = resp.json()
    assert body["updated"] == 1
    assert body["errors"] == 0


def test_ai_detect_answers_503_when_client_unavailable(client, monkeypatch, fake_db):
    fake_db.queue(ExecuteResult(data=[
        {"id": "q1", "question_number": 1, "question_text": "Q1", "option_a": "a", "option_b": "b",
         "option_c": "c", "option_d": "d", "correct_answer": ""},
    ]))
    monkeypatch.setattr(router_mod, "supabase", fake_db)

    def _boom():
        raise RuntimeError("no credentials")

    monkeypatch.setattr(router_mod, "_get_main_genai_client", _boom)
    resp = client.post("/admin/ai-detect-answers", params={"exam_name": "UPSC CSE"})
    assert resp.status_code == 503


# ══════════════════════════════════════════════════════════
# DELETE /admin/explanations, POST /admin/explanations/fix-stale
# ══════════════════════════════════════════════════════════

def test_delete_explanations_no_questions(client, monkeypatch, fake_db):
    fake_db.queue(ExecuteResult(data=[]))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.delete("/admin/explanations", params={"exam_name": "UPSC CSE"})
    assert resp.status_code == 200
    assert resp.json()["deleted"] == 0


def test_delete_explanations_dry_run(client, monkeypatch, fake_db):
    fake_db.queue(
        ExecuteResult(data=[{"id": "q1"}, {"id": "q2"}]),
        ExecuteResult(data=[{"question_id": "q1"}], count=1),
    )
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.delete("/admin/explanations", params={"exam_name": "UPSC CSE", "dry_run": True})
    assert resp.status_code == 200
    body = resp.json()
    assert body["dry_run"] is True
    assert body["questions"] == 2
    assert body["explanations_to_delete"] == 1


def test_delete_explanations_success(client, monkeypatch, fake_db):
    fake_db.queue(
        ExecuteResult(data=[{"id": "q1"}]),
        ExecuteResult(data=[{"question_id": "q1"}], count=1),
        ExecuteResult(data=None),  # explanations delete
        ExecuteResult(data=None),  # questions update explanation_status
    )
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.delete("/admin/explanations", params={"exam_name": "UPSC CSE"})
    assert resp.status_code == 200
    assert resp.json()["deleted"] == 1


def test_fix_stale_explanations_no_verified_questions(client, monkeypatch, fake_db):
    fake_db.queue(ExecuteResult(data=[]))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.post("/admin/explanations/fix-stale")
    assert resp.status_code == 200
    assert resp.json()["stale_found"] == 0


def test_fix_stale_explanations_dry_run(client, monkeypatch, fake_db):
    fake_db.queue(
        ExecuteResult(data=[{"id": "q1", "exam_name": "UPSC CSE", "exam_year": 2023, "needs_review": False}]),
        ExecuteResult(data=[{"question_id": "q1", "source": "generated-unverified-answer"}]),
    )
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.post("/admin/explanations/fix-stale", params={"dry_run": True})
    assert resp.status_code == 200
    body = resp.json()
    assert body["stale_found"] == 1
    assert body["dry_run"] is True


def test_fix_stale_explanations_deletes_and_regenerates(client, monkeypatch, fake_db):
    fake_db.queue(
        ExecuteResult(data=[{"id": "q1", "exam_name": "UPSC CSE", "exam_year": 2023, "needs_review": False}]),
        ExecuteResult(data=[{"question_id": "q1", "source": "generated-unverified-answer"}]),
        ExecuteResult(data=None),  # delete stale explanation
    )
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    import pipeline as real_pipeline
    monkeypatch.setattr(real_pipeline, "generate_explanations_bulk", lambda exam_name, exam_year: {"generated": 1, "errors": 0})
    resp = client.post("/admin/explanations/fix-stale")
    assert resp.status_code == 200
    body = resp.json()
    assert body["stale_deleted"] == 1
    assert body["regenerated"] == 1


# ══════════════════════════════════════════════════════════
# GET /admin/cost-log
# ══════════════════════════════════════════════════════════

def test_cost_log_missing_file_returns_empty(client):
    resp = client.get("/admin/cost-log")
    assert resp.status_code == 200
    assert resp.json() == {"runs": [], "total_inr": 0}


def test_cost_log_reads_and_totals_runs(client):
    cache_dir = Path(__file__).resolve().parent.parent / "routers" / "cache"
    cache_dir.mkdir(parents=True, exist_ok=True)
    (cache_dir / "cost_log.json").write_text(json.dumps([
        {"run": 1, "total_inr": 1.5}, {"run": 2, "total_inr": 2.25},
    ]))
    resp = client.get("/admin/cost-log")
    assert resp.status_code == 200
    body = resp.json()
    assert body["total_inr"] == 3.75
    assert body["runs"][0]["run"] == 2  # reversed — most recent first


# ══════════════════════════════════════════════════════════
# GET /admin/questions, /admin/questions/{id}
# ══════════════════════════════════════════════════════════

def test_list_all_questions_basic(client, monkeypatch, fake_db):
    fake_db.queue(ExecuteResult(data=[
        {"id": "q1", "question_number": 1}, {"id": "q2", "question_number": 2},
    ]))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.get("/admin/questions", params={"exam_name": "UPSC CSE", "exam_year": 2023, "distinct_question_numbers": False})
    assert resp.status_code == 200
    body = resp.json()
    assert body["total_count"] == 2
    assert len(body["questions"]) == 2


def test_get_admin_question_not_found(client, monkeypatch, fake_db):
    fake_db.queue(ExecuteResult(data=[]))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.get("/admin/questions/missing")
    assert resp.status_code == 404


def test_get_admin_question_success(client, monkeypatch, fake_db):
    fake_db.queue(ExecuteResult(data=[{"id": "q1", "is_active": False}]))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.get("/admin/questions/q1")
    assert resp.status_code == 200
    assert resp.json()["id"] == "q1"


# ══════════════════════════════════════════════════════════
# GET /admin/flags, resolve, dismiss-all
# ══════════════════════════════════════════════════════════

def test_get_flags_none_meeting_threshold(client, monkeypatch, fake_db):
    fake_db.queue(ExecuteResult(data=[]))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.get("/admin/flags")
    assert resp.status_code == 200
    assert resp.json() == {"flags": [], "total": 0}


def test_get_flags_groups_and_sorts_by_count(client, monkeypatch, fake_db):
    fake_db.queue(
        ExecuteResult(data=[
            {"id": "f1", "question_id": "q1", "user_id": "u1", "flag_type": "wrong_answer", "note": None, "created_at": "t1"},
            {"id": "f2", "question_id": "q2", "user_id": "u2", "flag_type": "poor_quality", "note": None, "created_at": "t2"},
            {"id": "f3", "question_id": "q2", "user_id": "u3", "flag_type": "outdated", "note": None, "created_at": "t3"},
        ]),
        ExecuteResult(data=[
            {"id": "q1", "question_text": "Q1?", "exam_name": "UPSC", "exam_year": 2023, "subject": "P", "topic": "T", "flag_count": 1, "is_active": True, "needs_review": False},
            {"id": "q2", "question_text": "Q2?", "exam_name": "UPSC", "exam_year": 2023, "subject": "P", "topic": "T", "flag_count": 2, "is_active": True, "needs_review": False},
        ]),
    )
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.get("/admin/flags", params={"min_flags": 1})
    assert resp.status_code == 200
    body = resp.json()
    assert body["total"] == 2
    assert body["flags"][0]["question_id"] == "q2"  # 2 flags, sorted first


def test_resolve_flag_not_found(client, monkeypatch, fake_db):
    fake_db.queue(ExecuteResult(data=[]))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.post("/admin/flags/missing/resolve", params={"action": "dismiss"})
    assert resp.status_code == 404


def test_resolve_flag_dismiss(client, monkeypatch, fake_db):
    fake_db.queue(
        ExecuteResult(data=[{"question_id": "q1"}]),  # flag lookup
        ExecuteResult(data=None),                      # flag delete
        ExecuteResult(data=[], count=0),                # recalculate remaining count
        ExecuteResult(data=None),                       # flag_count update
    )
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.post("/admin/flags/f1/resolve", params={"action": "dismiss"})
    assert resp.status_code == 200
    assert resp.json() == {"status": "resolved", "action": "dismiss", "question_id": "q1"}


def test_resolve_flag_hide(client, monkeypatch, fake_db):
    fake_db.queue(
        ExecuteResult(data=[{"question_id": "q1"}]),   # flag lookup
        ExecuteResult(data=None),                       # flag delete
        ExecuteResult(data=None),                       # is_active=False update
        ExecuteResult(data=[{"paper_id": "p1"}]),       # paper_id lookup for refresh
        ExecuteResult(data=[], count=0),                 # recalculate remaining count
        ExecuteResult(data=None),                        # flag_count update
    )
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    monkeypatch.setattr(router_mod, "refresh_paper_publish_state", lambda paper_id, sb: None)
    resp = client.post("/admin/flags/f1/resolve", params={"action": "hide"})
    assert resp.status_code == 200
    assert resp.json()["action"] == "hide"


def test_dismiss_all_flags(client, monkeypatch, fake_db):
    fake_db.queue(ExecuteResult(data=None), ExecuteResult(data=None))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.post("/admin/flags/dismiss-all/q1")
    assert resp.status_code == 200
    assert resp.json() == {"status": "dismissed", "question_id": "q1"}


# ══════════════════════════════════════════════════════════
# GET /admin/explanation/{id} (admin variant — generates for blocked papers too)
# ══════════════════════════════════════════════════════════

def test_admin_get_explanation_not_found(client, monkeypatch, fake_db):
    fake_db.queue(ExecuteResult(data=None))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.get("/admin/explanation/missing")
    assert resp.status_code == 404


def test_admin_get_explanation_success(client, monkeypatch, fake_db):
    fake_db.queue(ExecuteResult(data={"id": "q1", "correct_answer": "A", "needs_review": False}))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    import pipeline as real_pipeline
    monkeypatch.setattr(real_pipeline, "generate_single_explanation", lambda qid: {"question_id": qid, "explanation": "text"})
    resp = client.get("/admin/explanation/q1")
    assert resp.status_code == 200
    assert resp.json()["explanation"] == "text"


def test_admin_get_explanation_generation_failure(client, monkeypatch, fake_db):
    fake_db.queue(ExecuteResult(data={"id": "q1", "correct_answer": "A", "needs_review": False}))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    import pipeline as real_pipeline

    def _boom(qid):
        raise RuntimeError("llm failed")

    monkeypatch.setattr(real_pipeline, "generate_single_explanation", _boom)
    resp = client.get("/admin/explanation/q1")
    assert resp.status_code == 200
    assert resp.json()["source"] == "unavailable-error"


# ══════════════════════════════════════════════════════════
# GET /admin/questions-meta, /admin/meta/catalog, /admin/meta/feed, /admin/topic-questions
# ══════════════════════════════════════════════════════════

def test_admin_questions_meta_cache_hit(client, monkeypatch):
    monkeypatch.setattr(router_mod, "get_admin_meta_cache", lambda: ([{"id": "q1"}], time.time()))
    resp = client.get("/admin/questions-meta")
    assert resp.status_code == 200
    body = resp.json()
    assert body["total"] == 1


def test_admin_questions_meta_cache_miss_queries_db(client, monkeypatch, fake_db):
    monkeypatch.setattr(router_mod, "get_admin_meta_cache", lambda: (None, 0.0))
    monkeypatch.setattr(router_mod, "set_admin_meta_cache", lambda value, ts: None)
    fake_db.queue(ExecuteResult(data=[{"id": "q1"}, {"id": "q2"}]))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.get("/admin/questions-meta")
    assert resp.status_code == 200
    assert resp.json()["total"] == 2


def test_admin_catalog_summary(client, monkeypatch):
    monkeypatch.setattr(router_mod, "get_admin_meta_cache", lambda: ([{"id": "q1", "exam_name": "UPSC", "exam_year": 2023}], time.time()))
    monkeypatch.setattr(router_mod, "_dedupe_admin_meta_rows", lambda rows: rows)
    monkeypatch.setattr(router_mod, "build_catalog_from_meta", lambda rows: {"commission_map": {"UPSC": {}}})
    resp = client.get("/admin/meta/catalog")
    assert resp.status_code == 200
    assert resp.json() == {"commission_map": {"UPSC": {}}}


def test_admin_feed_summary(client, monkeypatch):
    monkeypatch.setattr(router_mod, "get_admin_meta_cache", lambda: ([{"id": "q1"}], time.time()))
    monkeypatch.setattr(router_mod, "_dedupe_admin_meta_rows", lambda rows: rows)
    monkeypatch.setattr(router_mod, "build_feed_from_meta", lambda rows: {"subjects": []})
    resp = client.get("/admin/meta/feed")
    assert resp.status_code == 200
    assert resp.json() == {"subjects": []}


def test_admin_topic_questions(client, monkeypatch):
    monkeypatch.setattr(router_mod, "_topic_bucket_questions", lambda **kw: {"questions": [{"id": "q1"}]})
    resp = client.get("/admin/topic-questions", params={"subject": "Polity", "topic": "T1"})
    assert resp.status_code == 200
    assert resp.json() == {"questions": [{"id": "q1"}]}


def test_admin_topic_questions_failure(client, monkeypatch):
    def _boom(**kw):
        raise RuntimeError("boom")
    monkeypatch.setattr(router_mod, "_topic_bucket_questions", _boom)
    resp = client.get("/admin/topic-questions", params={"subject": "Polity", "topic": "T1"})
    assert resp.status_code == 500
