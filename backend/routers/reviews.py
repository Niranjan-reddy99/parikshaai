"""Real student reviews (never invented).

POST /reviews                 a signed-in student sends or updates their review
GET  /reviews/mine            whether this student already sent one (the app stops asking)
GET  /reviews/public          approved reviews the students agreed to show (website)
GET  /reviews/admin           admins: reviews to moderate (?status=pending|approved|rejected)
POST /reviews/admin/{id}      admins: approve or reject one

A review reaches the website only when the student ticked consent AND an admin
approved it. Sending again resets it to pending. The public list returns only the
first name the student chose, their exam, the rating and the text — never an email
or user id. Table: student_reviews (migrations/20261207_student_reviews.sql).
"""
from __future__ import annotations

import logging
import re
import threading
import time
from datetime import datetime, timezone
from typing import Any, Optional

from fastapi import APIRouter, Body, Depends, HTTPException, Query, Response

from auth import ADMIN_EMAILS, get_current_user, optional_user
from config import supabase

logger = logging.getLogger(__name__)
router = APIRouter()

TABLE = "student_reviews"
BODY_MAX = 600
NAME_MAX = 40
EXAM_MAX = 40
PUBLIC_LIMIT = 9
PUBLIC_TTL_S = 600
TRIGGERS = {"good_score", "mock_done", "streak", "profile", "other"}
STATUSES = {"pending", "approved", "rejected"}

_public_cache: dict[str, Any] = {"at": 0.0, "data": None}
_public_lock = threading.Lock()

_SPACE_RE = re.compile(r"\s+")
_CTRL_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")
_EMAILISH_RE = re.compile(r"\S+@\S+")


def _is_admin(user: dict) -> bool:
    email = str((user or {}).get("email") or "").strip().lower()
    return bool(email) and email in ADMIN_EMAILS


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _clean_text(value: Any, limit: int) -> str:
    text = _CTRL_RE.sub("", str(value or ""))
    # keep the student's line breaks, but no runs of blank lines
    text = re.sub(r"\n{3,}", "\n\n", text.replace("\r\n", "\n")).strip()
    return text[:limit]


def _clean_name(value: Any) -> Optional[str]:
    name = _SPACE_RE.sub(" ", _CTRL_RE.sub("", str(value or ""))).strip()
    name = _EMAILISH_RE.sub("", name).strip()  # never show an email address
    return name[:NAME_MAX] or None


def _first_name(user: dict) -> Optional[str]:
    full = str(user.get("name") or "").strip()
    return _clean_name(full.split(" ")[0]) if full else None


def _public_row(row: dict) -> dict:
    return {
        "id": row.get("id"),
        "display_name": row.get("display_name") or "A student",
        "exam": row.get("exam"),
        "rating": row.get("rating"),
        "body": row.get("body") or "",
    }


@router.post("/reviews")
def submit_review(payload: dict = Body(...), user: dict = Depends(get_current_user)):
    uid = str(user.get("uid") or "")
    if not uid:
        raise HTTPException(401, "Please sign in.")
    try:
        rating = int((payload or {}).get("rating"))
    except (TypeError, ValueError):
        raise HTTPException(422, "Rating must be 1 to 5.")
    if not 1 <= rating <= 5:
        raise HTTPException(422, "Rating must be 1 to 5.")
    body = _clean_text(payload.get("body"), BODY_MAX)
    consent = bool(payload.get("consent_public")) and rating >= 4 and len(body) >= 10
    trigger = str(payload.get("trigger") or "other")
    if trigger not in TRIGGERS:
        trigger = "other"
    row = {
        "user_id": uid,
        "rating": rating,
        "body": body,
        "display_name": _clean_name(payload.get("display_name")) or _first_name(user),
        "exam": _clean_name(payload.get("exam")),
        "consent_public": consent,
        "status": "pending",
        "trigger": trigger,
        "updated_at": _now_iso(),
        "reviewed_at": None,
    }
    try:
        supabase.table(TABLE).upsert(row, on_conflict="user_id").execute()
    except Exception as exc:  # the student should not lose their words to a DB hiccup
        logger.error("review save failed: %s", exc)
        raise HTTPException(503, "Could not save your review just now. Please try again.")
    return {"ok": True, "consent_public": consent}


@router.get("/reviews/mine")
def my_review(user: dict = Depends(get_current_user)):
    uid = str(user.get("uid") or "")
    res = supabase.table(TABLE).select("rating,status").eq("user_id", uid).limit(1).execute()
    rows = res.data or []
    return {"submitted": bool(rows), "rating": rows[0]["rating"] if rows else None}


@router.get("/reviews/public")
def public_reviews(response: Response):
    response.headers["Cache-Control"] = f"public, max-age={PUBLIC_TTL_S}"
    with _public_lock:
        if _public_cache["data"] is not None and time.time() - _public_cache["at"] < PUBLIC_TTL_S:
            return {"reviews": _public_cache["data"]}
    try:
        res = (
            supabase.table(TABLE)
            .select("id,display_name,exam,rating,body")
            .eq("status", "approved")
            .eq("consent_public", True)
            .order("reviewed_at", desc=True)
            .limit(PUBLIC_LIMIT)
            .execute()
        )
        data = [_public_row(r) for r in (res.data or []) if (r.get("body") or "").strip()]
    except Exception as exc:
        logger.warning("public reviews read failed: %s", exc)
        data = []
    with _public_lock:
        _public_cache.update(at=time.time(), data=data)
    return {"reviews": data}


@router.get("/reviews/admin")
def admin_reviews(status: str = Query("pending"), user: dict = Depends(optional_user)):
    if not _is_admin(user):
        raise HTTPException(403, "Admins only.")
    if status not in STATUSES:
        raise HTTPException(422, "Unknown status.")
    res = (
        supabase.table(TABLE)
        .select("id,rating,body,display_name,exam,consent_public,status,trigger,created_at,updated_at")
        .eq("status", status)
        .order("updated_at", desc=True)
        .limit(100)
        .execute()
    )
    return {"reviews": res.data or []}


@router.post("/reviews/admin/{review_id}")
def moderate_review(review_id: int, payload: dict = Body(...), user: dict = Depends(optional_user)):
    if not _is_admin(user):
        raise HTTPException(403, "Admins only.")
    status = str((payload or {}).get("status") or "")
    if status not in {"approved", "rejected"}:
        raise HTTPException(422, "Status must be approved or rejected.")
    res = supabase.table(TABLE).update({"status": status, "reviewed_at": _now_iso()}).eq("id", review_id).execute()
    if not res.data:
        raise HTTPException(404, "Review not found.")
    with _public_lock:
        _public_cache.update(at=0.0, data=None)
    return {"ok": True, "status": status}
