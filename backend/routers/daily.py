"""Daily 10: one fixed practice set per student per Indian calendar day.

GET  /daily/today?commission=APPSC   builds today's set once (or returns the saved
                                      one), the same on every device until IST midnight.
POST /daily/complete                  marks today's set done once every question in
                                      it has an answer recorded today.

A set has up to MAX_REVISION questions the student recently got wrong and has not
since answered correctly, and fills the rest with questions from any live paper of
the chosen exam board that the student has not attempted recently. Free students
get the whole set too: `question_in_recent_daily_set` lets the answer and
explanation endpoints serve these specific questions even when the paper they
come from is premium.

Answers are never sent with the set; the client fetches each one after the
student answers, as in normal practice. Streaks come from the database trigger on
user_attempts (see migrations/20261202_apply_streak_fix_and_backfill.sql).
"""
from __future__ import annotations

import random
import re
from datetime import date, datetime, timedelta, timezone
from typing import Optional
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, Query

from auth import _resolve_uid_pair, get_current_user
from config import supabase
from meta_cache import (
    _apply_public_question_filter,
    _practice_ready_mode,
    _public_include_all_questions,
    _question_select_clause,
    _question_supported_columns,
    _row_matches_selected_papers,
    _sanitize_public_question_row,
)
from papers import latest_live_paper_ids

router = APIRouter()

IST = ZoneInfo("Asia/Kolkata")
DAILY_SIZE = 10
MAX_REVISION = 3
REVISION_LOOKBACK_DAYS = 60
RECENT_ATTEMPTS_LIMIT = 2000
WINDOW_SIZE = 50
MAX_WINDOWS = 8
_EXCLUDED_STATUSES = {"deleted", "invalid"}
_ANSWER_FIELDS = {"correct_answer", "correct_answers"}
_COMMISSION_RE = re.compile(r"^[A-Z]{2,12}$")
_QUESTION_COLUMNS = [
    "id", "question_text", "option_a", "option_b", "option_c", "option_d",
    "correct_answer", "correct_answers", "answer_status", "subject", "topic", "subtopic",
    "difficulty", "exam_name", "exam_year", "has_image", "image_url", "paper_id",
    "practice_ready", "pattern_tag", "trap_tag", "skill_tag", "question_style",
    "pattern_confidence", "pattern_reason", "solve_hint",
]


# ── Helpers ───────────────────────────────────────────────────────────────────

def ist_today(now: Optional[datetime] = None) -> date:
    """The current calendar date in India."""
    return (now or datetime.now(timezone.utc)).astimezone(IST).date()


def _ist_day_start_utc(day: date) -> datetime:
    return datetime(day.year, day.month, day.day, tzinfo=IST).astimezone(timezone.utc)


def compute_current_streak(daily_activity: Optional[dict], today: Optional[date] = None) -> int:
    """Consecutive practice days ending today or yesterday (IST); 0 once a day is missed."""
    if not daily_activity:
        return 0
    today = today or ist_today()
    days = set()
    for key, value in daily_activity.items():
        try:
            if int(value or 0) > 0:
                days.add(date.fromisoformat(str(key)))
        except (TypeError, ValueError):
            continue
    if not days:
        return 0
    latest = max(days)
    if latest < today - timedelta(days=1):
        return 0
    streak = 0
    expected = latest
    while expected in days:
        streak += 1
        expected -= timedelta(days=1)
    return streak


def _stats_key(user: dict) -> str:
    """The id that user_attempts / user_stats_cache rows are stored under."""
    uid = user.get("uid")
    if not uid:
        raise HTTPException(401, "Sign in to get your Daily 10.")
    _, firebase_uid = _resolve_uid_pair(user)
    return firebase_uid or uid


def _normalise_commission(commission: str) -> str:
    value = (commission or "").strip().upper()
    if not _COMMISSION_RE.match(value):
        raise HTTPException(400, "Unknown exam board.")
    return value


def _strip_answers(row: dict) -> dict:
    return {k: v for k, v in row.items() if k not in _ANSWER_FIELDS}


def _current_streak(key: str, today: date) -> int:
    try:
        res = supabase.table("user_stats_cache").select("daily_activity").eq("firebase_uid", key).limit(1).execute()
        rows = res.data or []
        return compute_current_streak(rows[0].get("daily_activity") if rows else None, today)
    except Exception as exc:  # streak is decoration; never fail the request for it
        print(f"WARN daily streak lookup failed: {exc}")
        return 0


def _answered_today(key: str, question_ids: list[str], today: date) -> set[str]:
    if not question_ids:
        return set()
    res = (
        supabase.table("user_attempts")
        .select("question_id")
        .eq("firebase_uid", key)
        .in_("question_id", question_ids)
        .gte("attempted_at", _ist_day_start_utc(today).isoformat())
        .execute()
    )
    return {str(r["question_id"]) for r in (res.data or []) if r.get("question_id")}


def _recently_attempted(key: str) -> set[str]:
    res = (
        supabase.table("user_attempts")
        .select("question_id")
        .eq("firebase_uid", key)
        .order("attempted_at", desc=True)
        .limit(RECENT_ATTEMPTS_LIMIT)
        .execute()
    )
    return {str(r["question_id"]) for r in (res.data or []) if r.get("question_id")}


def _publishable_paper_ids(supported: set[str]) -> Optional[set[str]]:
    if _public_include_all_questions() or _practice_ready_mode(supported):
        return None
    return latest_live_paper_ids(sb=supabase)


def _usable(row: dict, publishable: Optional[set[str]]) -> Optional[dict]:
    if str(row.get("answer_status") or "").lower() in _EXCLUDED_STATUSES:
        return None
    if not _row_matches_selected_papers(row, publishable):
        return None
    return _sanitize_public_question_row(row)


def _fetch_rows_by_ids(question_ids: list[str]) -> dict[str, dict]:
    if not question_ids:
        return {}
    supported = _question_supported_columns()
    select_clause = _question_select_clause(_QUESTION_COLUMNS, supported)
    res = supabase.table("questions").select(select_clause).in_("id", question_ids).execute()
    out: dict[str, dict] = {}
    for row in res.data or []:
        sanitized = _sanitize_public_question_row(row)
        if sanitized is not None:
            out[str(row["id"])] = sanitized
    return out


def _pick_revision_ids(key: str, commission: str) -> list[str]:
    """Recent wrong answers on this board that the student has not since got right."""
    since = (datetime.now(timezone.utc) - timedelta(days=REVISION_LOOKBACK_DAYS)).isoformat()
    wrong = (
        supabase.table("user_attempts")
        .select("question_id, attempted_at")
        .eq("firebase_uid", key)
        .eq("is_correct", False)
        .ilike("exam_name", f"{commission}%")
        .gte("attempted_at", since)
        .order("attempted_at", desc=True)
        .limit(80)
        .execute()
    ).data or []
    ordered: list[str] = []
    for r in wrong:
        qid = str(r.get("question_id") or "")
        if qid and qid not in ordered:
            ordered.append(qid)
    if not ordered:
        return []
    fixed = {
        str(r["question_id"])
        for r in (
            supabase.table("user_attempts")
            .select("question_id")
            .eq("firebase_uid", key)
            .eq("is_correct", True)
            .in_("question_id", ordered)
            .execute()
        ).data or []
        if r.get("question_id")
    }
    pending = [qid for qid in ordered if qid not in fixed][: MAX_REVISION * 3]
    random.shuffle(pending)
    return pending[:MAX_REVISION]


def _pick_new_rows(commission: str, need: int, exclude: set[str]) -> list[dict]:
    """Random live questions from the board, spread across several random windows."""
    if need <= 0:
        return []
    supported = _question_supported_columns()
    publishable = _publishable_paper_ids(supported)
    select_clause = _question_select_clause(_QUESTION_COLUMNS, supported)

    count_query = _apply_public_question_filter(
        supabase.table("questions").select("id", count="exact"), supported
    ).ilike("exam_name", f"{commission}%")
    total = count_query.limit(1).execute().count or 0
    if total == 0:
        return []

    per_window = max(2, (need + 2) // 3)  # spread picks over at least ~3 windows
    picked: list[dict] = []
    seen = set(exclude)
    for _ in range(MAX_WINDOWS):
        if len(picked) >= need:
            break
        offset = random.randrange(max(total - WINDOW_SIZE, 0) + 1)
        rows = (
            _apply_public_question_filter(supabase.table("questions").select(select_clause), supported)
            .ilike("exam_name", f"{commission}%")
            .order("id")
            .range(offset, offset + WINDOW_SIZE - 1)
            .execute()
        ).data or []
        random.shuffle(rows)
        taken = 0
        for row in rows:
            qid = str(row.get("id") or "")
            if not qid or qid in seen:
                continue
            usable = _usable(row, publishable)
            if usable is None:
                continue
            picked.append(usable)
            seen.add(qid)
            taken += 1
            if taken >= per_window or len(picked) >= need:
                break
    return picked[:need]


def _interleave(new_ids: list[str], revision_ids: list[str]) -> list[str]:
    """Spread revision questions through the set instead of bunching them at the end."""
    order = list(new_ids)
    if not revision_ids:
        return order
    step = max(1, (len(order) + len(revision_ids)) // (len(revision_ids) + 1))
    for i, qid in enumerate(revision_ids):
        order.insert(min(len(order), step * (i + 1) + i), qid)
    return order


def _today_row(key: str, today: date) -> Optional[dict]:
    res = (
        supabase.table("daily_sets")
        .select("*")
        .eq("firebase_uid", key)
        .eq("set_date", today.isoformat())
        .limit(1)
        .execute()
    )
    rows = res.data or []
    return rows[0] if rows else None


def question_in_recent_daily_set(user: dict, question_id: str) -> bool:
    """True when the question is in this student's Daily 10 for today or yesterday.

    Used by the answer and explanation endpoints so free students can see the answer
    to a Daily 10 question that comes from a premium paper. Yesterday is included so
    a set started just before midnight can still be finished.
    """
    try:
        key = _stats_key(user)
        since = (ist_today() - timedelta(days=1)).isoformat()
        res = (
            supabase.table("daily_sets")
            .select("id")
            .eq("firebase_uid", key)
            .gte("set_date", since)
            .contains("question_ids", [question_id])
            .limit(1)
            .execute()
        )
        return bool(res.data)
    except Exception as exc:
        print(f"WARN daily set access check failed: {exc}")
        return False


def _build_set(key: str, commission: str) -> tuple[list[str], list[str], dict[str, dict]]:
    revision_ids = _pick_revision_ids(key, commission)
    revision_rows = _fetch_rows_by_ids(revision_ids)
    revision_ids = [qid for qid in revision_ids if qid in revision_rows]

    exclude = _recently_attempted(key) | set(revision_ids)
    new_rows = _pick_new_rows(commission, DAILY_SIZE - len(revision_ids), exclude)
    if len(new_rows) < DAILY_SIZE - len(revision_ids):
        # A student who has practised most of a small board: allow repeats rather
        # than serve a short set.
        more = _pick_new_rows(
            commission,
            DAILY_SIZE - len(revision_ids) - len(new_rows),
            set(revision_ids) | {str(r["id"]) for r in new_rows},
        )
        new_rows.extend(more)

    rows_by_id = dict(revision_rows)
    rows_by_id.update({str(r["id"]): r for r in new_rows})
    question_ids = _interleave([str(r["id"]) for r in new_rows], revision_ids)
    return question_ids, revision_ids, rows_by_id


# ── Endpoints ─────────────────────────────────────────────────────────────────

@router.get("/daily/today")
def get_daily_today(
    commission: str = Query(..., min_length=2, max_length=12),
    user: dict = Depends(get_current_user),
):
    commission = _normalise_commission(commission)
    key = _stats_key(user)
    today = ist_today()

    row = _today_row(key, today)
    answered: set[str] = set()
    if row:
        answered = _answered_today(key, [str(q) for q in row.get("question_ids") or []], today)
        # Switching exam before answering anything gives a fresh set for the new exam.
        if row.get("commission") != commission and not answered:
            row = None

    if row is None:
        question_ids, revision_ids, rows_by_id = _build_set(key, commission)
        if not question_ids:
            raise HTTPException(404, "No questions are available for this exam yet.")
        (
            supabase.table("daily_sets")
            .upsert(
                {
                    "firebase_uid": key,
                    "set_date": today.isoformat(),
                    "commission": commission,
                    "question_ids": question_ids,
                    "revision_ids": revision_ids,
                    "completed_at": None,
                },
                on_conflict="firebase_uid,set_date",
            )
            .execute()
        )
        row = {
            "question_ids": question_ids, "revision_ids": revision_ids,
            "commission": commission, "completed_at": None,
        }
    else:
        rows_by_id = _fetch_rows_by_ids([str(q) for q in row.get("question_ids") or []])

    question_ids = [str(q) for q in row.get("question_ids") or []]
    revision = {str(q) for q in row.get("revision_ids") or []}
    questions = [
        {**_strip_answers(rows_by_id[qid]), "is_revision": qid in revision}
        for qid in question_ids
        if qid in rows_by_id
    ]
    answered_ids = [qid for qid in question_ids if qid in answered]
    return {
        "date": today.isoformat(),
        "commission": row.get("commission") or commission,
        "size": len(questions),
        "questions": questions,
        "answered_ids": answered_ids,
        "completed": bool(row.get("completed_at")) or (bool(questions) and len(answered_ids) >= len(questions)),
        "streak": _current_streak(key, today),
    }


@router.post("/daily/complete")
def complete_daily(user: dict = Depends(get_current_user)):
    key = _stats_key(user)
    today = ist_today()
    row = _today_row(key, today)
    if not row:
        raise HTTPException(404, "There is no Daily 10 for today yet.")
    question_ids = [str(q) for q in row.get("question_ids") or []]
    answered = _answered_today(key, question_ids, today)
    remaining = [qid for qid in question_ids if qid not in answered]
    if remaining:
        return {"completed": False, "remaining": len(remaining), "streak": _current_streak(key, today)}
    if not row.get("completed_at"):
        supabase.table("daily_sets").update(
            {"completed_at": datetime.now(timezone.utc).isoformat()}
        ).eq("id", row["id"]).execute()
    return {"completed": True, "remaining": 0, "streak": _current_streak(key, today)}
