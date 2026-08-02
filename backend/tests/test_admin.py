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
from fastapi import FastAPI, HTTPException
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
