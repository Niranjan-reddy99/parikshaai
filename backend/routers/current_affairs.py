"""
Current Affairs routes: public read (the feed), admin ingest (demo-scoped —
see current_affairs_pipeline.py's module docstring for what's deferred).
"""
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel

from config import supabase
from auth import verify_admin
from current_affairs_pipeline import ingest_item

router = APIRouter()


@router.get("/current-affairs")
async def list_current_affairs(
    exam: Optional[str] = Query(default=None, description="Filter by exam relevance, e.g. UPSC"),
    subject: Optional[str] = Query(default=None),
    limit: int = Query(default=20, ge=1, le=50),
):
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

    all_linked_ids = sorted({qid for item in items for qid in (item.get("linked_question_ids") or [])})
    linked_questions_by_id = {}
    if all_linked_ids:
        q_res = (
            supabase.table("questions")
            .select("id, question_text, exam:exam_name, year:exam_year, subject")
            .in_("id", all_linked_ids)
            .execute()
        )
        linked_questions_by_id = {q["id"]: q for q in (q_res.data or [])}

    for item in items:
        item["linked_questions"] = [
            linked_questions_by_id[qid]
            for qid in (item.get("linked_question_ids") or [])
            if qid in linked_questions_by_id
        ]

    return {"items": items, "total": len(items)}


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
