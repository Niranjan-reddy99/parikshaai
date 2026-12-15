"""
Public question/catalog/feed routes — extracted from main.py.

No admin auth required (except where noted). Reads from the caches and
helpers in meta_cache.py; write-side admin logic lives elsewhere.
"""
import asyncio
import collections
import os
import threading
import time
from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import APIRouter, HTTPException, Query, Depends, Request, Response
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

from config import supabase, _GENAI_EXECUTOR
import owner_alerts
from fastapi.concurrency import run_in_threadpool
from auth import get_current_user, verify_admin
from subscriptions import (
    _require_exam_access,
    _get_subscription_cached,
    _infer_commission_from_exam_name,
    _get_free_papers_set,
)
from papers import normalize_exam_name, refresh_paper_publish_state, latest_live_paper_ids
from routers.daily import question_in_recent_daily_set
from free_topic_sample import (
    FREE_PER_TOPIC,
    free_counts_by_topic,
    free_question_ids,
    free_question_ids_for_topic,
    is_free_topic_question,
)
from public_metadata_helpers import build_exam_outline, safe_cursor_to_index
from meta_cache import (
    _apply_public_question_filter,
    _build_exam_paper_manifest,
    _collect_public_exam_rows,
    _explanation_contradicts_answer,
    _explanation_text_cache,
    _EXPLANATION_CACHE_TTL,
    _get_free_paper_ids,
    _get_public_catalog_summary,
    _get_public_commission_catalog,
    _get_public_feed_summary,
    _get_public_meta_snapshot,
    _meta_cache_control_header,
    _practice_ready_mode,
    _public_include_all_questions,
    _question_has_explanation_contradiction,
    _question_select_clause,
    _question_supported_columns,
    _row_is_public,
    _row_matches_selected_papers,
    _sanitize_public_question_row,
    _stream_public_exam_page,
    _STATS_CACHE_TTL,
    _topic_bucket_questions,
    _topic_first_page_questions,
    get_stats_cache,
    set_stats_cache,
    update_catalog_summary_in_db,
)

router = APIRouter()


class _FeedbackBody(BaseModel):
    message: str
    user_email: str = ""
    user_uid: str = ""


@router.post("/feedback")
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
    owner_alerts.flush()  # email the owner now; never raises
    return {"status": "ok"}


def _allow_lazy_explanation_generation() -> bool:
    """Whether student requests may create a new paid AI explanation.

    Disabled by default so normal browsing can only read explanations already
    persisted in Supabase. Admin-controlled generation remains available.
    """
    return (os.getenv("ALLOW_LAZY_EXPLANATION_GENERATION") or "false").strip().lower() in {
        "1", "true", "yes", "on",
    }


_LLM_GEN_WINDOW_SECONDS = int(os.getenv("LLM_GENERATION_WINDOW_SECONDS", "3600"))
_LLM_GEN_MAX_PER_WINDOW = int(os.getenv("LLM_GENERATION_MAX_PER_WINDOW", "40"))
_llm_generation_store: dict[str, collections.deque] = {}
_llm_generation_lock = threading.Lock()


def _check_llm_generation_rate_limit(uid: str) -> None:
    if not uid:
        raise HTTPException(401, "Authentication required")
    now = time.time()
    with _llm_generation_lock:
        window = _llm_generation_store.setdefault(uid, collections.deque())
        while window and window[0] < now - _LLM_GEN_WINDOW_SECONDS:
            window.popleft()
        if len(window) >= _LLM_GEN_MAX_PER_WINDOW:
            raise HTTPException(
                429,
                "AI explanation generation limit reached. Try again later.",
            )
        window.append(now)

# PUBLIC ENDPOINTS (No auth — questions are shared data)
# ══════════════════════════════════════════════════════════

@router.api_route("/livez", methods=["GET", "HEAD"])
def livez(response: Response):
    # no-store ensures Cloudflare never caches this — keep-alive pings always reach Render
    response.headers["Cache-Control"] = "no-store"
    return {"status": "ok", "time": datetime.now(timezone.utc).isoformat()}


@router.get("/readyz")
def readyz():
    try:
        r = supabase.table("questions").select("id", count="exact").limit(1).execute()
        return {"status": "ok", "questions_count": r.count, "time": datetime.now(timezone.utc).isoformat()}
    except Exception:
        raise HTTPException(503, "database unreachable")


@router.api_route("/health", methods=["GET", "HEAD"])
def health(response: Response):
    return livez(response)


@router.get("/meta/warm")
def warm_public_meta(response: Response):
    """Warm the public catalog/feed/question metadata snapshot for cron jobs."""
    try:
        snapshot = _get_public_meta_snapshot()
        update_catalog_summary_in_db()
        response.headers["Cache-Control"] = "no-store"
        questions = snapshot.get("questions_meta", {}).get("questions", [])
        catalog = snapshot.get("catalog", {})
        feed = snapshot.get("feed", {})
        return {
            "status": "warm",
            "questions": len(questions),
            "catalog_exams": len(catalog.get("commission_map", {}) or {}),
            "feed_subjects": len(feed.get("subjects", []) or []),
            "snapshot_ts": snapshot.get("ts"),
            "time": datetime.now(timezone.utc).isoformat(),
        }
    except Exception as exc:
        print(f"[ERROR] Public metadata warm failed: {exc}")
        raise HTTPException(503, "metadata warm failed")


# ══════════════════════════════════════════════════════════════════════ #
# PATTERN PRACTICE — SSC/CGL Pattern Book APIs
# ══════════════════════════════════════════════════════════════════════ #

@router.get("/pattern-books")
def list_pattern_books():
    """List all ingested pattern books (SSC CGL chapters etc.)."""
    try:
        res = supabase.table("pattern_books").select("*").order("created_at").execute()
        return res.data or []
    except Exception as e:
        print(f"[ERROR] Pattern books unavailable: {e}")
        raise HTTPException(503, "Pattern books unavailable")


@router.get("/pattern-books/{book_id}/questions")
async def get_pattern_questions(book_id: str):
    """All questions for a given pattern book, ordered in book flow."""
    try:
        res = (
            supabase.table("pattern_questions")
            .select("*")
            .eq("book_id", book_id)
            .order("source_page")
            .order("question_number")
            .execute()
        )
        return res.data or []
    except Exception as e:
        print(f"[ERROR] Pattern questions unavailable: {e}")
        raise HTTPException(503, "Pattern questions unavailable")


@router.post("/admin/pattern-books/ingest", dependencies=[Depends(verify_admin)])
async def ingest_pattern_book_from_cache(
    title:       str = Query(...),
    chapter:     str = Query(default="Chapter 1: Percentage"),
    exam_target: str = Query(default="SSC CGL"),
    source_file: str = Query(default="SSC_CGL PERCENTAGES.pdf"),
):
    """One-shot: ingest stage12 cache → pattern_books + pattern_questions tables."""
    from pathlib import Path as Pth
    import json as _json
    stage12_dir = Pth(__file__).parent / "cache" / "pattern_book_gemini_stage12"
    files = list(stage12_dir.glob("*.json"))
    if not files:
        raise HTTPException(404, "No stage12 cache found. Run extraction first.")
    data = _json.loads(files[0].read_text())
    qs   = data.get("valid_questions", [])
    if not qs:
        raise HTTPException(400, "No valid questions in cache.")
    book_res = supabase.table("pattern_books").upsert(
        {"title": title, "chapter": chapter, "exam_target": exam_target,
         "source_file": source_file, "question_count": len(qs)},
        on_conflict="title").execute()
    book_id = book_res.data[0]["id"]
    supabase.table("pattern_questions").delete().eq("book_id", book_id).execute()
    rows = [{
        "book_id": book_id,
        "question_number": q.get("question_number"),
        "question_text": (q.get("question_text") or "").strip(),
        "option_a": (q.get("option_a") or "").strip(),
        "option_b": (q.get("option_b") or "").strip(),
        "option_c": (q.get("option_c") or "").strip(),
        "option_d": (q.get("option_d") or "").strip(),
        "correct_answer": q.get("correct_answer"),
        "difficulty": "Medium",
        "pattern_tag": chapter,
        "source_page": q.get("source_page_number"),
    } for q in qs]
    for i in range(0, len(rows), 50):
        supabase.table("pattern_questions").insert(rows[i:i+50]).execute()
    supabase.table("pattern_books").update({"question_count": len(rows)}).eq("id", book_id).execute()
    return {"status": "ingested", "book_id": book_id, "question_count": len(rows)}


_ANSWER_FIELDS = ("correct_answer", "correct_answers")


def _require_exam_access_or_daily(user: dict, exam_name, exam_year, question_id: str) -> None:
    """Premium gating, except for questions in the student's own Daily 10 and the
    free questions of each topic.

    Daily 10 draws from every paper of an exam board, so a free student can get a
    question from a premium paper; they may see that one question's answer and
    explanation, nothing else from the paper. The same holds for the few clean
    questions per topic in ``free_topic_questions`` (free topic practice).
    """
    try:
        _require_exam_access(user, exam_name, exam_year)
    except HTTPException as exc:
        if exc.status_code != 403:
            raise
        if is_free_topic_question(question_id):
            return
        if not question_in_recent_daily_set(user, question_id):
            raise


def _is_premium_user(user: dict) -> bool:
    uid = user.get("uid") if isinstance(user, dict) else None
    return bool(uid and _get_subscription_cached(uid).get("is_premium"))


def _strip_answer_fields(questions: list[dict]) -> list[dict]:
    """Remove correct_answer / correct_answers from public bulk responses."""
    if not questions:
        return questions
    return [{k: v for k, v in q.items() if k not in _ANSWER_FIELDS} for q in questions]


@router.get("/questions")
async def get_questions(
    subject: Optional[str] = Query(None),
    topic: Optional[str] = Query(None),
    subtopic: Optional[str] = Query(None),
    exam_name: Optional[str] = Query(None),
    exam_year: Optional[int] = Query(None),
    paper_id: Optional[str] = Query(None),
    shift_label: Optional[str] = Query(None),
    difficulty: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    limit: int = Query(20, ge=1, le=50),
    offset: int = Query(0, ge=0),
    cursor: Optional[str] = Query(None),
    response: Response = None,
    _current_user: dict = Depends(get_current_user),
):
    """Fetch filtered + paginated questions. Answers are NOT included here —
    use GET /questions/{id} after the user selects, or POST /reveal-answers after exam submission."""
    _require_exam_access(_current_user, exam_name, exam_year)

    # Check subscription for topic practice/search gating
    allowed_paper_ids = None
    is_premium = False
    if isinstance(_current_user, dict):
        uid = _current_user.get("uid")
        if uid:
            sub = _get_subscription_cached(uid)
            is_premium = sub.get("is_premium", False)
    if not is_premium:
        allowed_paper_ids = _get_free_paper_ids()

    try:
        start = safe_cursor_to_index(cursor) if cursor else offset
        page_data = _stream_public_exam_page(
            exam_name=exam_name,
            exam_year=exam_year,
            paper_id=paper_id,
            shift_label=shift_label,
            subject=subject,
            topic=topic,
            subtopic=subtopic,
            difficulty=difficulty,
            search=search,
            limit=limit,
            offset=start,
            allowed_paper_ids_override=allowed_paper_ids,
        )
        # Strip correct answers from bulk response — revealed lazily per question
        if isinstance(page_data, dict) and "questions" in page_data:
            page_data = dict(page_data)
            page_data["questions"] = _strip_answer_fields(page_data["questions"])
        if response is not None and not search:
            # private: the list depends on who asks (sign-in and plan), so only the
            # student's own browser may keep it, never a shared cache.
            response.headers["Cache-Control"] = "private, max-age=300, stale-while-revalidate=600"
        return page_data
    except Exception as e:
        print(f"[ERROR] Database error: {e}")
        raise HTTPException(500, "Database error")


@router.get("/questions/meta")
async def get_questions_meta(response: Response):
    """Lightweight question metadata for navigation, feed, and dashboard.
    Returns only id, exam_name, exam_year, subject, topic, subtopic, difficulty.
    Cached in-process for 2 minutes — 100 concurrent logins = 1 Supabase query."""
    try:
        snapshot = _get_public_meta_snapshot()
        response.headers["Cache-Control"] = _meta_cache_control_header()
        return snapshot["questions_meta"]
    except Exception as e:
        print(f"[ERROR] Database error: {e}")
        raise HTTPException(500, "Database error")


@router.get("/meta/catalog")
async def get_catalog_summary(response: Response):
    try:
        response.headers["Cache-Control"] = _meta_cache_control_header()
        return _get_public_catalog_summary()
    except Exception as e:
        print(f"[ERROR] Catalog summary error: {e}")
        raise HTTPException(500, "Catalog summary error")


@router.get("/meta/catalog/commission/{commission}")
async def get_commission_catalog(commission: str, response: Response):
    try:
        response.headers["Cache-Control"] = _meta_cache_control_header()
        return _get_public_commission_catalog(commission)
    except HTTPException:
        raise
    except Exception as e:
        print(f"[ERROR] Commission catalog error: {e}")
        raise HTTPException(500, "Commission catalog error")


@router.get("/meta/feed")
async def get_feed_summary(
    response: Response,
    current_user: dict = Depends(get_current_user),
):
    try:
        uid = current_user.get("uid") if isinstance(current_user, dict) else None
        if not uid:
            raise HTTPException(403, "Sign in to see topics.")
        # Every signed-in student may see the topic list. Free students practise the
        # free questions of each topic (``free_counts``); the rest stays Premium.
        feed = dict(_get_public_feed_summary())
        feed["free_counts"] = free_counts_by_topic()
        feed["free_per_topic"] = FREE_PER_TOPIC
        # Never "public": the app keeps its own copy and refreshes it.
        response.headers["Cache-Control"] = "private, no-cache"
        return feed
    except HTTPException:
        raise
    except Exception as e:
        print(f"[ERROR] Feed summary error: {e}")
        raise HTTPException(500, "Feed summary error")


@router.get("/meta/exam-outline")
async def get_exam_outline(
    response: Response,
    exam_name: str = Query(...),
    exam_year: int = Query(...),
    paper_id: Optional[str] = Query(None),
    shift_label: Optional[str] = Query(None),
):
    try:
        normalized_exam_name = normalize_exam_name(exam_name)
        try:
            snapshot = _get_public_meta_snapshot()
            meta_rows = snapshot.get("questions_meta", {}).get("questions", [])
            rows = [
                row for row in meta_rows
                if normalize_exam_name(str(row.get("exam_name") or "")) == normalized_exam_name
                and int(row.get("exam_year") or 0) == int(exam_year)
                and (not paper_id or str(row.get("paper_id") or "") == str(paper_id))
                and (not shift_label or str(row.get("shift_label") or "").strip().lower() == str(shift_label).strip().lower())
            ]
            if rows:
                response.headers["Cache-Control"] = _meta_cache_control_header()
                return build_exam_outline(rows, normalized_exam_name, exam_year)
        except Exception as cache_error:
            print(f"[outline] metadata cache fallback failed: {cache_error}")

        rows = _collect_public_exam_rows(
            exam_name=normalized_exam_name,
            exam_year=exam_year,
            paper_id=paper_id,
            shift_label=shift_label,
        )
        response.headers["Cache-Control"] = "public, max-age=300, stale-while-revalidate=600"
        return build_exam_outline(rows, normalized_exam_name, exam_year)
    except Exception as e:
        print(f"[ERROR] Exam outline error: {e}")
        raise HTTPException(500, "Exam outline error")


@router.get("/meta/exam-papers")
async def get_exam_papers(
    response: Response,
    exam_name: str = Query(...),
    exam_year: int = Query(...),
):
    try:
        manifest = _build_exam_paper_manifest(normalize_exam_name(exam_name), exam_year)
        response.headers["Cache-Control"] = "public, max-age=300, stale-while-revalidate=600"
        return manifest
    except Exception as e:
        print(f"[ERROR] Exam papers error: {e}")
        raise HTTPException(500, "Exam papers error")


@router.get("/questions/{question_id}")
async def get_question_with_answer(question_id: str, _current_user: dict = Depends(get_current_user)):
    """Single question WITH correct answer (after user submits)."""
    try:
        supported_cols = _question_supported_columns()
        select_clause = _question_select_clause([
            "id", "question_text", "option_a", "option_b", "option_c", "option_d",
            "correct_answer", "correct_answers", "answer_status", "subject", "topic", "subtopic", "difficulty",
            "exam_name", "exam_year", "question_type", "concept", "question_number", "needs_review", "has_image", "image_url", "paper_id", "public_visibility", "practice_ready",
            "pattern_tag", "trap_tag", "skill_tag", "question_style", "pattern_confidence", "pattern_reason", "solve_hint",
        ], supported_cols)
        r = supabase.table("questions").select(
            select_clause
        ).eq("id", question_id).single().execute()

        if not r.data:
            raise HTTPException(404, "Question not found")

        # Enforce premium access gating (a question in the student's own Daily 10 is allowed)
        _require_exam_access_or_daily(_current_user, r.data.get("exam_name"), r.data.get("exam_year"), question_id)

        if not _row_is_public(r.data, supported_cols):
            raise HTTPException(404, "Question not found")
        if (not _public_include_all_questions()) and (not _practice_ready_mode(supported_cols)) and not _row_matches_selected_papers(
            r.data,
            latest_live_paper_ids(
                exam_name=r.data.get("exam_name"),
                exam_year=r.data.get("exam_year"),
                sb=supabase,
            ),
        ):
            raise HTTPException(404, "Question not found")
        sanitized = _sanitize_public_question_row(r.data)
        if sanitized is None:
            raise HTTPException(404, "Question not found")
        return sanitized
    except HTTPException:
        raise
    except Exception as e:
        print(f"[ERROR] Database error: {e}")
        raise HTTPException(500, "Database error")


@router.post("/reveal-answers")
async def reveal_answers(body: dict, _current_user: dict = Depends(get_current_user)):
    """Batch reveal correct answers after exam submission.
    Accepts {question_ids: [str, ...]} (max 300).
    Returns {answers: {id: {correct_answer, correct_answers, answer_status, needs_review}}}.
    Only returns rows that pass the public visibility check."""
    try:
        question_ids = body.get("question_ids") or []
        if not isinstance(question_ids, list) or len(question_ids) == 0:
            raise HTTPException(400, "question_ids must be a non-empty list")
        if len(question_ids) > 300:
            raise HTTPException(400, "Maximum 300 question_ids per request")

        # Fetch only answer fields
        r = supabase.table("questions").select(
            "id, correct_answer, correct_answers, answer_status, needs_review, "
            "is_active, public_visibility, practice_ready, paper_id, exam_name, exam_year"
        ).in_("id", question_ids).execute()

        # Re-check premium access at reveal time — the same allowed_paper_ids
        # gate GET /questions applies, so a lapsed/free user can't reveal
        # answers for premium papers just by holding onto question IDs from
        # when they (or someone else) had access.
        uid = _current_user.get("uid") if isinstance(_current_user, dict) else None
        is_premium_user = bool(uid and _get_subscription_cached(uid).get("is_premium"))
        allowed_paper_ids = None if is_premium_user else _get_free_paper_ids()

        supported_cols = _question_supported_columns()
        answers: dict = {}
        for row in (r.data or []):
            if not _row_is_public(row, supported_cols):
                continue
            if (
                allowed_paper_ids is not None
                and str(row.get("paper_id") or "") not in allowed_paper_ids
                and not is_free_topic_question(str(row.get("id") or ""))
            ):
                continue
            qid = row.get("id")
            if not qid:
                continue
            answers[qid] = {
                "correct_answer": str(row.get("correct_answer") or "").strip().upper() or None,
                "correct_answers": row.get("correct_answers") or [],
                "answer_status": row.get("answer_status") or "",
                "needs_review": bool(row.get("needs_review")),
            }
        return {"answers": answers}
    except HTTPException:
        raise
    except Exception as e:
        print(f"[ERROR] Database error: {e}")
        raise HTTPException(500, "Database error")


@router.get("/explanation/{question_id}")
async def get_explanation(question_id: str, _current_user: dict = Depends(get_current_user)):
    """
    Lazy-loaded explanation + Real-time Answer Consistency.
    If the Reasoning Engine finds a corrected answer, it is returned here
    to sync the frontend UI state.
    """
    try:
        supported_cols = _question_supported_columns()
        # Single query — fetch all needed columns at once instead of two separate queries
        qr_select = [
            "exam_name", "exam_year", "paper_id", "practice_ready",
            "id", "question_text", "option_a", "option_b", "option_c", "option_d",
            "correct_answer", "correct_answers", "answer_status", "needs_review", "question_number",
        ]
        if "public_visibility" in supported_cols:
            qr_select.append("public_visibility")
        if "is_active" in supported_cols:
            qr_select.append("is_active")
        qr = supabase.table("questions").select(", ".join(qr_select)).eq("id", question_id).single().execute()
        if not qr.data:
            raise HTTPException(404, "Question not found")

        # Enforce premium access gating (a question in the student's own Daily 10 is allowed)
        _require_exam_access_or_daily(_current_user, qr.data.get("exam_name"), qr.data.get("exam_year"), question_id)

        if not _row_is_public(qr.data, supported_cols):
            raise HTTPException(404, "Question not found")
        if (not _public_include_all_questions()) and (not _practice_ready_mode(supported_cols)) and not _row_matches_selected_papers(
            qr.data,
            latest_live_paper_ids(
                exam_name=qr.data.get("exam_name"),
                exam_year=qr.data.get("exam_year"),
                sb=supabase,
            ),
        ):
            raise HTTPException(404, "Question not found")
        question_row = qr  # reuse the same query result — no second DB call needed
        if not question_row.data or _sanitize_public_question_row(question_row.data) is None:
            raise HTTPException(404, "Question not found")
        answer_status = str(question_row.data.get("answer_status") or "").strip().lower()
        correct_answers = question_row.data.get("correct_answers") or []
        if answer_status == "deleted":
            return _explanation_unavailable_payload(
                question_id,
                source="deleted-question",
                verified_answer=question_row.data.get("correct_answer"),
                verified_answers=correct_answers,
                answer_status=answer_status,
                needs_review=False,
            )
        if isinstance(correct_answers, list) and len(correct_answers) > 1:
            return _explanation_unavailable_payload(
                question_id,
                source="multiple-correct-answers",
                verified_answer=question_row.data.get("correct_answer"),
                verified_answers=correct_answers,
                answer_status="multiple",
                needs_review=False,
            )

        # Serve cached explanations directly. This keeps normal review fast and
        # avoids entering the LLM thread pool unless generation is truly needed.
        _cached_expl = _explanation_text_cache.get(question_id)
        if _cached_expl and (time.time() - _cached_expl[0]) < _EXPLANATION_CACHE_TTL:
            expl_data = {"explanation": _cached_expl[1], "source": _cached_expl[2]}
        else:
            try:
                er = supabase.table("explanations").select("question_id, explanation, source").eq("question_id", question_id).limit(1).execute()
                expl_data = (er.data or [None])[0]
                if expl_data and expl_data.get("explanation"):
                    _explanation_text_cache[question_id] = (time.time(), expl_data["explanation"], expl_data.get("source", ""))
            except Exception:
                expl_data = None
        if expl_data:
            existing_text = str(expl_data.get("explanation") or "").strip()
            existing_source = str(expl_data.get("source") or "")
            answer_now_verified = not bool(question_row.data.get("needs_review"))
            stale_unverified = answer_now_verified and "unverified-answer" in existing_source
            stale_contradiction = bool(
                question_row.data.get("correct_answer")
                and _explanation_contradicts_answer(existing_text, str(question_row.data.get("correct_answer") or ""))
            )
            if existing_text and not stale_unverified and not stale_contradiction:
                source_value = existing_source
                if question_row.data.get("needs_review") and source_value and "unverified-answer" not in source_value:
                    source_value = f"{source_value}-unverified-answer"
                return {
                    "question_id": question_id,
                    "explanation": existing_text,
                    "source": source_value,
                    "verified_answer": question_row.data.get("correct_answer"),
                    "verified_answers": correct_answers,
                    "answer_status": answer_status or None,
                    "needs_review": bool(question_row.data.get("needs_review")),
                }
            if stale_unverified or stale_contradiction:
                try:
                    supabase.table("explanations").delete().eq("question_id", question_id).execute()
                    supabase.table("questions").update({"explanation_status": "missing"}).eq("id", question_id).execute()
                    _explanation_text_cache.pop(question_id, None)
                except Exception:
                    pass

        if not _allow_lazy_explanation_generation():
            return _explanation_unavailable_payload(
                question_id,
                source="not-generated",
                verified_answer=question_row.data.get("correct_answer"),
                verified_answers=correct_answers,
                answer_status=answer_status or None,
                needs_review=bool(question_row.data.get("needs_review")),
            )

        _check_llm_generation_rate_limit(str(_current_user.get("uid") or ""))
        result = None
        try:
            from pipeline import generate_single_explanation
            # Run the blocking LLM call in a thread pool so we don't stall the
            # asyncio event loop — other explanation requests remain unblocked.
            loop = asyncio.get_event_loop()
            result = await loop.run_in_executor(_GENAI_EXECUTOR, generate_single_explanation, question_id)
        except Exception as e:
            print(f"WARN get_explanation generation failed for {question_id}: {e}")
            return _explanation_unavailable_payload(
                question_id,
                source="unavailable-error",
                verified_answer=question_row.data.get("correct_answer"),
                verified_answers=correct_answers,
                answer_status=answer_status or None,
                needs_review=bool(question_row.data.get("needs_review")),
            )
        if not result:
            return _explanation_unavailable_payload(
                question_id,
                source="unavailable-error",
                verified_answer=question_row.data.get("correct_answer"),
                verified_answers=correct_answers,
                answer_status=answer_status or None,
                needs_review=bool(question_row.data.get("needs_review")),
            )
        if _question_has_explanation_contradiction(
            question_id,
            exam_name=qr.data.get("exam_name"),
            exam_year=qr.data.get("exam_year"),
        ):
            return _explanation_unavailable_payload(
                question_id,
                source="hidden-contradiction",
                verified_answer=result.get("verified_answer"),
                verified_answers=result.get("verified_answers"),
                answer_status=result.get("answer_status"),
                needs_review=result.get("needs_review"),
            )
        
        # Returns: {question_id, explanation, source, verified_answer, needs_review}
        return result
    except HTTPException:
        raise
    except Exception as e:
        print(f"ERROR in get_explanation({question_id}): {e}")
        return _explanation_unavailable_payload(question_id, source="unavailable-error")


class _BatchExplRequest(BaseModel):
    question_ids: list[str]


def _explanation_unavailable_payload(
    question_id: str,
    *,
    source: str = "unavailable-error",
    verified_answer: Optional[str] = None,
    verified_answers: Optional[list[str]] = None,
    answer_status: Optional[str] = None,
    needs_review: Optional[bool] = None,
) -> dict:
    return {
        "question_id": question_id,
        "explanation": "",
        "source": source,
        "verified_answer": verified_answer,
        "verified_answers": verified_answers,
        "answer_status": answer_status,
        "needs_review": needs_review,
    }


@router.post("/explanations/batch")
async def get_explanations_batch(body: _BatchExplRequest, _current_user: dict = Depends(get_current_user)):
    """Return already-generated explanations for up to 50 questions in one DB query.
    IDs with no explanation yet are omitted from the response — caller fetches those individually."""
    ids = list(dict.fromkeys(body.question_ids))[:50]  # dedup + cap
    if not ids:
        return {}
    try:
        # Run both Supabase queries concurrently — saves ~200ms per batch request.
        loop = asyncio.get_event_loop()
        rows_fut = loop.run_in_executor(
            None,
            lambda: supabase.table("explanations").select("question_id, explanation, source").in_("question_id", ids).execute(),
        )
        q_rows_fut = loop.run_in_executor(
            None,
            lambda: supabase.table("questions").select("id, correct_answer, needs_review, paper_id").in_("id", ids).execute(),
        )
        rows, q_rows = await asyncio.gather(rows_fut, q_rows_fut)
        q_map = {str(r["id"]): r for r in (q_rows.data or []) if r.get("id")}
        # An explanation gives the answer away, so free students only get them in
        # bulk for free papers and free topic questions. Anything else (e.g. a Daily
        # 10 question from a premium paper) is left out here; the app then asks
        # GET /explanation/{id}, which applies the full per-question check.
        premium = _is_premium_user(_current_user)
        free_paper_ids = set() if premium else _get_free_paper_ids()
        safe: dict[str, str] = {}
        for r in (rows.data or []):
            qid = str(r.get("question_id") or "")
            text = str(r.get("explanation") or "").strip()
            if not qid or not text:
                continue
            q = q_map.get(qid) or {}
            if not premium and str(q.get("paper_id") or "") not in free_paper_ids and not is_free_topic_question(qid):
                continue
            source = str(r.get("source") or "")
            answer_now_verified = not bool(q.get("needs_review", False))
            stale_unverified = answer_now_verified and "unverified-answer" in source
            contradictory = bool(
                q.get("correct_answer") and _explanation_contradicts_answer(text, str(q.get("correct_answer") or ""))
            )
            flagged = "[FLAG: verify answer]" in text
            if stale_unverified or contradictory or flagged:
                continue
            safe[qid] = text
        return safe
    except Exception as e:
        print(f"WARN get_explanations_batch failed: {e}")
        return {}


# ── Flag a question (public, rate-limited by unique user+question pair) ───────

class FlagRequest(BaseModel):
    flag_type: str = Field(..., pattern=r"^(wrong_answer|poor_quality|outdated|duplicate)$")
    note: Optional[str] = Field(None, max_length=500)
    # Old app versions send their uid here. It is ignored: the flagger always
    # comes from the sign-in token, or one account could flag as many people.
    user_id: Optional[str] = None


# A question is hidden for review once this many DIFFERENT students flag it.
_AUTO_HIDE_FLAG_THRESHOLD = 3
# Flags one student may send per day. Enough for any honest student; it stops one
# account from hiding a whole paper or flooding the owner's inbox.
_MAX_FLAGS_PER_USER_PER_DAY = 20


@router.post("/questions/{question_id}/flag")
async def flag_question(question_id: str, body: FlagRequest, _current_user: dict = Depends(get_current_user)):
    """
    Submit a quality flag for a question. One flag per student per question, at
    most _MAX_FLAGS_PER_USER_PER_DAY a day. When _AUTO_HIDE_FLAG_THRESHOLD
    different students have flagged it, the question is hidden pending review.
    """
    flagger = str(_current_user.get("uid") or "")
    if not flagger:
        raise HTTPException(401, "Sign in to report a question.")
    try:
        # Verify question exists and is accessible
        # Fetch all needed columns in one query — paper_id included to avoid a second query later
        qr = supabase.table("questions").select("id, flag_count, is_active, paper_id").eq("id", question_id).limit(1).execute()
        if not (qr.data or []):
            raise HTTPException(404, "Question not found")
        row = qr.data[0]

        dup = supabase.table("question_flags").select("id") \
            .eq("question_id", question_id).eq("user_id", flagger).limit(1).execute()
        if dup.data:
            return {"status": "already_flagged", "question_id": question_id}

        since = (datetime.now(timezone.utc) - timedelta(days=1)).isoformat()
        sent_today = supabase.table("question_flags").select("id", count="exact") \
            .eq("user_id", flagger).gte("created_at", since).execute().count or 0
        if sent_today >= _MAX_FLAGS_PER_USER_PER_DAY:
            raise HTTPException(429, "You have reported many questions today. Please try again tomorrow.")

        supabase.table("question_flags").insert({
            "question_id": question_id,
            "user_id": flagger,
            "flag_type": body.flag_type,
            "note": (body.note or "").strip()[:500] or None,
        }).execute()

        # Count different students, not flags: repeats from one account must not add up.
        try:
            flaggers = supabase.table("question_flags").select("user_id") \
                .eq("question_id", question_id).execute().data or []
            new_count = len({str(f.get("user_id")) for f in flaggers if f.get("user_id")})
            update_payload: dict = {"flag_count": new_count}
            if new_count >= _AUTO_HIDE_FLAG_THRESHOLD and row.get("is_active", True):
                update_payload["is_active"] = False
                update_payload["needs_review"] = True
            supabase.table("questions").update(update_payload).eq("id", question_id).execute()

            # Refresh paper publish state if hidden — reuse paper_id from first query
            if not update_payload.get("is_active", True) and row.get("paper_id"):
                try:
                    refresh_paper_publish_state(row["paper_id"], sb=supabase)
                except Exception:
                    pass
        except Exception:
            pass  # flag_count column might not exist yet

        await run_in_threadpool(owner_alerts.flush)  # email the owner now; never raises
        return {"status": "flagged", "question_id": question_id}
    except HTTPException:
        raise
    except Exception as e:
        print(f"[ERROR] Flag error: {e}")
        raise HTTPException(500, "Flag error")


@router.get("/practice")
async def get_practice_questions(
    subject: Optional[str] = Query(None),
    topic: Optional[str] = Query(None),
    difficulty: Optional[str] = Query(None),
    commission: Optional[str] = Query(None),
    count: int = Query(10, ge=1, le=50),
    _current_user: dict = Depends(get_current_user),
):
    """
    Random questions for practice mode.
    Returns WITHOUT correct_answer — user must submit to see answer.
    
    Flow: GET /practice → user answers → GET /questions/{id} → GET /explanation/{id} → POST /attempt
    """
    try:
        uid = _current_user.get("uid") if isinstance(_current_user, dict) else None
        is_premium_user = bool(uid and _get_subscription_cached(uid).get("is_premium"))
        # Applies regardless of whether `commission` was passed — the commission-name
        # matching below only narrows further when it IS passed. Without this, a
        # request with no `commission` (or one for a commission with no free paper
        # configured yet) previously skipped premium filtering entirely.
        allowed_paper_ids = None if is_premium_user else _get_free_paper_ids()
        free_practice_key: tuple[str, int] | None = None
        if commission and not is_premium_user:
            requested_commission = commission.strip().upper()
            for free_name, free_year in _get_free_papers_set():
                if _infer_commission_from_exam_name(free_name) == requested_commission:
                    free_practice_key = (free_name, free_year)
                    break
            # If the papers table has no publishable entry for this commission yet,
            # fall through with free_practice_key=None so the commission-prefix query
            # below still runs — the user should get some questions rather than none.

        supported_cols = _question_supported_columns()
        publishable_paper_ids = None if (_public_include_all_questions() or _practice_ready_mode(supported_cols)) else latest_live_paper_ids(sb=supabase)
        has_canonical_subject = "canonical_subject" in supported_cols
        has_canonical_topic = "canonical_topic_family" in supported_cols
        subject_col = "canonical_subject" if has_canonical_subject else "subject"
        topic_col = "canonical_topic_family" if has_canonical_topic else "topic"
        select_clause = _question_select_clause([
            "id", "question_text", "option_a", "option_b", "option_c", "option_d",
            "correct_answers", "answer_status", "subject", "topic", "subtopic", "difficulty", "exam_name", "exam_year", "has_image", "image_url", "paper_id", "practice_ready",
            "pattern_tag", "trap_tag", "skill_tag", "question_style", "pattern_confidence", "pattern_reason", "solve_hint",
        ], supported_cols)
        q = _apply_public_question_filter(supabase.table("questions").select(select_clause), supported_cols)

        if subject and has_canonical_subject:
            q = q.eq(subject_col, subject)
        if topic and has_canonical_topic:
            q = q.eq(topic_col, topic)
        if difficulty:
            q = q.eq("difficulty", difficulty)
        if commission:
            # Always filter by commission prefix. For non-premium users, free_practice_key
            # is set to further restrict to only the free paper in the Python loop below.
            q = q.ilike("exam_name", f"{commission}%")
            if free_practice_key:
                # Also restrict by year to reduce the result set when we know the free paper year.
                q = q.eq("exam_year", free_practice_key[1])

        q = q.limit(max(count * 10, 200))
        result = q.execute()
        questions = []
        for row in result.data or []:
            if not _row_matches_selected_papers(row, publishable_paper_ids):
                continue
            if allowed_paper_ids is not None and str(row.get("paper_id") or "") not in allowed_paper_ids:
                continue
            sanitized = _sanitize_public_question_row(row)
            if sanitized is not None:
                if free_practice_key:
                    # Only allow questions from the designated free paper.
                    row_key = (
                        normalize_exam_name(str(sanitized.get("exam_name") or "")).lower(),
                        int(sanitized.get("exam_year") or 0),
                    )
                    if row_key != free_practice_key:
                        continue
                if subject and sanitized.get("subject") != subject:
                    continue
                if topic and sanitized.get("topic") != topic:
                    continue
                questions.append(sanitized)

        import random
        random.shuffle(questions)
        limited = _strip_answer_fields(questions[:count])
        return {"questions": limited, "count": min(len(questions), count)}
    except Exception as e2:
        raise HTTPException(500, f"Database error: {e2}")


@router.get("/topic-questions")
async def get_questions_by_topic(
    subject: str = Query(...),
    topic: str = Query(...),
    limit: int = Query(20, ge=1, le=200),
    offset: int = Query(0, ge=0),
    response: Response = None,
    _current_user: dict = Depends(get_current_user),
):
    try:
        if not _is_premium_user(_current_user):
            result = _free_topic_sample(subject=subject, topic=topic, offset=offset)
        elif offset == 0 and limit <= 100:
            result = _topic_first_page_questions(
                subject=subject,
                topic=topic,
                limit=limit,
            )
        else:
            result = _topic_bucket_questions(
                subject=subject,
                topic=topic,
                admin_mode=False,
                limit=limit,
                offset=offset,
            )
        # Strip correct answers from bulk response
        if isinstance(result, dict) and "questions" in result:
            result = dict(result)
            result["questions"] = _strip_answer_fields(result["questions"])
        if response is not None:
            # The answer depends on who is asking (free sample vs full topic).
            response.headers["Cache-Control"] = "private, max-age=300, stale-while-revalidate=600"
        return result
    except Exception as e:
        print(f"[ERROR] Database error: {e}")
        raise HTTPException(500, "Database error")


_FREE_SAMPLE_COLUMNS = [
    "id", "question_text", "option_a", "option_b", "option_c", "option_d",
    "correct_answer", "correct_answers", "answer_status", "subject", "topic", "subtopic", "difficulty",
    "exam_name", "exam_year", "question_type", "concept", "question_number", "needs_review",
    "has_image", "image_url", "paper_id", "practice_ready", "is_active", "public_visibility",
    "pattern_tag", "trap_tag", "skill_tag", "question_style", "pattern_confidence", "pattern_reason", "solve_hint",
]


def _free_topic_sample(*, subject: str, topic: str, offset: int) -> dict:
    """The free questions of one topic for a free student, plus how many stay locked.

    Each question is re-checked here (still active, visible, complete), so one that
    was hidden since the list was last rebuilt is never shown.
    """
    ids = free_question_ids_for_topic(subject, topic)
    questions: list[dict] = []
    if ids and offset == 0:
        supported_cols = _question_supported_columns()
        select_clause = _question_select_clause(_FREE_SAMPLE_COLUMNS, supported_cols)
        rows = supabase.table("questions").select(select_clause).in_("id", ids).execute().data or []
        by_id: dict[str, dict] = {}
        for row in rows:
            if not _row_is_public(row, supported_cols):
                continue
            sanitized = _sanitize_public_question_row(row)
            if sanitized is None:
                continue
            by_id[str(row.get("id"))] = sanitized
        questions = [by_id[qid] for qid in ids if qid in by_id]

    topic_total = len(questions)
    try:
        full = _topic_first_page_questions(subject=subject, topic=topic, limit=20)
        topic_total = max(int(full.get("total") or 0), len(questions))
    except Exception as exc:  # the count is only for the "N more in Premium" line
        print(f"WARN free topic total failed for {subject} / {topic}: {exc}")

    return {
        "questions": questions,
        # "total" drives the session's progress ("2 of 5"); the topic's full size
        # is in "topic_total".
        "total": len(questions),
        "topic_total": topic_total,
        "total_is_exact": True,
        "limit": FREE_PER_TOPIC,
        "offset": offset,
        "has_more": False,
        "free_sample": True,
        "free_limit": FREE_PER_TOPIC,
        "locked_count": max(topic_total - len(questions), 0),
    }


@router.get("/stats")
def get_stats():
    """Dashboard statistics — cached in-process for 5 minutes."""
    now = time.time()
    cached_stats, cached_stats_ts = get_stats_cache()
    if cached_stats is not None and (now - cached_stats_ts) < _STATS_CACHE_TTL:
        return cached_stats
    try:
        supported_cols = _question_supported_columns()
        publishable_paper_ids = None if (_public_include_all_questions() or _practice_ready_mode(supported_cols)) else latest_live_paper_ids(sb=supabase)
        all_rows: list[dict] = []
        offset = 0
        while True:
            r = _apply_public_question_filter(supabase.table("questions").select(
                "id, subject, difficulty, exam_year, exam_name, paper_id, "
                "needs_review, question_number, practice_ready"
            ), supported_cols).range(offset, offset + 999).execute()
            batch = r.data or []
            for row in batch:
                if not _row_matches_selected_papers(row, publishable_paper_ids):
                    continue
                sanitized = _sanitize_public_question_row(row)
                if sanitized is None:
                    continue
                all_rows.append(sanitized)
            if len(batch) < 1000:
                break
            offset += 1000

        total = len(all_rows)
        sc: dict[str, int] = {}
        for q in all_rows:
            s = q["subject"]
            sc[s] = sc.get(s, 0) + 1
        subjects = [{"subject": k, "count": v} for k, v in sorted(sc.items(), key=lambda x: x[1], reverse=True)]

        diff = {"Easy": 0, "Medium": 0, "Hard": 0}
        for q in all_rows:
            level = q.get("difficulty")
            if level in diff:
                diff[level] += 1

        years = sorted(set(q["exam_year"] for q in all_rows), reverse=True)
        exams = sorted(set(q["exam_name"] for q in all_rows))

        result = {
            "total_questions": total,
            "subjects": subjects,
            "difficulty_distribution": diff,
            "exam_years": years,
            "exam_names": exams,
        }
        set_stats_cache(result, time.time())
        return result
    except Exception as e:
        print(f"[ERROR] Stats error: {e}")
        raise HTTPException(500, "Stats error")


_STUDY_MATERIAL_FILES = {
    "biology-master-notes": {
        "filename": "Biology_Complete_Master_Revision_Notes_ParikshaGPT.pdf",
        "rel_path": os.path.join("assets", "study-materials", "Biology_Complete_Master_Revision_Notes_ParikshaGPT.pdf"),
    },
    "physics-master-notes": {
        "filename": "Physics_Complete_Master_Revision_Notes_ParikshaGPT.pdf",
        "rel_path": os.path.join("assets", "study-materials", "Physics_Complete_Master_Revision_Notes_ParikshaGPT.pdf"),
    },
    "chemistry-master-notes": {
        "filename": "Chemistry_Complete_Master_Revision_Notes_ParikshaGPT.pdf",
        "rel_path": os.path.join("assets", "study-materials", "Chemistry_Complete_Master_Revision_Notes_ParikshaGPT.pdf"),
    },
    "pib-september-2026-notes": {
        "filename": "PIB_September_2026_Complete_Revision_Notes_ParikshaGPT.pdf",
        "rel_path": os.path.join("assets", "study-materials", "PIB_September_2026_Complete_Revision_Notes_ParikshaGPT.pdf"),
    },
    "telangana-si-pyq-analysis-2022": {
        "filename": "ParikshaGPT_Telangana_SI_PYQ_Analysis_Final.pdf",
        "rel_path": os.path.join("assets", "study-materials", "ParikshaGPT_Telangana_SI_PYQ_Analysis_Final.pdf"),
    },
}

@router.get("/study-material/{material_id}/download")
async def download_study_material(
    material_id: str,
    user: dict = Depends(get_current_user),
):
    """
    Downloads verified study material PDF.
    STRICTLY requires an authenticated logged-in student (get_current_user).
    Unauthenticated requests are rejected with 401 Unauthorized.
    """
    entry = _STUDY_MATERIAL_FILES.get(material_id)
    if not entry:
        raise HTTPException(status_code=404, detail="Study material not found")

    backend_root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    full_path = os.path.join(backend_root, entry["rel_path"])

    if not os.path.isfile(full_path):
        raise HTTPException(status_code=404, detail="Material file not available on server")

    return FileResponse(
        path=full_path,
        filename=entry["filename"],
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="{entry["filename"]}"'
        }
    )
