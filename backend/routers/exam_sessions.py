"""
Exam session (attempt saving / history) routes — extracted from main.py.
"""
import hashlib
import json
from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, HTTPException, Depends, Response
from pydantic import BaseModel, Field

from config import supabase
from auth import get_current_user, _resolve_uid_pair

router = APIRouter()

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


@router.post("/exam-sessions")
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

    # Migrated (Firebase -> Supabase) accounts have two identities: the raw
    # Supabase uid on this request, and their real legacy firebase_uid linked
    # via user_id_mapping. list_exam_sessions() below already resolves and
    # searches by the real firebase_uid — writing the raw uid here (as this
    # used to do) meant a migrated user's own saves were invisible to their
    # own history lookup. Resolve the same way engagement.py does everywhere
    # else so the two sides agree.
    _, firebase_uid_resolved = _resolve_uid_pair(user)
    resolved_uid = firebase_uid_resolved or uid

    user_ref = _exam_session_user_ref(uid)
    session_key = _exam_session_key(resolved_uid, session)
    submitted_at = datetime.now(timezone.utc)
    started_at = datetime.fromtimestamp(session.startTime / 1000, tz=timezone.utc)
    session_data = {
        "firebase_uid": resolved_uid,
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


@router.get("/exam-sessions")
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


@router.get("/exam-sessions/{session_id}")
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


