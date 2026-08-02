"""
UPSC AI Strategy Engine — FastAPI Backend
Admin-Only Architecture: No public upload. Users only consume data.

Endpoints:
  PUBLIC (no auth):
    GET  /health          — API status
    GET  /questions       — Filtered + paginated questions
    GET  /questions/{id}  — Single question with answer
    GET  /explanation/{id}— Lazy-loaded explanation
    GET  /practice        — Random questions for practice
    GET  /stats           — Dashboard statistics
  
  AUTH REQUIRED (Firebase token):
    POST /attempt         — Record user attempt
  
  ADMIN ONLY (API key):
    POST   /admin/upload-pdf       — Upload + process PDF
    PATCH  /admin/questions/{id}    — Toggle is_active / edit
    DELETE /admin/questions/{id}    — Hard delete
    GET    /admin/questions         — All questions (including inactive)
"""
import patch_print
import os
try:
    import certifi
    os.environ['SSL_CERT_FILE'] = certifi.where()
except ImportError:
    pass
import asyncio
import concurrent.futures as _cf
import hashlib
import os
import secrets
import json
import time
import tempfile
import threading
import re
import html
import logging
from datetime import datetime, timezone, timedelta
from pathlib import Path
from typing import Any, Optional

from dotenv import load_dotenv
load_dotenv()

import httpx

from google import genai as _genai_main
from google.genai import types as _gtypes
from functools import lru_cache
import jwt
if not logging.getLogger().handlers:
    logging.basicConfig(
        level=getattr(logging, os.getenv("LOG_LEVEL", "INFO").upper(), logging.INFO),
        format="%(levelname)s:%(name)s:%(message)s",
    )
meta_cache_logger = logging.getLogger("public_meta.cache")
meta_db_logger = logging.getLogger("public_meta.db")
# _GENAI_EXECUTOR moved to config.py (shared with routers/public.py).
# _JOB_EXECUTOR, _UPLOAD_PDF_DIR, _get_main_genai_client, _persist_uploaded_pdf,
# _resolve_job_pdf_path all moved to routers/admin.py (only caller).

from fastapi import BackgroundTasks, FastAPI, HTTPException, Header, Query, Depends, UploadFile, File, Form, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import HTMLResponse, JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware
from pydantic import BaseModel, Field

from config import supabase, verify_firebase_token
from auth import get_current_user, verify_admin, _resolve_uid_pair
from subscriptions import (
    _require_exam_access,
    _get_subscription_cached,
    _get_free_papers_set,
    _infer_commission_from_exam_name,
    invalidate_free_papers_cache,
)
from routers.engagement import invalidate_leaderboard_cache
from routers.public import _BatchExplRequest, _explanation_unavailable_payload
from meta_cache import (
    _ADMIN_META_CACHE_TTL,
    _EXAM_QS_CACHE_TTL_ADMIN,
    _EXPLANATION_CACHE_TTL,
    _QUEUE_ISSUE_ORDER,
    _STATS_CACHE_TTL,
    _apply_public_question_filter,
    _build_exam_paper_manifest,
    _build_exam_repair_queue,
    _canonical_student_question_count,
    _collect_public_exam_rows,
    _compute_publish_gate,
    _contradiction_map,
    _dedupe_admin_meta_rows,
    _dedupe_exam_rows_for_admin_session,
    _exam_quality_report,
    _explanation_contradicts_answer,
    _explanation_coverage_summary,
    _explanation_text_cache,
    _filter_question_write_payload,
    _find_explanation_answer_mismatches,
    _get_free_paper_ids,
    _get_public_catalog_summary,
    _get_public_commission_catalog,
    _get_public_feed_summary,
    _get_public_meta_snapshot,
    _invalidate_meta_cache,
    _meta_cache_control_header,
    _paper_publish_assessment,
    _practice_ready_mode,
    _public_include_all_questions,
    _question_has_explanation_contradiction,
    _question_rows_for_exam,
    _question_select_clause,
    _question_supported_columns,
    _repair_target_numbers_for_exam,
    _resolve_admin_exam_name,
    _row_is_public,
    _row_matches_selected_papers,
    _sanitize_public_question_row,
    _schedule_public_meta_warm,
    _stream_public_exam_page,
    _topic_bucket_questions,
    _topic_first_page_questions,
    get_stats_cache,
    set_stats_cache,
    get_admin_meta_cache,
    set_admin_meta_cache,
    update_catalog_summary_in_db,
)
from extractor.pattern_book_classifier import classify_pattern_book_pdf
from extractor.pattern_book_gemini_pilot import extract_pattern_book_question_pages_with_gemini
from extractor.pattern_book_gemini_stage12 import run_pattern_book_gemini_stage12
from extractor.pattern_book_phase_c_drafts import build_pattern_book_normalized_draft
from extractor.pattern_book_raw_blocks import build_phase_c_readiness_audit
from extraction_cleanup import clean_extracted_question
from canonical_taxonomy import apply_canonical_taxonomy, derive_canonical_taxonomy
from papers import (
    ensure_paper_for_existing_exam,
    ensure_paper_for_upload,
    get_latest_paper_for_exam,
    latest_live_exam_keys,
    latest_live_paper_ids,
    link_job_to_paper,
    mark_paper_lifecycle,
    normalize_exam_name,
    paper_id_for_job,
    public_paper_ids,
    recompute_practice_ready_for_all,
    recompute_practice_ready_for_exam,
    refresh_paper_publish_state,
    refresh_question_publish_state,
    resolve_paper_id,
    sync_paper_question_counts,
)
from row_quality import merge_quality_fields
from freeze_admin_catalog import freeze_current_admin_catalog
from public_metadata_helpers import (
    build_catalog_from_meta,
    build_exam_outline,
    build_exam_paper_manifest_from_rows,
    build_feed_from_meta,
    prefer_current_public_manifest_rows,
    public_row_identity,
    row_matches_search,
    safe_cursor_to_index,
)
from public_metadata_queries import collect_public_exam_rows
from public_metadata_queries import collect_public_question_meta_rows
from public_metadata_queries import build_exam_paper_manifest
from public_metadata_queries import stream_public_exam_page

# ── App ──────────────────────────────────────────────────
app = FastAPI(
    title="UPSC AI Strategy Engine API",
    version="2.0.0",
    description="Admin-managed exam platform. Users consume questions, admin manages content.",
)

from routers import payments as _payments_router
from routers import engagement as _engagement_router
from routers import public as _public_router
from routers import admin as _admin_router
app.include_router(_payments_router.router)
app.include_router(_engagement_router.router)
app.include_router(_public_router.router)
app.include_router(_admin_router.router)


@app.on_event("startup")
async def _startup_warm_cache():
    """Schedule public metadata warmup without blocking server readiness.

    /meta/catalog now serves from catalog_summary, and /meta/feed is lazy-loaded
    by the frontend, so startup should not wait for a full questions-table scan.
    """
    try:
        _schedule_public_meta_warm("startup")
        print("[startup] Public metadata warm scheduled — server ready")
    except Exception as exc:
        print(f"[startup] Public metadata warm scheduling failed (server still starting): {exc}")

_cors_origins = (
    os.getenv(
        "CORS_ORIGINS",
        "http://localhost:5173,http://localhost:4000,http://127.0.0.1:4000,http://localhost:4001,http://127.0.0.1:4001,http://localhost:4002,http://127.0.0.1:4002,http://localhost:4003,http://127.0.0.1:4003,http://localhost:4004,http://127.0.0.1:4004,http://localhost:4005,http://127.0.0.1:4005",
    )
    .split(",")
)
# Capacitor serves bundled Android assets from https://localhost. Keep this
# origin available even when production CORS_ORIGINS is supplied by Render.
for _native_origin in ("https://localhost", "capacitor://localhost"):
    if _native_origin not in _cors_origins:
        _cors_origins.append(_native_origin)
_cors_origin_regex = os.getenv(
    "CORS_ORIGIN_REGEX",
    r"^(http://localhost:\d+|http://127\.0\.0\.1:\d+)$",
).strip() or None


def _add_cors_headers(request: Request, response: Response) -> Response:
    origin = request.headers.get("origin")
    if origin:
        import re
        is_allowed = origin in _cors_origins or (
            _cors_origin_regex and re.match(_cors_origin_regex, origin)
        )
        if is_allowed:
            response.headers["Access-Control-Allow-Origin"] = origin
            response.headers["Access-Control-Allow-Credentials"] = "true"
            response.headers["Access-Control-Allow-Methods"] = "GET, POST, PATCH, DELETE, OPTIONS"
            response.headers["Access-Control-Allow-Headers"] = "Authorization, Content-Type, X-Admin-Key"
    return response


app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins,
    allow_origin_regex=_cors_origin_regex,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-Admin-Key"],
)


class _SecurityHeadersMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "no-referrer")
        response.headers.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
        if request.url.path.startswith(("/admin", "/user", "/payment", "/exam-sessions")):
            response.headers.setdefault("Cache-Control", "no-store")
        return response


app.add_middleware(_SecurityHeadersMiddleware)

_MAX_REQUEST_BYTES = int(os.getenv("MAX_REQUEST_MB", "100")) * 1024 * 1024


class _RequestSizeLimitMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        content_length = request.headers.get("content-length")
        if content_length:
            try:
                if int(content_length) > _MAX_REQUEST_BYTES:
                    response = JSONResponse({"detail": "Request body too large"}, status_code=413)
                    return _add_cors_headers(request, response)
            except ValueError:
                response = JSONResponse({"detail": "Invalid Content-Length"}, status_code=400)
                return _add_cors_headers(request, response)
        return await call_next(request)


app.add_middleware(_RequestSizeLimitMiddleware)

# ── Rate limiting (in-memory sliding window, Priority 6) ─────────────────────
import collections
_rate_limit_store: dict[str, collections.deque] = {}
_METRICS_STARTED_AT = datetime.now(timezone.utc)
_request_metrics_lock = threading.Lock()
_request_metrics: dict[str, dict[str, Any]] = {}


def _empty_request_metric(method: str, path: str) -> dict[str, Any]:
    return {
        "method": method,
        "path": path,
        "total": 0,
        "status_classes": {"2xx": 0, "3xx": 0, "4xx": 0, "5xx": 0, "other": 0},
        "status_codes": {},
        "total_duration_ms": 0,
        "avg_duration_ms": 0,
        "max_duration_ms": 0,
        "last_duration_ms": 0,
        "last_status_code": None,
        "last_seen_at": None,
    }


def _record_request_metric(method: str, path: str, status_code: int, duration_ms: int) -> None:
    class_key = f"{status_code // 100}xx" if 200 <= status_code <= 599 else "other"
    if class_key not in {"2xx", "3xx", "4xx", "5xx"}:
        class_key = "other"
    key = f"{method} {path}"
    now_iso = datetime.now(timezone.utc).isoformat()
    with _request_metrics_lock:
        metric = _request_metrics.setdefault(key, _empty_request_metric(method, path))
        metric["total"] += 1
        metric["status_classes"][class_key] += 1
        status_key = str(status_code)
        metric["status_codes"][status_key] = int(metric["status_codes"].get(status_key) or 0) + 1
        metric["total_duration_ms"] += duration_ms
        metric["avg_duration_ms"] = round(metric["total_duration_ms"] / max(1, metric["total"]), 2)
        metric["max_duration_ms"] = max(int(metric.get("max_duration_ms") or 0), duration_ms)
        metric["last_duration_ms"] = duration_ms
        metric["last_status_code"] = status_code
        metric["last_seen_at"] = now_iso


def _request_metrics_snapshot() -> list[dict[str, Any]]:
    with _request_metrics_lock:
        rows = []
        for metric in _request_metrics.values():
            status_classes = dict(metric.get("status_classes") or {})
            status_codes = dict(metric.get("status_codes") or {})
            rows.append({
                **metric,
                "status_classes": status_classes,
                "status_codes": status_codes,
                "count_2xx": int(status_classes.get("2xx") or 0),
                "count_5xx": int(status_classes.get("5xx") or 0),
            })
    rows.sort(key=lambda item: (-int(item.get("total") or 0), str(item.get("path") or "")))
    return rows


class _RequestMetricsMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        started = time.perf_counter()
        route = request.scope.get("route")
        path = getattr(route, "path", None) or request.url.path
        try:
            response = await call_next(request)
        except Exception:
            duration_ms = int((time.perf_counter() - started) * 1000)
            _record_request_metric(request.method, path, 500, duration_ms)
            raise
        route = request.scope.get("route")
        path = getattr(route, "path", None) or request.url.path
        duration_ms = int((time.perf_counter() - started) * 1000)
        _record_request_metric(request.method, path, response.status_code, duration_ms)
        response.headers.setdefault("Server-Timing", f"app;dur={duration_ms}")
        if duration_ms >= 2000 and request.method != "OPTIONS":
            print(
                f"[slow-request] method={request.method} path={path} "
                f"status={response.status_code} duration_ms={duration_ms}"
            )
        return response

# Per-UID scraping rate limit moved to auth.py (_check_uid_rate_limit).

# Lazy-explanation-generation rate limiting moved to routers/public.py
# (the only route that used it).
_RL_WINDOW_S = 60
_RL_MAX_PUBLIC = 120   # req/min for unauthenticated public endpoints
_RL_MAX_AUTH   = 300   # req/min for authenticated users

# _MAX_PDF_UPLOAD_BYTES, _MAX_ANSWER_KEY_BYTES, _read_pdf_upload moved to
# routers/admin.py (only caller — PDF/answer-key upload is admin-only).

_RL_CLEANUP_COUNTER = 0
_RL_CLEANUP_INTERVAL = 500  # clean stale IPs every N requests

class _RateLimitMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        # Ignore browser preflight noise and localhost admin traffic.
        # The admin UI fans out many parallel fetches (especially explanations),
        # and counting OPTIONS + authenticated admin reads against the same
        # per-IP bucket causes false 429s during normal use.
        if request.method == "OPTIONS":
            return await call_next(request)

        now = time.time()
        # In production behind Railway/Render/Nginx the real client IP arrives
        # via X-Forwarded-For. Fall back to the direct connection host only when
        # no forwarding header is present (local dev).
        forwarded_for = request.headers.get("x-forwarded-for", "").split(",")[0].strip()
        ip = forwarded_for or (request.client.host if request.client else "unknown")
        is_localhost = ip in {"127.0.0.1", "::1", "localhost"}
        is_admin_request = request.url.path.startswith("/admin/")
        admin_key = request.headers.get("x-admin-key")
        if is_localhost and is_admin_request and admin_key and secrets.compare_digest(admin_key, os.getenv("ADMIN_API_KEY") or ""):
            return await call_next(request)

        # Periodically evict IPs that have had no requests in the last window —
        # prevents the dict from growing unbounded with unique IPs over days of traffic.
        global _RL_CLEANUP_COUNTER
        _RL_CLEANUP_COUNTER += 1
        if _RL_CLEANUP_COUNTER >= _RL_CLEANUP_INTERVAL:
            _RL_CLEANUP_COUNTER = 0
            cutoff = now - _RL_WINDOW_S * 2
            stale = [k for k, dq in _rate_limit_store.items() if not dq or dq[-1] < cutoff]
            for k in stale:
                del _rate_limit_store[k]

        key = ip
        limit = _RL_MAX_AUTH if request.headers.get("Authorization") else _RL_MAX_PUBLIC
        dq = _rate_limit_store.setdefault(key, collections.deque())
        while dq and now - dq[0] > _RL_WINDOW_S:
            dq.popleft()
        if len(dq) >= limit:
            response = JSONResponse({"detail": "Rate limit exceeded. Try again in a minute."}, status_code=429)
            return _add_cors_headers(request, response)
        dq.append(now)
        return await call_next(request)

app.add_middleware(_RateLimitMiddleware)
app.add_middleware(_RequestMetricsMiddleware)
app.add_middleware(GZipMiddleware, minimum_size=1000)

# ── Startup: reset stuck jobs ─────────────────────────────────────────────
# If uvicorn was killed mid-run, jobs stay "processing" forever.
# Auto-requeueing them caused fresh sessions to immediately resume stale work,
# so on startup we now fail them explicitly and require an intentional retry.
try:
    _stuck_jobs = (
        supabase.table("jobs")
        .select("id, pdf_path, paper_id, exam_name, exam_year")
        .eq("status", "processing")
        .execute()
        .data or []
    )
    for _sj in _stuck_jobs:
        _sjid = _sj["id"]
        try:
            supabase.table("jobs").update({
                "status": "failed",
                "progress": 0,
                "error_log": "Server restarted mid-job — marked failed to avoid stale auto-resume. Retry intentionally or re-upload.",
            }).eq("id", _sjid).execute()
            print(f"[startup] Job {_sjid[:8]}: marked failed instead of auto-requeue")
        except Exception as _re:
            supabase.table("jobs").update({
                "status": "failed",
                "error_log": f"Server restarted — could not reset stale job cleanly ({_re}). Please retry or re-upload.",
                "progress": 0,
            }).eq("id", _sjid).execute()
            print(f"[startup] Job {_sjid[:8]}: reset failed — {_re}")

    if not _stuck_jobs:
        pass  # no stuck jobs on clean start
except Exception as _e:
    print(f"[startup] Could not handle stuck jobs: {_e}")

# ── Dependencies ─────────────────────────────────────────
# Moved to auth.py: token caching, get_current_user, optional_user,
# verify_admin, _resolve_uid_pair, _backfill_uid_mapping.


@app.get("/admin/me")
def admin_me(claims: dict = Depends(verify_admin)):
    """Lightweight probe used by the frontend to check if the signed-in user is admin."""
    return {"is_admin": True, "email": claims.get("email", "")}


@app.get("/admin/metrics")
def admin_metrics(_claims: dict = Depends(verify_admin)):
    """Service-level admin metrics for localhost and production diagnostics."""
    now = datetime.now(timezone.utc)
    active_since = now - timedelta(hours=24)
    db_health = "ok"
    active_users_last_24h = 0
    active_users_error = None

    try:
        res = (
            supabase.table("user_profiles")
            .select("firebase_uid", count="exact")
            .gte("last_seen_at", active_since.isoformat())
            .limit(1)
            .execute()
        )
        active_users_last_24h = int(res.count if res.count is not None else len(res.data or []))
    except Exception as exc:
        db_health = "degraded"
        active_users_error = str(exc)

    endpoints = _request_metrics_snapshot()
    total_requests = sum(int(item.get("total") or 0) for item in endpoints)
    total_duration_ms = sum(int(item.get("total_duration_ms") or 0) for item in endpoints)
    status_class_totals = {"2xx": 0, "3xx": 0, "4xx": 0, "5xx": 0, "other": 0}
    for item in endpoints:
        for key, value in (item.get("status_classes") or {}).items():
            status_class_totals[key] = int(status_class_totals.get(key) or 0) + int(value or 0)

    health_status = "ok" if db_health == "ok" and status_class_totals["5xx"] == 0 else "degraded"
    return {
        "service": {
            "status": health_status,
            "database": db_health,
            "started_at": _METRICS_STARTED_AT.isoformat(),
            "now": now.isoformat(),
            "uptime_seconds": int((now - _METRICS_STARTED_AT).total_seconds()),
        },
        "requests": {
            "total": total_requests,
            "avg_duration_ms": round(total_duration_ms / max(1, total_requests), 2),
            "max_duration_ms": max((int(item.get("max_duration_ms") or 0) for item in endpoints), default=0),
            "status_classes": status_class_totals,
            "endpoints": endpoints,
        },
        "users": {
            "active_last_24h": active_users_last_24h,
            "active_since": active_since.isoformat(),
            "error": active_users_error,
        },
    }


# ── Feedback ──────────────────────────────────────────────────────────────────

class _FeedbackBody(BaseModel):
    message: str
    user_email: str = ""
    user_uid: str = ""


@app.post("/feedback")
def submit_feedback(body: _FeedbackBody):
    if not body.message.strip():
        raise HTTPException(400, "message is required")
    try:
        supabase.table("feedback").insert({
            "message": body.message.strip(),
            "user_email": body.user_email or None,
            "user_uid": body.user_uid or None,
        }).execute()
    except Exception as e:
        # Table may not exist yet — log and return ok so the UI doesn't break
        print(f"[FEEDBACK] insert failed (table missing?): {e}")
    return {"status": "ok"}


# ── Role-based route filtering ────────────────────────────────────────────────
# When APP_ROLE=public  → strips all /admin/* routes (safe for public-facing server)
# When APP_ROLE=admin   → keeps all routes (your private ingestion tool)
# When APP_ROLE=both    → keeps all routes (default, local development)
_APP_ROLE = os.getenv("APP_ROLE", "public").strip().lower()

if _APP_ROLE == "public":
    # Remove every /admin/* route so they are completely inaccessible.
    # All helper functions and data remain; only the HTTP endpoints are filtered.
    app.router.routes[:] = [
        r for r in app.router.routes
        if not getattr(r, "path", "").startswith("/admin")
    ]
    app.openapi_schema = None  # Reset cached OpenAPI schema so docs are correct

@app.get("/admin/answer-coverage", dependencies=[Depends(verify_admin)])
def admin_answer_coverage():
    """
    Returns every distinct exam_name + exam_year with:
      - total active questions
      - questions with a valid answer (A/B/C/D, not needs_review)
      - questions missing a valid answer
      - explanation coverage for verified questions
    Sorted: no-answer papers first, then by exam_name + year.
    """
    try:
        sb = supabase
        rows = sb.table("questions").select(
            "exam_name, exam_year, correct_answer, needs_review"
        ).eq("is_active", True).execute().data or []

        # Group by exam
        from collections import defaultdict
        exam_map: dict = defaultdict(lambda: {"total": 0, "verified": 0, "missing": 0})
        for r in rows:
            key = (r["exam_name"], int(r.get("exam_year") or 0))
            exam_map[key]["total"] += 1
            ans = str(r.get("correct_answer") or "").strip().upper()
            if ans in {"A", "B", "C", "D"} and not bool(r.get("needs_review")):
                exam_map[key]["verified"] += 1
            else:
                exam_map[key]["missing"] += 1

        # Explanation counts per exam
        expl_rows = sb.table("explanations").select("question_id").execute().data or []
        expl_qids = {e["question_id"] for e in expl_rows}
        q_id_rows = sb.table("questions").select(
            "id, exam_name, exam_year, correct_answer, needs_review"
        ).eq("is_active", True).execute().data or []
        expl_per_exam: dict = defaultdict(int)
        for r in q_id_rows:
            key = (r["exam_name"], int(r.get("exam_year") or 0))
            ans = str(r.get("correct_answer") or "").strip().upper()
            if ans in {"A", "B", "C", "D"} and not bool(r.get("needs_review")):
                if r["id"] in expl_qids:
                    expl_per_exam[key] += 1

        papers = []
        for (exam_name, exam_year), counts in exam_map.items():
            verified = counts["verified"]
            missing = counts["missing"]
            total = counts["total"]
            expl_count = expl_per_exam.get((exam_name, exam_year), 0)
            papers.append({
                "exam_name": exam_name,
                "exam_year": exam_year,
                "total_questions": total,
                "verified_answers": verified,
                "missing_answers": missing,
                "answer_coverage_pct": round(verified / max(total, 1) * 100, 1),
                "explanations_generated": expl_count,
                "explanation_coverage_pct": round(expl_count / max(verified, 1) * 100, 1) if verified else 0,
                "has_answer_key": missing == 0 or verified > 0,
                "needs_answer_key": verified == 0,
            })

        papers.sort(key=lambda p: (
            not p["needs_answer_key"],   # no-answer papers first
            p["missing_answers"] == 0,   # partial-answer before fully covered
            p["exam_name"],
            p["exam_year"],
        ))
        return {"papers": papers, "total": len(papers)}
    except Exception as e:
        print(f"[ERROR] answer-coverage: {e}")
        raise HTTPException(500, "Could not compute answer coverage")


# ══════════════════════════════════════════════════════════
# EXAM SESSIONS (attempt saving / history)
# ══════════════════════════════════════════════════════════

class ExamSessionCreate(BaseModel):
    examName: str = Field(..., min_length=1, max_length=160)
    year: int = Field(..., ge=1900, le=2100)
    paperId: Optional[str] = None
    shiftLabel: Optional[str] = Field(None, max_length=80)
    duration: int = Field(..., ge=0, le=86400)
    startTime: int = Field(..., ge=0)
    answers: dict
    questions: list = Field(..., min_length=1, max_length=300)
    score: int = Field(..., ge=0)
    totalCount: int = Field(..., ge=1, le=300)


_EXAM_SESSION_SUMMARY_FIELDS = (
    "id,exam_name,exam_year,paper_id,shift_label,submitted_at,"
    "score,total_count,duration_seconds,started_at"
)


def _exam_session_user_ref(uid: str) -> str:
    """Return a non-reversible user reference suitable for operational logs."""
    return hashlib.sha256(uid.encode("utf-8")).hexdigest()[:10]


def _exam_session_key(uid: str, session: ExamSessionCreate) -> str:
    """Stable key: later submissions replace the current session for this paper."""
    identity = json.dumps(
        [
            uid,
            session.examName.strip(),
            session.year,
            session.paperId or "",
            session.shiftLabel or "",
        ],
        ensure_ascii=False,
        separators=(",", ":"),
    )
    return f"current:{hashlib.sha256(identity.encode('utf-8')).hexdigest()}"


def _exam_session_summary(row: dict) -> dict:
    started_at = row.get("started_at")
    start_time = None
    if started_at:
        try:
            start_time = int(
                datetime.fromisoformat(str(started_at).replace("Z", "+00:00")).timestamp()
                * 1000
            )
        except (TypeError, ValueError):
            start_time = None
    return {
        "id": row.get("id"),
        "examName": row.get("exam_name"),
        "year": row.get("exam_year"),
        "paperId": row.get("paper_id"),
        "shiftLabel": row.get("shift_label"),
        "submittedAt": row.get("submitted_at"),
        "score": row.get("score"),
        "totalCount": row.get("total_count"),
        "duration": row.get("duration_seconds"),
        "startTime": start_time,
    }


def _exam_session_detail(row: dict) -> dict:
    result = _exam_session_summary(row)
    result["answers"] = row.get("answers") or {}
    result["questions"] = row.get("questions") or []
    return result


@app.post("/exam-sessions")
def save_exam_session(
    session: ExamSessionCreate,
    response: Response,
    user: dict = Depends(get_current_user),
):
    uid = user.get("uid")
    if not uid:
        raise HTTPException(status_code=401, detail="Unauthorized")
    if session.score > session.totalCount:
        raise HTTPException(status_code=422, detail="Score cannot exceed totalCount")

    user_ref = _exam_session_user_ref(uid)
    session_key = _exam_session_key(uid, session)
    submitted_at = datetime.now(timezone.utc)
    started_at = datetime.fromtimestamp(session.startTime / 1000, tz=timezone.utc)
    session_data = {
        "firebase_uid": uid,
        "session_key": session_key,
        "exam_name": session.examName.strip(),
        "paper_id": session.paperId or None,
        "exam_year": session.year,
        "shift_label": session.shiftLabel or None,
        "duration_seconds": session.duration,
        "score": session.score,
        "total_count": session.totalCount,
        "started_at": started_at.isoformat(),
        "submitted_at": submitted_at.isoformat(),
        "answers": session.answers,
        "questions": session.questions,
        "source": "supabase_api",
        "updated_at": submitted_at.isoformat(),
    }
    try:
        result = (
            supabase.table("exam_sessions")
            .upsert(session_data, on_conflict="session_key")
            .execute()
        )
        rows = result.data or []
        if not rows:
            lookup = (
                supabase.table("exam_sessions")
                .select("id")
                .eq("session_key", session_key)
                .limit(1)
                .execute()
            )
            rows = lookup.data or []
        if not rows or not rows[0].get("id"):
            raise RuntimeError("Supabase did not return the stored session ID")
        session_id = str(rows[0]["id"])
        response.headers["X-Data-Source"] = "supabase"
        print(
            f"[exam_sessions][supabase] write success user={user_ref} "
            f"session={session_id} questions={session.totalCount}"
        )
        return {"id": session_id, "status": "success", "source": "supabase"}
    except Exception as e:
        print(
            f"[exam_sessions][supabase] write failed user={user_ref} "
            f"error={type(e).__name__}: {e}"
        )
        raise HTTPException(status_code=503, detail="Exam session storage is unavailable")


@app.get("/exam-sessions")
def list_exam_sessions(
    response: Response,
    exam_name: Optional[str] = None,
    year: Optional[int] = None,
    paperId: Optional[str] = None,
    shiftLabel: Optional[str] = None,
    user: dict = Depends(get_current_user)
):
    uid = user.get("uid")
    if not uid:
        raise HTTPException(status_code=401, detail="Unauthorized")

    is_supabase = user.get("auth_provider") == "supabase"
    _, firebase_uid = _resolve_uid_pair(user)

    user_ref = _exam_session_user_ref(uid)
    try:
        base = supabase.table("exam_sessions").select(_EXAM_SESSION_SUMMARY_FIELDS)
        if is_supabase and firebase_uid:
            query = base.or_(f"firebase_uid.eq.{firebase_uid},user_id.eq.{uid}")
        elif is_supabase:
            query = base.eq("user_id", uid)
        else:
            query = base.eq("firebase_uid", uid)
        if exam_name:
            query = query.eq("exam_name", exam_name)
        if year is not None:
            query = query.eq("exam_year", year)
        if paperId is not None:
            query = query.eq("paper_id", paperId)
        if shiftLabel is not None:
            query = query.eq("shift_label", shiftLabel)
        # Product rule: retain and display only the latest Exam Mode result for
        # a user/paper identity.
        result = query.order("submitted_at", desc=True).limit(1).execute()
        rows = result.data or []
        response.headers["X-Data-Source"] = "supabase"
        print(
            f"[exam_sessions][supabase] list success user={user_ref} rows={len(rows)}"
        )
        return [_exam_session_summary(row) for row in rows]
    except Exception as e:
        print(
            f"[exam_sessions][supabase] list failed user={user_ref} "
            f"error={type(e).__name__}: {e}"
        )
        raise HTTPException(status_code=503, detail="Exam session history is unavailable")


@app.get("/exam-sessions/{session_id}")
def get_exam_session(
    session_id: str,
    response: Response,
    user: dict = Depends(get_current_user),
):
    uid = user.get("uid")
    if not uid:
        raise HTTPException(status_code=401, detail="Unauthorized")

    user_ref = _exam_session_user_ref(uid)
    try:
        result = (
            supabase.table("exam_sessions")
            .select(
                f"{_EXAM_SESSION_SUMMARY_FIELDS},firebase_uid,answers,questions"
            )
            .eq("id", session_id)
            .limit(1)
            .execute()
        )
        rows = result.data or []
        if not rows:
            raise HTTPException(status_code=404, detail="Exam session not found")
        row = rows[0]
        row_firebase_uid = row.get("firebase_uid")
        row_user_id = row.get("user_id")
        _, firebase_uid_resolved = _resolve_uid_pair(user)
        owns = (
            row_firebase_uid == uid
            or row_user_id == uid
            or (firebase_uid_resolved and row_firebase_uid == firebase_uid_resolved)
        )
        if not owns:
            raise HTTPException(status_code=403, detail="Forbidden")
        response.headers["X-Data-Source"] = "supabase"
        print(
            f"[exam_sessions][supabase] detail success user={user_ref} session={session_id}"
        )
        return _exam_session_detail(row)
    except HTTPException:
        raise
    except Exception as e:
        print(
            f"[exam_sessions][supabase] detail failed user={user_ref} session={session_id} "
            f"error={type(e).__name__}: {e}"
        )
        raise HTTPException(status_code=503, detail="Failed to retrieve exam session")


# ── Run (modified to trigger reload) ──
if __name__ == "__main__":
    import uvicorn
    port = int(os.getenv("PORT", "8000"))
    reload_enabled = os.getenv("UVICORN_RELOAD", "").lower() in {"1", "true", "yes"}
    uvicorn.run("main:app", host="0.0.0.0", port=port, reload=reload_enabled)
