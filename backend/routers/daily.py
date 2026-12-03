"""Daily 10: one fixed practice set per student per Indian calendar day.

GET  /daily/today?commission=APPSC   builds today's set once (or returns the saved
                                      one), the same on every device until IST midnight.
POST /daily/complete                  marks today's set done once every question in
                                      it has an answer recorded today, and returns the
                                      student's subject results and weakest subject.

A set covers the core General Studies subjects only (SUBJECT_PLAN: Polity, History,
Economy, Geography, Science & Technology, Environment), never aptitude, reasoning,
language or old current affairs. Every question must pass `is_clean_daily_question`:
a verified answer, a ready explanation, four filled and distinct options, no image,
no review or issue flag, and no "1 and 2 only" style options whose statements are
missing from the question. Up to MAX_REVISION slots go to clean questions the
student recently got wrong and has not since answered correctly. Free students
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
import time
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
SUBJECT_COUNT_TTL_S = 3600
INSIGHT_LOOKBACK_DAYS = 90
INSIGHT_HISTORY_MIN = 15      # answers on the board before history outranks today's set
WEAK_SUBJECT_MIN = 3          # answers in a subject before it can be called weak
# Core General Studies subjects and how many of the 10 each gets. Aptitude,
# reasoning, language and old current affairs are left out on purpose.
SUBJECT_PLAN: list[tuple[str, int]] = [
    ("Polity", 2), ("History", 2), ("Economy", 2), ("Geography", 2),
    ("Science & Technology", 1), ("Environment", 1),
]
CORE_SUBJECTS = [name for name, _ in SUBJECT_PLAN]
_ANSWER_FIELDS = {"correct_answer", "correct_answers"}
_INTERNAL_FIELDS = {
    "answer_status", "structural_status", "primary_issue_code", "needs_review",
    "review_required", "flag_count", "public_visibility", "explanation_status",
}
_VISIBLE = {None, "", "visible", "true"}
_COMMISSION_RE = re.compile(r"^[A-Z]{2,12}$")
_QUESTION_COLUMNS = [
    "id", "question_text", "option_a", "option_b", "option_c", "option_d",
    "correct_answer", "correct_answers", "answer_status", "subject", "topic", "subtopic",
    "difficulty", "exam_name", "exam_year", "has_image", "image_url", "paper_id",
    "practice_ready", "pattern_tag", "trap_tag", "skill_tag", "question_style",
    "pattern_confidence", "pattern_reason", "solve_hint", "passage",
    "structural_status", "primary_issue_code", "needs_review", "review_required",
    "flag_count", "public_visibility", "explanation_status",
]
# Options that only point at numbered statements or list items ("1 and 2 only",
# "A-3, B-4, C-1, D-2"). Such a question is incomplete when those items are missing.
_REFERENCE_WORDS = re.compile(r"\b(only|both|all|none|neither|of|the|above|and|statements?|pairs?|correct)\b", re.I)
_REFERENCE_TOKEN = re.compile(r"^(?:[1-9]|[ivx]{1,4}|[IVX]{1,4}|[A-Ea-e])$")
_MATCH_CODE = re.compile(r"^\s*\(?[A-Ea-e]\)?\s*[-–:→]\s*\(?(?:[1-9]|[ivx]{1,4}|[IVX]{1,4})\b")
# "1. ...", "1.Text", "(ii) ...", "A) ..." at the start of a line or after a space.
_LISTED_ITEM = re.compile(
    r"(?:^|\s)(?:\(?(?:[1-9]|[ivx]{1,4}|[IVX]{1,4}|[A-Ea-e])[.)]|\((?:[1-9]|[ivx]{1,4}|[IVX]{1,4}|[A-Ea-e])\))(?=\s|$|[A-Za-z])"
)
_subject_count_cache: dict[tuple[str, str], tuple[float, int]] = {}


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
    return {k: v for k, v in row.items() if k not in _ANSWER_FIELDS and k not in _INTERNAL_FIELDS}


def _is_reference_option(text: str) -> bool:
    value = str(text or "").strip()
    if not value:
        return False
    if _MATCH_CODE.match(value):
        return True
    stripped = _REFERENCE_WORDS.sub(" ", value)
    tokens = [t for t in re.split(r"[\s,&/()]+", stripped) if t]
    if not tokens or not all(_REFERENCE_TOKEN.match(t) for t in tokens):
        return False
    # A lone number ("5") is a real answer to "how many"; "1 only" or "1, 2" points at items.
    return len(tokens) >= 2 or stripped != value


def _has_listed_items(text: str) -> bool:
    if "__MATCH__" in text:  # structured match-the-following columns
        return True
    return len(_LISTED_ITEM.findall(text)) >= 2


def is_clean_daily_question(row: dict) -> bool:
    """True when a question is safe to put in front of a student as a daily question.

    Only verified answers with a ready explanation, four filled and distinct options,
    no image, no review/issue flags and a complete question text pass. The checks are
    deliberately strict: a daily question is the product's first impression.
    """
    if str(row.get("subject") or "") not in CORE_SUBJECTS:
        return False
    if str(row.get("answer_status") or "").lower() != "verified":
        return False
    if "structural_status" in row and str(row.get("structural_status") or "").lower() != "valid":
        return False
    if "explanation_status" in row and str(row.get("explanation_status") or "").lower() != "generated":
        return False
    if row.get("primary_issue_code") or row.get("needs_review") or row.get("review_required"):
        return False
    if int(row.get("flag_count") or 0) > 0:
        return False
    if row.get("public_visibility") not in _VISIBLE:
        return False
    if row.get("has_image") or row.get("image_url") or str(row.get("passage") or "").strip():
        return False
    text = str(row.get("question_text") or "").strip()
    if len(text) < 25:
        return False
    options = [str(row.get(f"option_{k}") or "").strip() for k in "abcd"]
    if not all(options) or len({o.lower() for o in options}) < 4:
        return False
    if any(o.endswith((",", "-", "–")) for o in options):
        return False  # an option cut off during extraction ("1, 2,")
    if sum(_is_reference_option(o) for o in options) >= 2 and not _has_listed_items(text):
        return False  # "1 and 2 only" options with the statements missing
    return True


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
    if not is_clean_daily_question(row):
        return None
    if not _row_matches_selected_papers(row, publishable):
        return None
    return _sanitize_public_question_row(row)


def _fetch_rows_by_ids(question_ids: list[str], clean_only: bool = False) -> dict[str, dict]:
    if not question_ids:
        return {}
    supported = _question_supported_columns()
    select_clause = _question_select_clause(_QUESTION_COLUMNS, supported)
    res = supabase.table("questions").select(select_clause).in_("id", question_ids).execute()
    out: dict[str, dict] = {}
    for row in res.data or []:
        if clean_only and not is_clean_daily_question(row):
            continue
        sanitized = _sanitize_public_question_row(row)
        if sanitized is not None:
            out[str(row["id"])] = sanitized
    return out


def _pick_revision_ids(key: str, commission: str) -> list[str]:
    """Recent wrong answers in core subjects that the student has not since got right."""
    since = (datetime.now(timezone.utc) - timedelta(days=REVISION_LOOKBACK_DAYS)).isoformat()
    wrong = (
        supabase.table("user_attempts")
        .select("question_id, attempted_at")
        .eq("firebase_uid", key)
        .eq("is_correct", False)
        .ilike("exam_name", f"{commission}%")
        .in_("subject", CORE_SUBJECTS)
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
    return pending


def _clean_subject_query(query, supported: set[str], commission: str, subject: str):
    """Narrow a questions query to clean rows of one subject on one board."""
    query = _apply_public_question_filter(query, supported).ilike("exam_name", f"{commission}%").eq("subject", subject)
    if "answer_status" in supported:
        query = query.eq("answer_status", "verified")
    if "structural_status" in supported:
        query = query.eq("structural_status", "valid")
    if "explanation_status" in supported:
        query = query.eq("explanation_status", "generated")
    if "primary_issue_code" in supported:
        query = query.is_("primary_issue_code", "null")
    return query


def _subject_pool_size(commission: str, subject: str, supported: set[str]) -> int:
    cache_key = (commission, subject)
    cached = _subject_count_cache.get(cache_key)
    if cached and time.time() - cached[0] < SUBJECT_COUNT_TTL_S:
        return cached[1]
    total = (
        _clean_subject_query(supabase.table("questions").select("id", count="exact"), supported, commission, subject)
        .limit(1)
        .execute()
        .count
        or 0
    )
    _subject_count_cache[cache_key] = (time.time(), total)
    return total


def _pick_subject_rows(commission: str, subject: str, need: int, exclude: set[str]) -> list[dict]:
    """Random clean questions of one subject, read from a few random windows."""
    if need <= 0:
        return []
    supported = _question_supported_columns()
    total = _subject_pool_size(commission, subject, supported)
    if total == 0:
        return []
    publishable = _publishable_paper_ids(supported)
    select_clause = _question_select_clause(_QUESTION_COLUMNS, supported)
    picked: list[dict] = []
    seen = set(exclude)
    for _ in range(MAX_WINDOWS):
        if len(picked) >= need:
            break
        offset = random.randrange(max(total - WINDOW_SIZE, 0) + 1)
        rows = (
            _clean_subject_query(supabase.table("questions").select(select_clause), supported, commission, subject)
            .order("id")
            .range(offset, offset + WINDOW_SIZE - 1)
            .execute()
        ).data or []
        random.shuffle(rows)
        for row in rows:
            qid = str(row.get("id") or "")
            if not qid or qid in seen or row.get("subject") != subject:
                continue
            usable = _usable(row, publishable)
            if usable is None:
                continue
            picked.append(usable)
            seen.add(qid)
            if len(picked) >= need:
                break
        if total <= WINDOW_SIZE:
            break  # one window already covered the whole pool
    return picked


def _fill_by_subject(commission: str, quotas: dict[str, int], exclude: set[str]) -> list[dict]:
    """Fill each subject's quota; a subject that runs short hands its slots on."""
    picked: list[dict] = []
    seen = set(exclude)
    carry = 0
    for subject in CORE_SUBJECTS:
        need = quotas.get(subject, 0) + carry
        rows = _pick_subject_rows(commission, subject, need, seen) if need > 0 else []
        picked.extend(rows)
        seen.update(str(r["id"]) for r in rows)
        carry = need - len(rows)
    if carry > 0:
        # Late shortfall: try the subjects again, biggest share first.
        for subject, _ in sorted(SUBJECT_PLAN, key=lambda item: -item[1]):
            if carry <= 0:
                break
            rows = _pick_subject_rows(commission, subject, carry, seen)
            picked.extend(rows)
            seen.update(str(r["id"]) for r in rows)
            carry -= len(rows)
    return picked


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
    quotas = dict(SUBJECT_PLAN)
    candidates = _pick_revision_ids(key, commission)
    candidate_rows = _fetch_rows_by_ids(candidates, clean_only=True)
    revision_ids: list[str] = []
    for qid in candidates:
        row = candidate_rows.get(qid)
        subject = str((row or {}).get("subject") or "")
        if row is None or quotas.get(subject, 0) <= 0 or len(revision_ids) >= MAX_REVISION:
            continue
        revision_ids.append(qid)
        quotas[subject] -= 1  # a revision question takes one of its subject's slots

    exclude = _recently_attempted(key) | set(revision_ids)
    new_rows = _fill_by_subject(commission, quotas, exclude)
    missing = sum(quotas.values()) - len(new_rows)
    if missing > 0:
        # A student who has practised most of a small board: allow repeats rather
        # than serve a short set. Quality rules still apply.
        more = _fill_by_subject(
            commission,
            {name: count for name, count in SUBJECT_PLAN},
            set(revision_ids) | {str(r["id"]) for r in new_rows},
        )
        new_rows.extend(more[:missing])

    rows_by_id = {qid: candidate_rows[qid] for qid in revision_ids}
    rows_by_id.update({str(r["id"]): r for r in new_rows})
    random.shuffle(new_rows)
    question_ids = _interleave([str(r["id"]) for r in new_rows], revision_ids)
    return question_ids, revision_ids, rows_by_id


def _set_needs_rebuild(row: dict, rows_by_id: dict[str, dict]) -> bool:
    """True when a saved set holds a question that no longer meets the daily rules."""
    ids = [str(q) for q in row.get("question_ids") or []]
    return not ids or any(qid not in rows_by_id for qid in ids)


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
    rows_by_id: dict[str, dict] = {}
    if row:
        saved_ids = [str(q) for q in row.get("question_ids") or []]
        answered = _answered_today(key, saved_ids, today)
        if not answered:
            # Nothing answered yet: rebuild for a different exam, or when a saved
            # question no longer meets the daily rules (e.g. a set made before them).
            rows_by_id = _fetch_rows_by_ids(saved_ids, clean_only=True)
            if row.get("commission") != commission or _set_needs_rebuild(row, rows_by_id):
                row = None
        else:
            rows_by_id = _fetch_rows_by_ids(saved_ids)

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


# ── Results insight ───────────────────────────────────────────────────────────

def summarise_subjects(attempts: list[dict]) -> list[dict]:
    """Per-subject correct/total/accuracy for core subjects, weakest first."""
    tally: dict[str, list[int]] = {}
    for a in attempts:
        subject = str(a.get("subject") or "")
        if subject not in CORE_SUBJECTS:
            continue
        entry = tally.setdefault(subject, [0, 0])
        entry[1] += 1
        if a.get("is_correct"):
            entry[0] += 1
    out = [
        {"subject": s, "correct": c, "total": t, "accuracy": round(c * 100 / t)}
        for s, (c, t) in tally.items() if t
    ]
    out.sort(key=lambda r: (r["accuracy"], -r["total"], r["subject"]))
    return out


def pick_weakest(subjects: list[dict], min_answers: int) -> Optional[dict]:
    eligible = [s for s in subjects if s["total"] >= min_answers]
    return (eligible or subjects or [None])[0]


def _board_subject_count(commission: str, subject: str) -> int:
    """How many previous-year questions on this board are in this subject (all papers)."""
    try:
        supported = _question_supported_columns()
        res = (
            _apply_public_question_filter(supabase.table("questions").select("id", count="exact"), supported)
            .ilike("exam_name", f"{commission}%")
            .eq("subject", subject)
            .limit(1)
            .execute()
        )
        return int(res.count or 0)
    except Exception as exc:
        print(f"WARN daily bank count failed: {exc}")
        return 0


def build_insight(key: str, commission: str, question_ids: list[str], today: date) -> Optional[dict]:
    """Today's subject results, the student's history on this board and the subject to work on."""
    try:
        today_rows = (
            supabase.table("user_attempts")
            .select("question_id, subject, is_correct")
            .eq("firebase_uid", key)
            .in_("question_id", question_ids)
            .gte("attempted_at", _ist_day_start_utc(today).isoformat())
            .execute()
        ).data or []
        first: dict[str, dict] = {}
        for r in today_rows:
            first.setdefault(str(r.get("question_id")), r)
        today_subjects = summarise_subjects(list(first.values()))

        since = (datetime.now(timezone.utc) - timedelta(days=INSIGHT_LOOKBACK_DAYS)).isoformat()
        history_rows = (
            supabase.table("user_attempts")
            .select("subject, is_correct")
            .eq("firebase_uid", key)
            .ilike("exam_name", f"{commission}%")
            .in_("subject", CORE_SUBJECTS)
            .gte("attempted_at", since)
            .order("attempted_at", desc=True)
            .limit(RECENT_ATTEMPTS_LIMIT)
            .execute()
        ).data or []
        history_subjects = summarise_subjects(history_rows)
        history_total = sum(s["total"] for s in history_subjects)
        use_history = history_total >= INSIGHT_HISTORY_MIN
        basis = "history" if use_history else "today"
        subjects = history_subjects if use_history else today_subjects
        weakest = pick_weakest(subjects, WEAK_SUBJECT_MIN if use_history else 1)
        return {
            "commission": commission,
            "basis": basis,
            "answered_total": history_total if use_history else sum(s["total"] for s in today_subjects),
            "today": today_subjects,
            "subjects": subjects,
            "weakest": weakest,
            "weakest_bank_count": _board_subject_count(commission, weakest["subject"]) if weakest else 0,
        }
    except Exception as exc:  # the insight is extra; completing the set must not fail on it
        print(f"WARN daily insight failed: {exc}")
        return None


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
        return {"completed": False, "remaining": len(remaining), "streak": _current_streak(key, today), "insight": None}
    if not row.get("completed_at"):
        supabase.table("daily_sets").update(
            {"completed_at": datetime.now(timezone.utc).isoformat()}
        ).eq("id", row["id"]).execute()
    return {
        "completed": True,
        "remaining": 0,
        "streak": _current_streak(key, today),
        "insight": build_insight(key, str(row.get("commission") or ""), question_ids, today),
    }
