import json
import logging
from pathlib import Path
from typing import Optional, List, Dict, Any

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel

from config import supabase
from auth import verify_admin
from current_affairs_pipeline import ingest_item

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


@router.get("/current-affairs")
async def list_current_affairs(
    exam: Optional[str] = Query(default=None, description="Filter by exam relevance, e.g. UPSC"),
    subject: Optional[str] = Query(default=None),
    limit: int = Query(default=20, ge=1, le=50),
):
    items = []
    try:
        query = (
            supabase.table("current_affairs_items")
            .select("id, source, source_url, published_date, title, summary, why_in_news, "
                    "prelims_angle, gs_paper, subject, topic, exam_relevance, linked_question_ids")
            .eq("is_active", True)
            .eq("needs_review", False)
            .order("published_date", desc=True)
            .limit(limit)
        )
        if exam:
            query = query.contains("exam_relevance", [exam])
        if subject:
            query = query.eq("subject", subject)

        items = query.execute().data or []
    except Exception as e:
        logger.info(f"Supabase current_affairs_items unavailable ({e}), using local feed snapshot")
        raw_items = _get_local_cached_items()
        filtered = [
            it for it in raw_items
            if it.get("is_active", True) and not it.get("needs_review", False)
        ]
        if exam:
            filtered = [it for it in filtered if exam in (it.get("exam_relevance") or [])]
        if subject:
            filtered = [it for it in filtered if it.get("subject") == subject]
        items = filtered[:limit]

    if not items:
        # If DB returned empty, also provide local high-yield items
        raw_items = _get_local_cached_items()
        filtered = [
            it for it in raw_items
            if it.get("is_active", True) and not it.get("needs_review", False)
        ]
        if exam:
            filtered = [it for it in filtered if exam in (it.get("exam_relevance") or [])]
        if subject:
            filtered = [it for it in filtered if it.get("subject") == subject]
        items = filtered[:limit]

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

    return {"items": items, "total": len(items)}


from fastapi import File, Form, UploadFile
from current_affairs_ingest import scrape_and_ingest_today
import fitz
from ai_models import get_genai_client, _normalize_model_name
import os
from google.genai import types


@router.get("/admin/current-affairs/status", dependencies=[Depends(verify_admin)])
async def admin_current_affairs_status():
    """Returns total items, items for today, and table health."""
    today_str = "2026-09-17"
    db_ok = False
    total_count = 0
    today_count = 0

    try:
        cnt_res = supabase.table("current_affairs_items").select("id", count="exact").execute()
        total_count = cnt_res.count or 0
        today_res = supabase.table("current_affairs_items").select("id", count="exact").eq("published_date", today_str).execute()
        today_count = today_res.count or 0
        db_ok = True
    except Exception as e:
        logger.info(f"Supabase status check fallback: {e}")

    cached = _get_local_cached_items()
    if not db_ok or total_count == 0:
        total_count = len(cached)
        today_count = sum(1 for it in cached if it.get("published_date") == today_str)

    return {
        "status": "ok",
        "database_connected": db_ok,
        "total_items": total_count,
        "today_items": today_count,
        "today_date": today_str,
        "cached_items_count": len(cached),
    }


@router.post("/admin/current-affairs/scrape-today", dependencies=[Depends(verify_admin)])
async def admin_scrape_todays_current_affairs(
    limit: int = Query(default=10, ge=1, le=30)
):
    """Scrapes today's latest press releases (PIB and government feeds),
    runs Gates 1 & 2 via Gemini 2.5 Flash, generates rich summaries/quizzes/PYQ links,
    and persists them to DB and local cache."""
    try:
        result = scrape_and_ingest_today(limit=limit)
        return {"status": "ok", "result": result}
    except Exception as e:
        logger.exception(f"Scraping today's current affairs failed: {e}")
        raise HTTPException(status_code=500, detail=f"Scraping failed: {e}")


@router.post("/admin/current-affairs/upload-pdf", dependencies=[Depends(verify_admin)])
async def admin_upload_current_affairs_pdf(
    file: UploadFile = File(...),
    source: str = Form(default="Uploaded PDF"),
    published_date: Optional[str] = Form(default=None),
):
    """Extracts text from an uploaded Current Affairs PDF (e.g. daily/monthly compilation or
    official bulletin), segments it into syllabus items using Gemini, and saves them to DB."""
    if not file.filename.lower().endswith((".pdf", ".txt")):
        raise HTTPException(status_code=400, detail="Only PDF and TXT files are supported")

    content = await file.read()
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
    target_date = published_date or "2026-09-17"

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
            )
            ingested.append(row)
        except Exception as e:
            logger.warning(f"Failed to ingest item '{title}': {e}")

    return {
        "status": "ok",
        "filename": file.filename,
        "items_extracted": len(extracted_items),
        "items_ingested": len(ingested),
        "items": ingested,
    }


class IngestRequest(BaseModel):
    source: str
    source_url: Optional[str] = None
    published_date: str
    title: str
    raw_text: str


@router.post("/admin/current-affairs/ingest", dependencies=[Depends(verify_admin)])
async def admin_ingest_current_affairs(req: IngestRequest):
    try:
        row = ingest_item(
            supabase,
            source=req.source,
            source_url=req.source_url,
            published_date=req.published_date,
            title=req.title,
            raw_text=req.raw_text,
        )
    except Exception as e:
        raise HTTPException(500, f"Ingest failed: {e}")
    return {"status": "ok", "item": row}

