import json
import logging
from uuid import UUID
from pathlib import Path
from typing import Optional, List, Dict, Any

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel

from current_affairs_dates import today_in_india, parse_publication_date
from config import supabase
from response_cache import ResponseCache

_feed_cache = ResponseCache()
from auth import verify_admin
from current_affairs_pipeline import ingest_item, assert_storage_ready

logger = logging.getLogger("current_affairs")
router = APIRouter()

_CACHE_FILE = Path(__file__).parent.parent / "cache" / "current_affairs_items.json"


def _get_local_cached_items() -> List[Dict[str, Any]]:
    if _CACHE_FILE.exists():
        try:
            with open(_CACHE_FILE, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception as e:
            logger.warning(f"Failed to read local current affairs items: {e}")
    return []


def _update_cached_item(item_id: str, updates: Dict[str, Any]) -> bool:
    items = _get_local_cached_items()
    updated = False
    for it in items:
        if it.get("id") == item_id:
            it.update(updates)
            updated = True
            break
    if updated:
        try:
            _CACHE_FILE.parent.mkdir(parents=True, exist_ok=True)
            with open(_CACHE_FILE, "w", encoding="utf-8") as f:
                json.dump(items, f, indent=2, ensure_ascii=False)
        except Exception as e:
            logger.warning(f"Failed to update cached item {item_id}: {e}")
    return updated


def _delete_cached_item(item_id: str) -> bool:
    items = _get_local_cached_items()
    filtered = [it for it in items if it.get("id") != item_id]
    if len(filtered) != len(items):
        try:
            _CACHE_FILE.parent.mkdir(parents=True, exist_ok=True)
            with open(_CACHE_FILE, "w", encoding="utf-8") as f:
                json.dump(filtered, f, indent=2, ensure_ascii=False)
            return True
        except Exception as e:
            logger.warning(f"Failed to delete cached item {item_id}: {e}")
    return False


@router.get("/current-affairs")
def list_current_affairs(
    exam: Optional[str] = Query(default=None, max_length=80, description="Filter by exam relevance, e.g. UPSC"),
    subject: Optional[str] = Query(default=None, max_length=120),
    date: Optional[str] = Query(default=None, max_length=10, description="Filter by date YYYY-MM-DD"),
    limit: int = Query(default=100, ge=1, le=200),
):
    if date and parse_publication_date(date) != date:
        raise HTTPException(status_code=422, detail="Use a publication date in YYYY-MM-DD format.")
    return _feed_cache.get_or_load((exam, subject, date, limit),
        lambda: _load_current_affairs(exam, subject, date, limit))


def _load_current_affairs(exam, subject, date, limit):
    items = []
    try:
        query = (
            supabase.table("current_affairs_items")
            .select("id, source, source_url, published_date, title, summary, why_in_news, "
                    "prelims_angle, gs_paper, subject, topic, exam_relevance, linked_question_ids, "
                    "static_gk_link, highlights, trap_warning, prelims_pointers, micro_quiz")
            .eq("is_active", True)
            .eq("needs_review", False)
            .order("published_date", desc=True)
            .limit(limit)
        )
        if exam:
            query = query.contains("exam_relevance", [exam])
        if subject:
            query = query.eq("subject", subject)
        if date:
            query = query.eq("published_date", date)

        items = query.execute().data or []
    except Exception as e:
        logger.exception("Current affairs database read failed")
        raise HTTPException(status_code=503, detail="Current affairs could not be loaded from the database. Please try again.") from e

    all_linked_ids = sorted({qid for item in items for qid in (item.get("linked_question_ids") or [])})
    linked_questions_by_id = {}
    if all_linked_ids:
        try:
            q_res = (
                supabase.table("questions")
                .select("id, question_text, exam:exam_name, year:exam_year, subject, option_a, option_b, option_c, option_d, correct_answer, concept, examiner_trap")
                .in_("id", all_linked_ids)
                .execute()
            )
            linked_questions_by_id = {q["id"]: q for q in (q_res.data or [])}
        except Exception as e:
            logger.warning(f"Could not load linked questions: {e}")

    for item in items:
        item["linked_questions"] = [
            linked_questions_by_id[qid]
            for qid in (item.get("linked_question_ids") or [])
            if qid in linked_questions_by_id
        ]

    return {"items": items, "total": len(items)}


from fastapi import File, Form, UploadFile
from current_affairs_ingest import scrape_and_ingest_today, scrape_and_ingest_regional
import fitz
from ai_models import get_genai_client, _normalize_model_name
import os
from google.genai import types


class BatchReviewRequest(BaseModel):
    approve_ids: List[str] = []
    reject_ids: List[str] = []


def _resolve_linked_questions_for_items(items: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    all_linked_ids = sorted({qid for item in items for qid in (item.get("linked_question_ids") or [])})
    linked_questions_by_id = {}
    if all_linked_ids:
        try:
            q_res = (
                supabase.table("questions")
                .select("id, question_text, exam:exam_name, year:exam_year, subject")
                .in_("id", all_linked_ids)
                .execute()
            )
            linked_questions_by_id = {q["id"]: q for q in (q_res.data or [])}
        except Exception as e:
            logger.warning(f"Could not load linked questions: {e}")

    for item in items:
        item["linked_questions"] = [
            linked_questions_by_id[qid]
            for qid in (item.get("linked_question_ids") or [])
            if qid in linked_questions_by_id
        ]
    return items


@router.get("/admin/current-affairs/status", dependencies=[Depends(verify_admin)])
def admin_current_affairs_status():
    """Returns total published items, pending review items, items for today, and table health."""
    today_str = today_in_india()
    cached = _get_local_cached_items()
    try:
        rows = supabase.table("current_affairs_items").select("id,published_date,is_active,needs_review").execute().data or []
    except Exception as exc:
        raise HTTPException(status_code=503, detail="Cannot read current affairs status from the database.") from exc
    published = [row for row in rows if row.get("is_active") and not row.get("needs_review")]
    pending = [row for row in rows if row.get("needs_review") or not row.get("is_active")]
    return {
        "status": "ok", "database_connected": True,
        "total_published": len(published), "pending_items": len(pending),
        "today_published": sum(row.get("published_date") == today_str for row in published),
        "today_pending": sum(row.get("published_date") == today_str for row in pending),
        "total_items": len(rows), "today_date": today_str, "cached_items_count": len(cached),
    }


@router.get("/admin/current-affairs/pending", dependencies=[Depends(verify_admin)])
def admin_list_pending_current_affairs():
    """Returns all scraped current affairs items awaiting admin approval (needs_review=True or is_active=False)."""
    items = []
    try:
        res = (
            supabase.table("current_affairs_items")
            .select("*")
            .or_("needs_review.eq.true,is_active.eq.false")
            .order("published_date", desc=True)
            .execute()
        )
        items = res.data or []
    except Exception as e:
        raise HTTPException(status_code=503, detail="Cannot load pending articles from the database.") from e

    # Keep legacy local-only drafts visible for cleanup, never call them saved/published.
    items.extend({**it, "needs_review": True, "is_active": False, "storage_status": "local_only"}
                 for it in _get_local_cached_items() if not _is_uuid(it.get("id")))
    _resolve_linked_questions_for_items(items)
    return {"items": items, "total": len(items)}


@router.get("/admin/current-affairs/published", dependencies=[Depends(verify_admin)])
def admin_list_published_current_affairs(limit: int = Query(default=50, ge=1, le=100)):
    """Returns published/active current affairs items visible to students."""
    items = []
    try:
        res = (
            supabase.table("current_affairs_items")
            .select("*")
            .eq("is_active", True)
            .eq("needs_review", False)
            .order("published_date", desc=True)
            .limit(limit)
            .execute()
        )
        items = res.data or []
    except Exception as e:
        raise HTTPException(status_code=503, detail="Cannot load published articles from the database.") from e

    _resolve_linked_questions_for_items(items)
    return {"items": items, "total": len(items)}


def _is_uuid(value):
    try:
        UUID(str(value))
        return True
    except (ValueError, TypeError):
        return False


def _review_item(item_id, approve):
    if not _is_uuid(item_id):
        if approve:
            raise HTTPException(status_code=409, detail="This is an old local-only draft, not a saved database article. Scrape its source again after installing the database migration.")
        if not _delete_cached_item(item_id):
            raise HTTPException(status_code=404, detail="Local draft not found.")
        return {"id": item_id, "storage_status": "local_only", "message": "Local draft deleted."}
    try:
        query = supabase.table("current_affairs_items")
        if approve:
            result = query.update({"needs_review": False, "is_active": True}).eq("id", item_id).execute()
        else:
            result = query.delete().eq("id", item_id).execute()
    except Exception as exc:
        logger.exception("Current affairs review write failed")
        raise HTTPException(status_code=503, detail="Database write failed. The article was not confirmed as published or deleted.") from exc
    if not result.data:
        raise HTTPException(status_code=404, detail="Article was not found or the database did not confirm the change.")
    _feed_cache.clear()
    if approve:
        _update_cached_item(item_id, {"needs_review": False, "is_active": True})
    else:
        _delete_cached_item(item_id)
    return {"id": item_id, "storage_status": "database", "message": "Article published." if approve else "Article deleted."}


@router.post("/admin/current-affairs/{item_id}/approve", dependencies=[Depends(verify_admin)])
def admin_approve_current_affairs(item_id: str):
    return {"status": "ok", **_review_item(item_id, True)}


@router.post("/admin/current-affairs/{item_id}/reject", dependencies=[Depends(verify_admin)])
def admin_reject_current_affairs(item_id: str):
    return {"status": "ok", **_review_item(item_id, False)}


@router.post("/admin/current-affairs/batch-review", dependencies=[Depends(verify_admin)])
def admin_batch_review_current_affairs(req: BatchReviewRequest):
    approved = rejected = 0
    failures = []
    for approve, ids in ((True, req.approve_ids), (False, req.reject_ids)):
        for item_id in ids:
            try:
                _review_item(item_id, approve)
                if approve:
                    approved += 1
                else:
                    rejected += 1
            except HTTPException as exc:
                failures.append({"id": item_id, "error": exc.detail})
    return {"status": "partial" if failures else "ok", "approved": approved,
            "rejected": rejected, "failed_count": len(failures), "failures": failures}


@router.post("/admin/current-affairs/scrape-edition", dependencies=[Depends(verify_admin)])
def admin_scrape_exam_edition(
    limit: int = Query(default=10, ge=1, le=20),
    source: str = Query(default="all", pattern="^(all|pib|the_hindu|indian_express)$"),
):
    from current_affairs_sources import scrape_exam_edition
    try:
        result = scrape_exam_edition(supabase, limit=limit, source=source)
        return {"status": "partial" if result["failed_count"] else "ok", "result": result,
                "message": "Saved articles await review; unavailable sources are reported separately."}
    except Exception as exc:
        logger.exception("Exam edition scrape failed")
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@router.post("/admin/current-affairs/scrape-today", dependencies=[Depends(verify_admin)])
def admin_scrape_todays_current_affairs(
    limit: int = Query(default=10, ge=1, le=30),
    auto_approve: bool = Query(default=False, description="If false (default), scraped items are staged for admin review"),
):
    """Scrapes today's latest press releases (PIB and government feeds),
    runs Gates 1 & 2 via Gemini 2.5 Flash, generates rich summaries/quizzes/PYQ links,
    and stages them for admin approval."""
    try:
        result = scrape_and_ingest_today(limit=limit, auto_approve=auto_approve)
        _feed_cache.clear()
        return {
            "status": "partial" if result.get("failed_count") else "ok",
            "result": result,
            "auto_approved": auto_approve,
            "message": "Items ready for admin review" if not auto_approve else "Items published directly",
        }
    except Exception as e:
        logger.exception(f"Scraping today's current affairs failed: {e}")
        raise HTTPException(status_code=500, detail=f"Scraping failed: {e}")


@router.post("/admin/current-affairs/scrape-regional", dependencies=[Depends(verify_admin)])
def admin_scrape_regional_current_affairs(
    region: str = Query(default="ALL", description="ALL, APPSC, or TSPSC"),
    source: str = Query(default="ALL", description="ALL, hindu, telangana_today, eenadu, or gazette"),
    limit: int = Query(default=6, ge=1, le=10),
    auto_approve: bool = Query(default=False, description="If false (default), staged for admin review"),
):
    """Scrapes and ingests regional current affairs for APPSC (Andhra Pradesh) and TSPSC (Telangana),
    staging them into the Pending Review queue so admin can approve or reject before publishing."""
    try:
        result = scrape_and_ingest_regional(region=region, source=source, limit=limit, auto_approve=auto_approve)
        _feed_cache.clear()
        return {
            "status": "partial" if result.get("failed_count") else "ok",
            "result": result,
            "region": region,
            "source": source,
            "auto_approved": auto_approve,
            "message": "Regional items staged for admin review" if not auto_approve else "Regional items published directly",
        }
    except Exception as e:
        logger.exception(f"Scraping regional current affairs failed: {e}")
        raise HTTPException(status_code=500, detail=f"Regional scraping failed: {e}")


@router.post("/admin/current-affairs/upload-pdf", dependencies=[Depends(verify_admin)])
def admin_upload_current_affairs_pdf(
    file: UploadFile = File(...),
    source: str = Form(default="Uploaded PDF"),
    published_date: Optional[str] = Form(default=None),
    auto_approve: bool = Form(default=False),
):
    """Extracts text from an uploaded Current Affairs PDF (e.g. daily/monthly compilation or
    official bulletin), segments it into syllabus items using Gemini, and stages them for admin review."""
    if not file.filename.lower().endswith((".pdf", ".txt")):
        raise HTTPException(status_code=400, detail="Only PDF and TXT files are supported")

    target_date = parse_publication_date(published_date)
    if not target_date:
        raise HTTPException(status_code=422, detail="A valid document publication date is required.")

    try:
        assert_storage_ready(supabase)
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    content = file.file.read()
    raw_text = ""
    if file.filename.lower().endswith(".pdf"):
        try:
            doc = fitz.open(stream=content, filetype="pdf")
            pages_text = [page.get_text() for page in doc]
            raw_text = "\n\n".join(pages_text).strip()
            doc.close()
        except Exception as e:
            raise HTTPException(status_code=400, detail=f"Could not read PDF: {e}")
    else:
        raw_text = content.decode("utf-8", errors="ignore").strip()

    if not raw_text:
        raise HTTPException(status_code=400, detail="Document contains no readable text")

    # Use Gemini to segment the document into individual news items if multiple
    client = get_genai_client()
    segment_model = _normalize_model_name(os.getenv("AI_MODEL_CA_SUMMARY", "publishers/google/models/gemini-2.5-flash"))

    prompt = f"""You are analyzing a current affairs study material document.
Extract up to 5 distinct, high-yield current affairs news items from the text below.
For each item, provide a clear title and a self-contained summary text (at least 2-3 paragraphs of facts).

Document Text:
{raw_text[:8000]}

Return ONLY a JSON array of objects:
[
  {{
    "title": "Clear English headline of news item",
    "raw_text": "Detailed content about this specific news item"
  }}
]"""

    try:
        resp = client.models.generate_content(
            model=segment_model,
            contents=prompt,
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                thinking_config=types.ThinkingConfig(thinking_budget=0),
            ),
        )
        extracted_items = json.loads(resp.text or "[]")
    except Exception as e:
        logger.warning(f"Segmentation failed ({e}), treating document as single item")
        extracted_items = [{"title": file.filename.rsplit(".", 1)[0], "raw_text": raw_text[:4000]}]

    ingested = []

    for item in extracted_items:
        title = item.get("title") or file.filename
        text = item.get("raw_text") or ""
        if len(text.strip()) < 50:
            continue
        try:
            row = ingest_item(
                supabase,
                source=source,
                source_url=file.filename,
                published_date=target_date,
                title=title,
                raw_text=text,
                auto_approve=auto_approve,
            )
            ingested.append(row)
        except Exception as e:
            logger.warning(f"Failed to ingest item '{title}': {e}")

    _feed_cache.clear()
    return {
        "status": "ok",
        "filename": file.filename,
        "items_extracted": len(extracted_items),
        "items_ingested": len(ingested),
        "items": ingested,
        "pending_review": not auto_approve,
    }


class IngestRequest(BaseModel):
    source: str
    source_url: Optional[str] = None
    published_date: str
    title: str
    raw_text: str
    auto_approve: bool = False


@router.post("/admin/current-affairs/ingest", dependencies=[Depends(verify_admin)])
def admin_ingest_current_affairs(req: IngestRequest):
    try:
        row = ingest_item(
            supabase,
            source=req.source,
            source_url=req.source_url,
            published_date=req.published_date,
            title=req.title,
            raw_text=req.raw_text,
            auto_approve=req.auto_approve,
        )
    except Exception as e:
        raise HTTPException(500, f"Ingest failed: {e}")
    _feed_cache.clear()
    return {"status": "ok", "item": row}

