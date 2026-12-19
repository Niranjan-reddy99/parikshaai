"""Test Series: free ranked open mocks with results at a fixed time (plan: docs/test-series-plan.md).

Students
  GET  /test-series                      tests to show (upcoming, live, past), with the caller's status;
                                         ?series=appsc-group-1 keeps one series
  GET  /test-series/mine                 every test the caller took, with score and rank once published
  GET  /test-series/{slug}               one test: details, registered count, the caller's status
  POST /test-series/{slug}/register      register (idempotent; also done by /start for late joiners)
  POST /test-series/{slug}/start         start or resume: the paper WITHOUT answers, the server deadline.
                                         After results, a student who did not take it gets an
                                         unranked practice attempt (scored on the fly in /result).
  POST /test-series/{slug}/save          autosave answers (the app calls it every couple of minutes)
  POST /test-series/{slug}/submit        final submit (idempotent)
  GET  /test-series/{slug}/result        own score, rank, subject marks and the full review (after publish)
  GET  /test-series/{slug}/leaderboard   top 100 and the caller's row (after publish)

Cron (pg_cron, X-Cron-Key)
  POST /test-series/run                  reminds registered students (the day before and ~30 min before),
                                         scores tests whose last deadline has passed; publishes at results_at

Owner (admin app)
  POST /admin/test-series                       create or update a test
  GET  /admin/test-series                       all tests, drafts included
  GET  /admin/test-series/{slug}                one test with the full paper and answers
  PUT  /admin/test-series/{slug}/questions      replace the paper (draft only)
  POST /admin/test-series/{slug}/fill           pick a draft paper from verified bank questions
  POST /admin/test-series/{slug}/lock           check the paper and open it to students
  POST /admin/test-series/{slug}/unlock         back to draft (only while nobody has started)

Rules that matter
  * Correct answers and explanations never leave the server before the results are published.
  * Scores are computed here, never taken from the phone.
  * A student may start between start_opens_at and start_closes_at and gets the full
    duration from their own start. Reading and answering happen on the phone; the server
    only sees start, an autosave every few minutes, and submit.
  * Question order is shuffled per student (seeded, so a resume shows the same order).
    Options are not shuffled, because explanations refer to options by letter.
  * Ranking: higher score, then fewer wrong answers, then less time. Equal on all three
    shares a rank.
"""
from __future__ import annotations

import bisect
import concurrent.futures as _cf
import math
import random
import re
import threading
import time
from datetime import datetime, timedelta, timezone
from typing import Any, Optional
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Body, Depends, Header, HTTPException
from pydantic import BaseModel, Field

from auth import _resolve_uid_pair, get_current_user, optional_user, verify_admin
from config import supabase

router = APIRouter()

EVENTS = "test_series_events"
QUESTIONS = "test_series_questions"
REGISTRATIONS = "test_series_registrations"
ATTEMPTS = "test_series_attempts"
RESULTS = "test_series_results"

LETTERS = ("A", "B", "C", "D", "E")
SUBMIT_GRACE = timedelta(minutes=2)     # a submit sent just before the deadline may arrive late
BOARD_SIZE = 100
EVENT_CACHE_S = 30
PAPER_CACHE_S = 600                     # a locked paper never changes; admin edits clear the cache
BOARD_CACHE_S = 60
MAX_QUESTIONS = 300
PAGE = 1000
RESERVED_SLUGS = {"mine", "run"}
_SLUG_RE = re.compile(r"^[a-z0-9][a-z0-9-]{2,79}$")
_SERIES_RE = re.compile(r"^[a-z0-9-]{0,60}$")

_EVENT_PUBLIC_FIELDS = (
    "id, slug, series, title, exam_name, description, start_opens_at, start_closes_at, duration_minutes, "
    "results_at, marking, status, question_count, pdf_url, pdf_url_te, published_at"
)

_RUN_FIELDS = _EVENT_PUBLIC_FIELDS + ", reminded_day_at, reminded_soon_at"

IST = ZoneInfo("Asia/Kolkata")
REMIND_DAY_BEFORE = timedelta(hours=26)   # the "tomorrow" reminder goes out in this window...
REMIND_DAY_MIN = timedelta(hours=3)       # ...but not this close to the start (the "soon" one covers that)
REMIND_SOON = timedelta(minutes=35)
DISTRICT_CACHE_S = 300
ROLL_PREFIX = {"appsc-group-1": "G1", "appsc-group-2": "G2"}

_cache_lock = threading.Lock()
_event_cache: dict[str, tuple[float, Optional[dict]]] = {}
_paper_cache: dict[str, tuple[float, list[dict]]] = {}
_board_cache: dict[str, tuple[float, list[dict]]] = {}
_district_cache: dict[str, tuple[float, dict[str, list[int]]]] = {}


# ── Request bodies ───────────────────────────────────────────────────────────

class RegisterRequest(BaseModel):
    district: str = Field("", max_length=60)
    medium: str = Field("en", pattern="^(en|te)$")
    show_on_leaderboard: bool = True


class SaveRequest(BaseModel):
    answers: dict[str, str] = Field(default_factory=dict)
    marked: list[str] = Field(default_factory=list, max_length=MAX_QUESTIONS)
    tab_switches: int = Field(0, ge=0, le=10000)


class EventIn(BaseModel):
    slug: str = Field(..., min_length=3, max_length=80)
    series: str = Field("", max_length=60)
    title: str = Field(..., min_length=3, max_length=160)
    exam_name: str = Field(..., min_length=2, max_length=160)
    description: str = Field("", max_length=4000)
    start_opens_at: datetime
    start_closes_at: datetime
    duration_minutes: int = Field(..., ge=5, le=300)
    results_at: datetime
    marking_correct: float = Field(1, gt=0, le=10)
    marking_wrong: float = Field(0, ge=0, le=10)
    pdf_url: Optional[str] = Field(None, max_length=1000)
    pdf_url_te: Optional[str] = Field(None, max_length=1000)


class PaperQuestionIn(BaseModel):
    """Either a bank question (question_id) or a new question written in full."""
    question_id: Optional[str] = None
    question_text: Optional[str] = Field(None, max_length=8000)
    passage: Optional[str] = Field(None, max_length=8000)
    options: Optional[dict[str, str]] = None
    correct_answer: Optional[str] = Field(None, max_length=1)
    subject: Optional[str] = Field(None, max_length=120)
    topic: Optional[str] = Field(None, max_length=200)
    explanation: Optional[str] = Field(None, max_length=12000)
    explanation_te: Optional[str] = Field(None, max_length=12000)
    image_url: Optional[str] = Field(None, max_length=1000)


class PaperIn(BaseModel):
    questions: list[PaperQuestionIn] = Field(..., min_length=1, max_length=MAX_QUESTIONS)


class FillIn(BaseModel):
    """Pick a paper from verified bank questions of these exams."""
    exam_names: list[str] = Field(..., min_length=1, max_length=20)
    count: int = Field(..., ge=1, le=MAX_QUESTIONS)
    skip_used: bool = True          # leave out questions already used in another test
    seed: Optional[int] = None      # same seed, same pick (to rebuild the same paper)


# ── Pure helpers (unit-tested) ───────────────────────────────────────────────

def _now() -> datetime:
    return datetime.now(timezone.utc)


def parse_ts(value: Any) -> Optional[datetime]:
    if value is None or value == "":
        return None
    if isinstance(value, datetime):
        return value if value.tzinfo else value.replace(tzinfo=timezone.utc)
    try:
        parsed = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return None
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)


def iso(value: Optional[datetime]) -> Optional[str]:
    return value.astimezone(timezone.utc).isoformat() if value else None


def last_deadline(event: dict) -> datetime:
    """The latest moment any student can still be writing this test."""
    return parse_ts(event["start_closes_at"]) + timedelta(minutes=int(event["duration_minutes"]))


def phase(event: dict, now: datetime) -> str:
    """Where a test stands for students.

    draft             not visible to students
    upcoming          registration open, cannot start yet
    live              may start now
    closed            no new starts; scoring and results pending
    results           results published
    """
    status = event.get("status")
    if status == "draft":
        return "draft"
    if status == "published":
        return "results"
    if now < parse_ts(event["start_opens_at"]):
        return "upcoming"
    if now <= parse_ts(event["start_closes_at"]):
        return "live"
    return "closed"


def marking_of(event: dict) -> tuple[float, float]:
    marking = event.get("marking") or {}
    try:
        correct = float(marking.get("correct", 1))
        wrong = float(marking.get("wrong", 0))
    except (TypeError, ValueError):
        return 1.0, 0.0
    return correct, abs(wrong)


def question_order(question_ids: list[str], seed: int) -> list[str]:
    order = list(question_ids)
    random.Random(seed).shuffle(order)
    return order


def option_letters(options: Any) -> list[str]:
    if not isinstance(options, dict):
        return []
    return [k for k in LETTERS if str(options.get(k) or "").strip()]


def clean_answers(raw: dict[str, Any], paper: list[dict]) -> dict[str, str]:
    """Only answers to questions in this paper, with a letter that question has."""
    allowed = {str(q["id"]): set(option_letters(q.get("options"))) for q in paper}
    out: dict[str, str] = {}
    for qid, letter in (raw or {}).items():
        key = str(qid)
        value = str(letter or "").strip().upper()
        if key in allowed and value in allowed[key]:
            out[key] = value
    return out


def clean_marked(raw: list[Any], paper: list[dict]) -> list[str]:
    ids = {str(q["id"]) for q in paper}
    seen: list[str] = []
    for qid in raw or []:
        key = str(qid)
        if key in ids and key not in seen:
            seen.append(key)
    return seen


def round_score(value: float) -> float:
    return round(value + 0.0, 2)


def score_attempt(answers: dict[str, str], paper: list[dict], marking: tuple[float, float]) -> dict:
    """Marks for one attempt, overall and per subject."""
    plus, minus = marking
    correct = wrong = 0
    subjects: dict[str, dict] = {}
    for q in paper:
        subject = str(q.get("subject") or "General")
        bucket = subjects.setdefault(subject, {"total": 0, "correct": 0, "wrong": 0, "score": 0.0})
        bucket["total"] += 1
        given = answers.get(str(q["id"]))
        if not given:
            continue
        if given == q.get("correct_answer"):
            correct += 1
            bucket["correct"] += 1
            bucket["score"] += plus
        else:
            wrong += 1
            bucket["wrong"] += 1
            bucket["score"] -= minus
    for bucket in subjects.values():
        bucket["score"] = round_score(bucket["score"])
    return {
        "score": round_score(correct * plus - wrong * minus),
        "correct": correct,
        "wrong": wrong,
        "unattempted": len(paper) - correct - wrong,
        "subject_scores": subjects,
    }


def time_taken_s(attempt: dict) -> int:
    started = parse_ts(attempt.get("started_at"))
    deadline = parse_ts(attempt.get("deadline_at"))
    ended = parse_ts(attempt.get("submitted_at")) or deadline
    if not started or not ended:
        return 0
    if deadline and ended > deadline:
        ended = deadline
    return max(0, int((ended - started).total_seconds()))


def rank_results(rows: list[dict]) -> list[dict]:
    """Adds rank and percentile. Rows need score, wrong, time_taken_s.

    Percentile = share of the other students with a strictly lower score.
    """
    def key(r: dict) -> tuple:
        return (-float(r["score"]), int(r["wrong"]), int(r["time_taken_s"]))

    ordered = sorted(rows, key=key)
    n = len(ordered)
    scores = sorted(float(r["score"]) for r in ordered)
    out: list[dict] = []
    for i, r in enumerate(ordered):
        rank = i + 1 if i == 0 or key(r) != key(ordered[i - 1]) else out[-1]["rank"]
        lower = _count_lower(scores, float(r["score"]))
        percentile = round(100 * lower / (n - 1), 2) if n > 1 else 100.0
        out.append({**r, "rank": rank, "percentile": percentile})
    return out


def _count_lower(sorted_scores: list[float], value: float) -> int:
    lo, hi = 0, len(sorted_scores)
    while lo < hi:
        mid = (lo + hi) // 2
        if sorted_scores[mid] < value:
            lo = mid + 1
        else:
            hi = mid
    return lo


def pick_balanced(pool: list[dict], count: int, seed: int) -> list[dict]:
    """Up to `count` questions, each subject getting its share of the pool (largest remainder),
    random inside a subject, returned grouped by subject in the pool's subject order."""
    if count <= 0 or not pool:
        return []
    count = min(count, len(pool))
    rng = random.Random(seed)
    by_subject: dict[str, list[dict]] = {}
    for q in pool:
        by_subject.setdefault(str(q.get("subject") or "General"), []).append(q)
    total = len(pool)
    shares = {s: count * len(qs) / total for s, qs in by_subject.items()}
    take = {s: int(math.floor(v)) for s, v in shares.items()}
    left = count - sum(take.values())
    for s in sorted(shares, key=lambda k: (-(shares[k] - take[k]), k))[:left]:
        take[s] += 1
    out: list[dict] = []
    for s, qs in by_subject.items():
        chosen = list(qs)
        rng.shuffle(chosen)
        out.extend(chosen[:take[s]])
    return out


def practice_result(answers: dict[str, str], paper: list[dict], marking: tuple[float, float],
                    attempt: dict) -> dict:
    """Score for an unranked practice attempt (no rank or percentile)."""
    marks = score_attempt(clean_answers(answers, paper), paper, marking)
    return {**marks, "time_taken_s": time_taken_s(attempt), "rank": None, "percentile": None}


def public_question(q: dict, number: int) -> dict:
    """A question as the phone sees it during the test: no answer, no explanation."""
    return {
        "id": str(q["id"]),
        "number": number,
        "question": q.get("question_text") or "",
        "passage": q.get("passage") or None,
        "options": {k: q["options"][k] for k in option_letters(q.get("options"))},
        "subject": q.get("subject") or "General",
        "image_url": q.get("image_url") or None,
    }


def paper_problems(paper: list[dict]) -> list[str]:
    """Why a paper cannot be opened to students (empty list = fine)."""
    problems: list[str] = []
    if not paper:
        return ["The paper has no questions."]
    for q in paper:
        n = q.get("position")
        letters = option_letters(q.get("options"))
        if len(str(q.get("question_text") or "").strip()) < 10:
            problems.append(f"Q{n}: question text is missing or too short.")
        if len(letters) < 4:
            problems.append(f"Q{n}: fewer than 4 options.")
        if q.get("correct_answer") not in letters:
            problems.append(f"Q{n}: correct answer is not one of its options.")
        if not str(q.get("subject") or "").strip():
            problems.append(f"Q{n}: subject is missing.")
    return problems


def paper_warnings(paper: list[dict]) -> list[str]:
    missing = [str(q.get("position")) for q in paper if not str(q.get("explanation") or "").strip()]
    if missing:
        return [f"No explanation yet for Q{', Q'.join(missing[:30])}{' ...' if len(missing) > 30 else ''}."]
    return []


def roll_no(series: Optional[str], registration_id: Any) -> Optional[str]:
    """Hall-ticket number from the registration row: 'G2-00427'. None without an id."""
    try:
        number = int(registration_id)
    except (TypeError, ValueError):
        return None
    return f"{ROLL_PREFIX.get(series or '', 'TS')}-{number:05d}"


def district_key(text: Optional[str]) -> str:
    """'  Guntur ' and 'guntur' are the same district."""
    return re.sub(r"\s+", " ", str(text or "")).strip().lower()


def district_ranks(registrations: list[dict], results: list[dict]) -> dict[str, list[int]]:
    """district -> sorted state ranks of the students from that district who were ranked."""
    where = {r["firebase_uid"]: district_key(r.get("district")) for r in registrations}
    out: dict[str, list[int]] = {}
    for r in results:
        key = where.get(r["firebase_uid"], "")
        if key:
            out.setdefault(key, []).append(int(r["rank"]))
    for ranks in out.values():
        ranks.sort()
    return out


def district_standing(ranks: list[int], my_rank: int) -> dict:
    """Rank inside the district: 1 + students from the district ranked strictly above."""
    return {"rank": bisect.bisect_left(ranks, my_rank) + 1, "students": len(ranks)}


def reminder_due(event: dict, now: datetime) -> Optional[str]:
    """'day' (the day before), 'soon' (about 30 minutes before, or while the window is open) or None."""
    if event.get("status") != "locked":
        return None
    opens = parse_ts(event.get("start_opens_at"))
    closes = parse_ts(event.get("start_closes_at"))
    if opens is None or closes is None or now >= closes:
        return None
    if not event.get("reminded_soon_at") and now >= opens - REMIND_SOON:
        return "soon"
    if not event.get("reminded_day_at") and REMIND_DAY_MIN < opens - now <= REMIND_DAY_BEFORE:
        return "day"
    return None


def _ist_time(when: datetime) -> str:
    return when.astimezone(IST).strftime("%I:%M %p").lstrip("0")


def reminder_message(event: dict, kind: str, now: datetime) -> dict:
    title = str(event.get("title") or "Test Series")[:60]
    opens = parse_ts(event.get("start_opens_at")) or now
    closes = parse_ts(event.get("start_closes_at")) or opens
    if kind == "day":
        day = opens.astimezone(IST).date()
        today = now.astimezone(IST).date()
        when = "Today" if day == today else "Tomorrow" if (day - today).days == 1 else opens.astimezone(IST).strftime("%A")
        head = f"{when}: {title}"
        body = (f"Opens at {_ist_time(opens)}. Start any time till {_ist_time(closes)}. "
                "Keep your phone charged and the full time free.")
    elif now >= opens:
        head = f"Open now: {title}"
        body = f"Start any time till {_ist_time(closes)}. You get the full time from when you start."
    else:
        head = f"Starts at {_ist_time(opens)}: {title}"
        body = f"Opens in about {max(1, round((opens - now).total_seconds() / 60))} minutes. Start any time till {_ist_time(closes)}."
    return {"title": head[:120], "body": body[:200], "url": f"/test-series/{event.get('slug')}",
            "tag": f"test-series-{event.get('slug')}-{kind}"}


def short_name(full: str) -> str:
    """'Ravi Kumar Reddy' -> 'Ravi R.'; an email-ish or empty name -> 'Aspirant'."""
    parts = [p for p in re.split(r"\s+", (full or "").strip()) if p]
    if not parts or "@" in parts[0]:
        return "Aspirant"
    first = parts[0][:18]
    first = first[:1].upper() + first[1:]
    if len(parts) == 1:
        return first
    return f"{first} {parts[-1][:1].upper()}."


def board_name(reg: Optional[dict], position: int) -> str:
    if not reg or reg.get("show_on_leaderboard") is False:
        return f"Aspirant #{position}"
    name = reg.get("display_name") or "Aspirant"
    district = str(reg.get("district") or "").strip()
    return f"{name}, {district}" if district else name


def event_public(event: dict, now: datetime) -> dict:
    out = {k: event.get(k) for k in (
        "slug", "series", "title", "exam_name", "description", "start_opens_at", "start_closes_at",
        "duration_minutes", "results_at", "question_count",
    )}
    plus, minus = marking_of(event)
    out["marking"] = {"correct": plus, "wrong": minus}
    out["phase"] = phase(event, now)
    out["ends_by"] = iso(last_deadline(event))
    published = event.get("status") == "published"
    out["pdf_url"] = event.get("pdf_url") if published else None
    out["pdf_url_te"] = event.get("pdf_url_te") if published else None
    return out


# ── Database helpers ─────────────────────────────────────────────────────────

def _student(user: dict) -> str:
    uid = str(user.get("uid") or "") if user else ""
    if not uid:
        raise HTTPException(401, "Sign in first.")
    _, firebase_uid = _resolve_uid_pair(user)
    return firebase_uid or uid


def _forget(slug: Optional[str] = None, event_id: Optional[str] = None) -> None:
    with _cache_lock:
        if slug:
            _event_cache.pop(slug, None)
        if event_id:
            _paper_cache.pop(event_id, None)
            _board_cache.pop(event_id, None)
            _district_cache.pop(event_id, None)


def _event(slug: str, *, fresh: bool = False, include_draft: bool = False) -> dict:
    now = time.monotonic()
    hit = None
    if not fresh:
        with _cache_lock:
            cached = _event_cache.get(slug)
        if cached and now - cached[0] < EVENT_CACHE_S:
            hit = cached
    if hit is None:
        rows = (
            supabase.table(EVENTS).select(_EVENT_PUBLIC_FIELDS).eq("slug", slug).eq("is_active", True)
            .limit(1).execute().data or []
        )
        row = rows[0] if rows else None
        with _cache_lock:
            _event_cache[slug] = (now, row)
        hit = (now, row)
    event = hit[1]
    if not event or (event.get("status") == "draft" and not include_draft):
        raise HTTPException(404, "Test not found.")
    return event


def _paper(event_id: str, *, fresh: bool = False) -> list[dict]:
    now = time.monotonic()
    if not fresh:
        with _cache_lock:
            cached = _paper_cache.get(event_id)
        if cached and now - cached[0] < PAPER_CACHE_S:
            return cached[1]
    rows = (
        supabase.table(QUESTIONS)
        .select("id, position, question_text, passage, options, correct_answer, subject, topic, "
                "explanation, explanation_te, image_url, source_question_id")
        .eq("event_id", event_id).order("position").limit(MAX_QUESTIONS).execute().data or []
    )
    with _cache_lock:
        _paper_cache[event_id] = (now, rows)
    return rows


def _paged(table: str, columns: str, event_id: str, **filters: Any) -> list[dict]:
    out: list[dict] = []
    offset = 0
    while True:
        query = supabase.table(table).select(columns).eq("event_id", event_id)
        for col, value in filters.items():
            query = query.eq(col, value)
        rows = query.range(offset, offset + PAGE - 1).execute().data or []
        out.extend(rows)
        if len(rows) < PAGE or offset > 50000:
            return out
        offset += PAGE


def _one(table: str, columns: str, event_id: str, firebase_uid: str) -> Optional[dict]:
    rows = (
        supabase.table(table).select(columns).eq("event_id", event_id).eq("firebase_uid", firebase_uid)
        .limit(1).execute().data or []
    )
    return rows[0] if rows else None


def _registered_count(event_id: str) -> int:
    res = (
        supabase.table(REGISTRATIONS).select("id", count="exact").eq("event_id", event_id)
        .limit(1).execute()
    )
    return int(res.count or 0)


def _is_duplicate(exc: Exception) -> bool:
    text = str(exc).lower()
    return "duplicate" in text or "23505" in text


def _register_row(event: dict, firebase_uid: str, user: dict, body: RegisterRequest) -> dict:
    return {
        "event_id": event["id"],
        "firebase_uid": firebase_uid,
        "display_name": short_name(str(user.get("name") or "")),
        "district": body.district.strip(),
        "medium": body.medium,
        "show_on_leaderboard": body.show_on_leaderboard,
    }


_ATTEMPT_FIELDS = (
    "id, event_id, firebase_uid, started_at, deadline_at, answers, marked, last_saved_at, "
    "submitted_at, status, ranked, order_seed, tab_switches"
)


def _attempt_view(attempt: dict, now: datetime) -> dict:
    return {
        "status": attempt.get("status"),
        "started_at": attempt.get("started_at"),
        "deadline_at": attempt.get("deadline_at"),
        "submitted_at": attempt.get("submitted_at"),
        "ranked": attempt.get("ranked") is not False,
        "server_now": iso(now),
    }


def _can_still_write(attempt: dict, now: datetime) -> bool:
    deadline = parse_ts(attempt.get("deadline_at"))
    return attempt.get("status") == "in_progress" and deadline is not None and now <= deadline + SUBMIT_GRACE


# ── Student routes ───────────────────────────────────────────────────────────

@router.get("/test-series")
def list_tests(series: Optional[str] = None, user: dict = Depends(optional_user)) -> dict[str, Any]:
    now = _now()
    try:
        query = (
            supabase.table(EVENTS).select(_EVENT_PUBLIC_FIELDS).eq("is_active", True)
            .neq("status", "draft")
        )
        if series and _SERIES_RE.match(series):
            query = query.eq("series", series)
        events = query.order("start_opens_at", desc=True).limit(50).execute().data or []
    except Exception as exc:
        raise HTTPException(503, "Test series unavailable right now.") from exc
    mine: dict[str, dict] = {}
    if user and user.get("uid") and events:
        firebase_uid = _student(user)
        ids = [e["id"] for e in events]
        regs = (
            supabase.table(REGISTRATIONS).select("event_id").eq("firebase_uid", firebase_uid)
            .in_("event_id", ids).execute().data or []
        )
        attempts = (
            supabase.table(ATTEMPTS).select("event_id, status, deadline_at").eq("firebase_uid", firebase_uid)
            .in_("event_id", ids).execute().data or []
        )
        for r in regs:
            mine.setdefault(r["event_id"], {})["registered"] = True
        for a in attempts:
            mine.setdefault(a["event_id"], {}).update({"attempt": a.get("status"), "deadline_at": a.get("deadline_at")})
    tests = []
    for e in events:
        item = event_public(e, now)
        me = mine.get(e["id"], {})
        item["me"] = {
            "registered": bool(me.get("registered")),
            "attempt": me.get("attempt"),
            "deadline_at": me.get("deadline_at"),
        }
        tests.append(item)
    return {"server_now": iso(now), "tests": tests}


@router.get("/test-series/mine")
def my_tests(user: dict = Depends(get_current_user)) -> dict[str, Any]:
    firebase_uid = _student(user)
    attempts = (
        supabase.table(ATTEMPTS).select("event_id, status, started_at, submitted_at, deadline_at, ranked, answers")
        .eq("firebase_uid", firebase_uid).order("started_at", desc=True).limit(200).execute().data or []
    )
    if not attempts:
        return {"tests": []}
    ids = [a["event_id"] for a in attempts]
    events = {
        e["id"]: e for e in (
            supabase.table(EVENTS).select(_EVENT_PUBLIC_FIELDS).in_("id", ids).execute().data or []
        )
    }
    results = {
        r["event_id"]: r for r in (
            supabase.table(RESULTS).select("event_id, score, rank, percentile, correct, wrong, unattempted")
            .eq("firebase_uid", firebase_uid).in_("event_id", ids).execute().data or []
        )
    }
    now = _now()
    out = []
    for a in attempts:
        e = events.get(a["event_id"])
        if not e:
            continue
        published = e.get("status") == "published"
        ranked = a.get("ranked") is not False
        r = results.get(a["event_id"]) if published and ranked else None
        if published and not ranked and a.get("status") != "in_progress":
            try:
                r = practice_result(a.get("answers") or {}, _paper(e["id"]), marking_of(e), a)
            except Exception:
                r = None
        out.append({
            **event_public(e, now),
            "attempt": a.get("status"),
            "ranked": ranked,
            "started_at": a.get("started_at"),
            "deadline_at": a.get("deadline_at"),
            "result": None if not r else {
                k: r.get(k) for k in ("score", "rank", "percentile", "correct", "wrong", "unattempted")
            },
        })
    return {"tests": out}


@router.get("/test-series/{slug}")
def test_detail(slug: str, user: dict = Depends(optional_user)) -> dict[str, Any]:
    event = _event(slug)
    now = _now()
    out = event_public(event, now)
    out["server_now"] = iso(now)
    try:
        out["registered_count"] = _registered_count(event["id"])
    except Exception:
        out["registered_count"] = None
    out["me"] = None
    if user and user.get("uid"):
        firebase_uid = _student(user)
        reg = _one(REGISTRATIONS, "id, display_name, district, medium, show_on_leaderboard", event["id"], firebase_uid)
        attempt = _one(ATTEMPTS, _ATTEMPT_FIELDS, event["id"], firebase_uid)
        if reg is not None:
            reg = {
                "name": reg.get("display_name") or "Aspirant",
                "district": reg.get("district") or "",
                "medium": reg.get("medium") or "en",
                "show_on_leaderboard": reg.get("show_on_leaderboard") is not False,
                "roll_no": roll_no(event.get("series"), reg.get("id")),
            }
        out["me"] = {
            "registered": reg is not None,
            "registration": reg,
            "attempt": _attempt_view(attempt, now) if attempt else None,
        }
    return out


@router.post("/test-series/{slug}/register")
def register(
    slug: str, body: Optional[RegisterRequest] = Body(None),
    user: dict = Depends(get_current_user),
) -> dict[str, Any]:
    body = body or RegisterRequest()
    event = _event(slug)
    if phase(event, _now()) not in ("upcoming", "live"):
        raise HTTPException(409, "Registration for this test is closed.")
    firebase_uid = _student(user)
    row = _register_row(event, firebase_uid, user, body)
    try:
        saved = supabase.table(REGISTRATIONS).upsert(row, on_conflict="event_id,firebase_uid").execute().data or []
    except Exception as exc:
        raise HTTPException(503, "Could not register right now. Please try again.") from exc
    reg_id = saved[0].get("id") if saved and isinstance(saved[0], dict) else None
    return {"registered": True, "roll_no": roll_no(event.get("series"), reg_id)}


@router.post("/test-series/{slug}/start")
def start(slug: str, user: dict = Depends(get_current_user)) -> dict[str, Any]:
    event = _event(slug)
    now = _now()
    firebase_uid = _student(user)
    attempt = _one(ATTEMPTS, _ATTEMPT_FIELDS, event["id"], firebase_uid)

    if attempt is None:
        current = phase(event, now)
        if current not in ("live", "results"):
            if current == "upcoming":
                raise HTTPException(409, "This test has not opened yet.")
            raise HTTPException(409, "The start window for this test has closed. Results come at the announced time.")
        practice = current == "results"
        if not practice and _one(REGISTRATIONS, "id", event["id"], firebase_uid) is None:
            try:
                supabase.table(REGISTRATIONS).upsert(
                    _register_row(event, firebase_uid, user, RegisterRequest()),
                    on_conflict="event_id,firebase_uid",
                ).execute()
            except Exception as exc:
                raise HTTPException(503, "Could not start the test right now. Please try again.") from exc
        row = {
            "event_id": event["id"],
            "firebase_uid": firebase_uid,
            "started_at": iso(now),
            "deadline_at": iso(now + timedelta(minutes=int(event["duration_minutes"]))),
            "order_seed": random.SystemRandom().randint(1, 2_000_000_000),
            "status": "in_progress",
            "ranked": not practice,
        }
        try:
            supabase.table(ATTEMPTS).insert(row).execute()
            attempt = {**row, "answers": {}, "marked": []}
        except Exception as exc:
            if not _is_duplicate(exc):
                raise HTTPException(503, "Could not start the test right now. Please try again.") from exc
            attempt = _one(ATTEMPTS, _ATTEMPT_FIELDS, event["id"], firebase_uid)
            if attempt is None:
                raise HTTPException(503, "Could not start the test right now. Please try again.") from exc

    if not _can_still_write(attempt, now):
        if attempt.get("status") == "in_progress":
            raise HTTPException(409, "Your time for this test is over. Results come at the announced time.")
        raise HTTPException(409, "You have already submitted this test. Results come at the announced time.")

    paper = _paper(event["id"])
    by_id = {str(q["id"]): q for q in paper}
    order = question_order(list(by_id), int(attempt["order_seed"]))
    return {
        "test": event_public(event, now),
        "attempt": _attempt_view(attempt, now),
        "answers": attempt.get("answers") or {},
        "marked": attempt.get("marked") or [],
        "questions": [public_question(by_id[qid], i + 1) for i, qid in enumerate(order)],
    }


def _load_open_attempt(slug: str, user: dict) -> tuple[dict, dict, list[dict]]:
    event = _event(slug)
    firebase_uid = _student(user)
    attempt = _one(ATTEMPTS, _ATTEMPT_FIELDS, event["id"], firebase_uid)
    if attempt is None:
        raise HTTPException(404, "You have not started this test.")
    return event, attempt, _paper(event["id"])


@router.post("/test-series/{slug}/save")
def save(slug: str, body: SaveRequest, user: dict = Depends(get_current_user)) -> dict[str, Any]:
    event, attempt, paper = _load_open_attempt(slug, user)
    now = _now()
    if not _can_still_write(attempt, now):
        return {"saved": False, "reason": "closed", "attempt": _attempt_view(attempt, now)}
    update = {
        "answers": clean_answers(body.answers, paper),
        "marked": clean_marked(body.marked, paper),
        "tab_switches": max(int(attempt.get("tab_switches") or 0), body.tab_switches),
        "last_saved_at": iso(now),
    }
    try:
        supabase.table(ATTEMPTS).update(update).eq("id", attempt["id"]).eq("status", "in_progress").execute()
    except Exception as exc:
        raise HTTPException(503, "Could not save right now. Your answers are kept on this device.") from exc
    return {"saved": True, "attempt": _attempt_view(attempt, now)}


@router.post("/test-series/{slug}/submit")
def submit(slug: str, body: SaveRequest, user: dict = Depends(get_current_user)) -> dict[str, Any]:
    event, attempt, paper = _load_open_attempt(slug, user)
    now = _now()
    if attempt.get("status") != "in_progress":
        return {"submitted": True, "already": True, "results_at": event.get("results_at")}
    deadline = parse_ts(attempt["deadline_at"])
    update: dict[str, Any] = {"status": "submitted", "submitted_at": iso(min(now, deadline))}
    if _can_still_write(attempt, now):
        update.update({
            "answers": clean_answers(body.answers, paper),
            "marked": clean_marked(body.marked, paper),
            "tab_switches": max(int(attempt.get("tab_switches") or 0), body.tab_switches),
            "last_saved_at": iso(now),
        })
    try:
        supabase.table(ATTEMPTS).update(update).eq("id", attempt["id"]).eq("status", "in_progress").execute()
    except Exception as exc:
        raise HTTPException(503, "Could not submit right now. Please try again; your answers are kept.") from exc
    return {"submitted": True, "already": False, "results_at": event.get("results_at")}


def _require_published(event: dict) -> None:
    if event.get("status") != "published":
        raise HTTPException(409, f"Results will be published at {event.get('results_at')}.")


def _board_rows(event_id: str) -> list[dict]:
    now = time.monotonic()
    with _cache_lock:
        cached = _board_cache.get(event_id)
    if cached and now - cached[0] < BOARD_CACHE_S:
        return cached[1]
    results = (
        supabase.table(RESULTS).select("firebase_uid, score, correct, wrong, time_taken_s, rank, percentile")
        .eq("event_id", event_id).order("rank").limit(BOARD_SIZE).execute().data or []
    )
    uids = [r["firebase_uid"] for r in results]
    regs = {}
    if uids:
        regs = {
            r["firebase_uid"]: r for r in (
                supabase.table(REGISTRATIONS).select("firebase_uid, display_name, district, show_on_leaderboard")
                .eq("event_id", event_id).in_("firebase_uid", uids).execute().data or []
            )
        }
    rows = []
    for i, r in enumerate(results):
        rows.append({
            "rank": r["rank"],
            "name": board_name(regs.get(r["firebase_uid"]), i + 1),
            "score": float(r["score"]),
            "correct": r["correct"],
            "wrong": r["wrong"],
            "time_taken_s": r["time_taken_s"],
            "_uid": r["firebase_uid"],
        })
    with _cache_lock:
        _board_cache[event_id] = (now, rows)
    return rows


def _district_map(event_id: str) -> dict[str, list[int]]:
    now = time.monotonic()
    with _cache_lock:
        cached = _district_cache.get(event_id)
    if cached and now - cached[0] < DISTRICT_CACHE_S:
        return cached[1]
    ranks = district_ranks(
        _paged(REGISTRATIONS, "firebase_uid, district", event_id),
        _paged(RESULTS, "firebase_uid, rank", event_id),
    )
    with _cache_lock:
        _district_cache[event_id] = (now, ranks)
    return ranks


def _my_district(event_id: str, firebase_uid: str, my_rank: Any) -> Optional[dict]:
    """{"name", "rank", "students"} inside the student's district, or None (no district, or a failure)."""
    if my_rank is None:
        return None
    try:
        reg = _one(REGISTRATIONS, "district", event_id, firebase_uid)
        name = re.sub(r"\s+", " ", str((reg or {}).get("district") or "")).strip()
        if not name:
            return None
        ranks = _district_map(event_id).get(district_key(name)) or []
        if not ranks:
            return None
        return {"name": name, **district_standing(ranks, int(my_rank))}
    except Exception as exc:
        print(f"WARN test-series district rank failed: {type(exc).__name__}: {str(exc)[:200]}")
        return None


def _stats(event_id: str) -> dict:
    rows = _paged(RESULTS, "score", event_id)
    scores = [float(r["score"]) for r in rows]
    if not scores:
        return {"students": 0, "topper_score": None, "average_score": None}
    return {
        "students": len(scores),
        "topper_score": max(scores),
        "average_score": round(sum(scores) / len(scores), 2),
    }


@router.get("/test-series/{slug}/leaderboard")
def leaderboard(slug: str, user: dict = Depends(optional_user)) -> dict[str, Any]:
    event = _event(slug)
    _require_published(event)
    rows = _board_rows(event["id"])
    me_uid = _student(user) if user and user.get("uid") else None
    me = None
    if me_uid:
        mine = _one(RESULTS, "score, rank, percentile, correct, wrong, time_taken_s", event["id"], me_uid)
        if mine:
            me = {**mine, "score": float(mine["score"])}
    top = [{k: v for k, v in r.items() if k != "_uid"} | {"is_me": r["_uid"] == me_uid} for r in rows]
    return {"test": event_public(event, _now()), "top": top, "me": me}


@router.get("/test-series/{slug}/result")
def result(slug: str, user: dict = Depends(get_current_user)) -> dict[str, Any]:
    event = _event(slug)
    _require_published(event)
    firebase_uid = _student(user)
    attempt = _one(ATTEMPTS, _ATTEMPT_FIELDS, event["id"], firebase_uid)
    if attempt is None:
        raise HTTPException(404, "You did not take this test.")
    paper = _paper(event["id"])
    answers = attempt.get("answers") or {}
    ranked = attempt.get("ranked") is not False
    if ranked:
        mine = _one(
            RESULTS, "score, correct, wrong, unattempted, time_taken_s, subject_scores, rank, percentile",
            event["id"], firebase_uid,
        )
    else:
        if _can_still_write(attempt, _now()):
            raise HTTPException(409, "Submit your practice attempt first.")
        mine = practice_result(answers, paper, marking_of(event), attempt)
    marked = set(attempt.get("marked") or [])
    review = []
    for q in paper:
        qid = str(q["id"])
        given = answers.get(qid)
        review.append({
            **public_question(q, int(q["position"])),
            "your_answer": given,
            "correct_answer": q.get("correct_answer"),
            "status": "unattempted" if not given else ("correct" if given == q.get("correct_answer") else "wrong"),
            "marked": qid in marked,
            "explanation": q.get("explanation") or "",
            "explanation_te": q.get("explanation_te") or "",
            "topic": q.get("topic") or "",
        })
    district = _my_district(event["id"], firebase_uid, mine.get("rank")) if ranked and mine else None
    return {
        "test": event_public(event, _now()),
        "result": None if not mine else {**mine, "score": float(mine["score"]), "district": district},
        "ranked": ranked and mine is not None,
        "stats": _stats(event["id"]),
        "review": review,
    }


# ── Scoring and publishing (cron) ───────────────────────────────────────────

def score_event(event: dict, now: datetime) -> int:
    """Close leftover attempts, score every ranked attempt, write results. Re-runnable."""
    event_id = event["id"]
    supabase.table(ATTEMPTS).update({"status": "auto_submitted"}).eq("event_id", event_id) \
        .eq("status", "in_progress").execute()
    paper = _paper(event_id, fresh=True)
    marking = marking_of(event)
    attempts = _paged(ATTEMPTS, _ATTEMPT_FIELDS, event_id, ranked=True)
    scored = []
    for a in attempts:
        marks = score_attempt(clean_answers(a.get("answers") or {}, paper), paper, marking)
        scored.append({"firebase_uid": a["firebase_uid"], "time_taken_s": time_taken_s(a), **marks})
    ranked = rank_results(scored)
    supabase.table(RESULTS).delete().eq("event_id", event_id).execute()
    rows = [{
        "event_id": event_id,
        "firebase_uid": r["firebase_uid"],
        "score": r["score"],
        "correct": r["correct"],
        "wrong": r["wrong"],
        "unattempted": r["unattempted"],
        "time_taken_s": r["time_taken_s"],
        "subject_scores": r["subject_scores"],
        "rank": r["rank"],
        "percentile": r["percentile"],
    } for r in ranked]
    for i in range(0, len(rows), 500):
        supabase.table(RESULTS).insert(rows[i:i + 500]).execute()
    supabase.table(EVENTS).update({"status": "scored", "scored_at": iso(now), "updated_at": iso(now)}) \
        .eq("id", event_id).eq("status", "locked").execute()
    _forget(event.get("slug"), event_id)
    return len(rows)


def result_message(event: dict) -> dict:
    return {
        "title": f"Results out: {str(event.get('title') or 'Test Series')[:60]}",
        "body": "See your rank, marks and every explanation.",
        "url": f"/test-series/{event.get('slug')}",
        "tag": f"test-series-{event.get('slug')}",
    }


def _notify_results(event: dict) -> int:
    """Push 'results out' to every student who took the test. Returns pushes sent."""
    uids = [r["firebase_uid"] for r in _paged(RESULTS, "firebase_uid", event["id"])]
    return _push_to(uids, result_message(event))


def _push_to(uids: list[str], message: dict) -> int:
    """Send one notification to these students' phones and browsers. Returns pushes sent."""
    from routers.reminders import _notifications_on, _send_push

    subs: list[dict] = []
    for i in range(0, len(uids), 200):
        subs.extend(
            supabase.table("push_subscriptions")
            .select("endpoint, p256dh, auth, daily_reminder, updates")
            .in_("firebase_uid", uids[i:i + 200]).execute().data or []
        )
    subs = [s for s in subs if _notifications_on(s)]
    if not subs:
        return 0
    with _cf.ThreadPoolExecutor(max_workers=8) as pool:
        outcomes = list(pool.map(lambda s: _send_push(s, message), subs))
    return sum(1 for o in outcomes if o == "sent")


def publish_event(event: dict, now: datetime) -> int:
    res = (
        supabase.table(EVENTS).update({"status": "published", "published_at": iso(now), "updated_at": iso(now)})
        .eq("id", event["id"]).eq("status", "scored").execute()
    )
    _forget(event.get("slug"), event["id"])
    if not (res.data or []):
        return 0          # someone else published it first
    try:
        return _notify_results(event)
    except Exception as exc:
        print(f"WARN test-series push failed for {event.get('slug')}: {str(exc)[:200]}")
        return 0


def send_reminder(event: dict, kind: str, now: datetime) -> Optional[int]:
    """Claim the reminder on the event row (so two runs never both send), then push it
    to every registered student. None when another run already claimed it."""
    column = "reminded_day_at" if kind == "day" else "reminded_soon_at"
    claimed = (
        supabase.table(EVENTS).update({column: iso(now)}).eq("id", event["id"]).is_(column, "null")
        .execute().data or []
    )
    if not claimed:
        return None
    uids = [r["firebase_uid"] for r in _paged(REGISTRATIONS, "firebase_uid", event["id"])]
    return _push_to(uids, reminder_message(event, kind, now)) if uids else 0


@router.post("/test-series/run")
def run(x_cron_key: Optional[str] = Header(None)) -> dict[str, Any]:
    from routers.reminders import _check_cron_key

    _check_cron_key(x_cron_key)
    now = _now()
    events = (
        supabase.table(EVENTS).select(_RUN_FIELDS).eq("is_active", True)
        .in_("status", ["locked", "scored"]).execute().data or []
    )
    done: list[dict] = []
    for e in events:
        kind = reminder_due(e, now)
        if kind:
            try:
                pushes = send_reminder(e, kind, now)
                if pushes is not None:
                    done.append({"slug": e["slug"], "reminded": kind, "pushes": pushes})
            except Exception as exc:
                print(f"WARN test-series reminder {e.get('slug')}: {type(exc).__name__}: {str(exc)[:300]}")
        try:
            if e["status"] == "locked" and now >= last_deadline(e) + SUBMIT_GRACE:
                done.append({"slug": e["slug"], "scored": score_event(e, now)})
                e = {**e, "status": "scored"}
            if e["status"] == "scored" and now >= parse_ts(e["results_at"]):
                done.append({"slug": e["slug"], "published": True, "pushes": publish_event(e, now)})
        except Exception as exc:
            print(f"ERROR test-series run {e.get('slug')}: {type(exc).__name__}: {str(exc)[:300]}")
            done.append({"slug": e.get("slug"), "error": type(exc).__name__})
    return {"checked": len(events), "done": done}


# ── Owner routes ─────────────────────────────────────────────────────────────

def _admin_event(slug: str) -> dict:
    rows = supabase.table(EVENTS).select("*").eq("slug", slug).limit(1).execute().data or []
    if not rows:
        raise HTTPException(404, "Test not found.")
    return rows[0]


def event_problems(body: EventIn) -> list[str]:
    problems = []
    if not _SLUG_RE.match(body.slug) or body.slug in RESERVED_SLUGS:
        problems.append("Slug must be 3-80 lowercase letters, digits or dashes, and not 'mine' or 'run'.")
    if not _SERIES_RE.match(body.series.strip()):
        problems.append("Series must be lowercase letters, digits or dashes (e.g. appsc-group-1).")
    opens, closes, results_at = (parse_ts(body.start_opens_at), parse_ts(body.start_closes_at),
                                 parse_ts(body.results_at))
    if closes < opens:
        problems.append("Start window closes before it opens.")
    if results_at < closes + timedelta(minutes=body.duration_minutes) + SUBMIT_GRACE:
        problems.append("Results time is before the last student can finish.")
    return problems


@router.get("/admin/test-series", dependencies=[Depends(verify_admin)])
def admin_list() -> dict[str, Any]:
    rows = (
        supabase.table(EVENTS).select("*").eq("is_active", True).order("start_opens_at", desc=True)
        .limit(200).execute().data or []
    )
    return {"tests": rows}


@router.post("/admin/test-series", dependencies=[Depends(verify_admin)])
def admin_upsert(body: EventIn) -> dict[str, Any]:
    if problems := event_problems(body):
        raise HTTPException(422, {"problems": problems})
    existing = supabase.table(EVENTS).select("id, status").eq("slug", body.slug).limit(1).execute().data or []
    if existing and existing[0]["status"] == "published":
        raise HTTPException(409, "A published test cannot be changed.")
    now = _now()
    row = {
        "slug": body.slug, "series": body.series.strip(), "title": body.title.strip(), "exam_name": body.exam_name.strip(),
        "description": body.description, "start_opens_at": iso(parse_ts(body.start_opens_at)),
        "start_closes_at": iso(parse_ts(body.start_closes_at)), "duration_minutes": body.duration_minutes,
        "results_at": iso(parse_ts(body.results_at)),
        "marking": {"correct": body.marking_correct, "wrong": body.marking_wrong},
        "pdf_url": body.pdf_url, "pdf_url_te": body.pdf_url_te, "updated_at": iso(now),
    }
    saved = supabase.table(EVENTS).upsert(row, on_conflict="slug").execute().data or []
    _forget(body.slug, existing[0]["id"] if existing else None)
    return {"test": saved[0] if saved else row}


@router.get("/admin/test-series/{slug}", dependencies=[Depends(verify_admin)])
def admin_detail(slug: str) -> dict[str, Any]:
    event = _admin_event(slug)
    paper = _paper(event["id"], fresh=True)
    return {
        "test": event,
        "questions": paper,
        "problems": paper_problems(paper),
        "warnings": paper_warnings(paper),
        "registered_count": _registered_count(event["id"]),
    }


def bank_to_paper(bank: dict, explanation: str) -> dict:
    options = {k: str(bank.get(f"option_{k.lower()}") or "").strip() for k in ("A", "B", "C", "D")}
    return {
        "source_question_id": bank["id"],
        "question_text": bank.get("question_text") or "",
        "passage": bank.get("passage"),
        "options": {k: v for k, v in options.items() if v},
        "correct_answer": str(bank.get("correct_answer") or "").strip().upper()[:1],
        "subject": bank.get("canonical_subject") or bank.get("subject") or "General",
        "topic": bank.get("topic") or "",
        "explanation": explanation or "",
        "explanation_te": "",
        "image_url": bank.get("image_url"),
    }


def inline_to_paper(q: PaperQuestionIn) -> dict:
    options = {str(k).upper(): str(v).strip() for k, v in (q.options or {}).items() if str(k).upper() in LETTERS}
    return {
        "source_question_id": None,
        "question_text": (q.question_text or "").strip(),
        "passage": q.passage,
        "options": {k: options[k] for k in LETTERS if options.get(k)},
        "correct_answer": (q.correct_answer or "").strip().upper()[:1],
        "subject": (q.subject or "General").strip(),
        "topic": (q.topic or "").strip(),
        "explanation": (q.explanation or "").strip(),
        "explanation_te": (q.explanation_te or "").strip(),
        "image_url": q.image_url,
    }


@router.put("/admin/test-series/{slug}/questions", dependencies=[Depends(verify_admin)])
def admin_set_paper(slug: str, body: PaperIn) -> dict[str, Any]:
    event = _admin_event(slug)
    if event["status"] != "draft":
        raise HTTPException(409, "Unlock the test before changing its paper.")
    bank_ids = [q.question_id for q in body.questions if q.question_id]
    bank: dict[str, dict] = {}
    explanations: dict[str, str] = {}
    if bank_ids:
        for i in range(0, len(bank_ids), 100):
            chunk = bank_ids[i:i + 100]
            for row in supabase.table("questions").select(
                "id, question_text, passage, option_a, option_b, option_c, option_d, correct_answer, "
                "subject, canonical_subject, topic, image_url"
            ).in_("id", chunk).execute().data or []:
                bank[str(row["id"])] = row
            for row in supabase.table("explanations").select("question_id, explanation, created_at") \
                    .in_("question_id", chunk).order("created_at").execute().data or []:
                explanations[str(row["question_id"])] = row.get("explanation") or ""
        missing = [qid for qid in bank_ids if qid not in bank]
        if missing:
            raise HTTPException(422, {"problems": [f"Question {qid} is not in the bank." for qid in missing[:20]]})

    rows = []
    for position, q in enumerate(body.questions, start=1):
        data = bank_to_paper(bank[q.question_id], explanations.get(q.question_id, "")) if q.question_id \
            else inline_to_paper(q)
        # Owner overrides on a bank question (a better explanation, a corrected key) win.
        if q.question_id:
            for field in ("subject", "topic", "explanation", "explanation_te"):
                value = getattr(q, field)
                if value:
                    data[field] = value.strip()
            if q.correct_answer and q.correct_answer.strip():
                data["correct_answer"] = q.correct_answer.strip().upper()[:1]
        rows.append({"event_id": event["id"], "position": position, **data})

    problems = paper_problems(rows)
    supabase.table(QUESTIONS).delete().eq("event_id", event["id"]).execute()
    for i in range(0, len(rows), 100):
        supabase.table(QUESTIONS).insert(rows[i:i + 100]).execute()
    supabase.table(EVENTS).update({"question_count": len(rows), "updated_at": iso(_now())}) \
        .eq("id", event["id"]).execute()
    _forget(slug, event["id"])
    return {"saved": len(rows), "problems": problems, "warnings": paper_warnings(rows)}


_BANK_FIELDS = (
    "id, question_text, passage, option_a, option_b, option_c, option_d, correct_answer, "
    "subject, canonical_subject, topic, image_url"
)


def bank_ready(row: dict) -> bool:
    """A bank question that can go into a ranked paper as it is."""
    options = [str(row.get(f"option_{k}") or "").strip() for k in "abcd"]
    answer = str(row.get("correct_answer") or "").strip().upper()[:1]
    return (
        len(str(row.get("question_text") or "").strip()) >= 10
        and all(options)
        and answer in ("A", "B", "C", "D")
    )


def _used_bank_ids(except_event: str) -> set[str]:
    rows = (
        supabase.table(QUESTIONS).select("source_question_id, event_id")
        .neq("event_id", except_event).not_.is_("source_question_id", "null").limit(20000).execute().data or []
    )
    return {str(r["source_question_id"]) for r in rows}


@router.post("/admin/test-series/{slug}/fill", dependencies=[Depends(verify_admin)])
def admin_fill(slug: str, body: FillIn) -> dict[str, Any]:
    """Build the draft paper from verified, visible bank questions of the given exams.

    Subjects keep their share of the pool. The owner still checks the paper before locking it.
    """
    event = _admin_event(slug)
    if event["status"] != "draft":
        raise HTTPException(409, "Unlock the test before changing its paper.")
    pool: list[dict] = []
    for name in body.exam_names:
        offset = 0
        while True:
            rows = (
                supabase.table("questions").select(_BANK_FIELDS + ", exam_name, exam_year")
                .eq("exam_name", name).eq("is_active", True).eq("practice_ready", True)
                .eq("has_key", True).eq("public_visibility", "visible")
                .order("id").range(offset, offset + PAGE - 1).execute().data or []
            )
            pool.extend(rows)
            if len(rows) < PAGE:
                break
            offset += PAGE
    used = _used_bank_ids(event["id"]) if body.skip_used else set()
    candidates = []
    seen_text: set[str] = set()
    for row in pool:
        if str(row["id"]) in used or not bank_ready(row):
            continue
        text_key = re.sub(r"\W+", " ", str(row.get("question_text") or "").lower()).strip()[:160]
        if text_key in seen_text:          # the same question asked in two years
            continue
        seen_text.add(text_key)
        candidates.append({**row, "subject": row.get("canonical_subject") or row.get("subject") or "General"})
    if not candidates:
        raise HTTPException(422, {"problems": ["No verified questions found for these exams."]})
    seed = body.seed if body.seed is not None else random.SystemRandom().randint(1, 2_000_000_000)
    picked = pick_balanced(candidates, body.count, seed)
    paper = PaperIn(questions=[PaperQuestionIn(question_id=str(q["id"])) for q in picked])
    saved = admin_set_paper(slug, paper)
    return {
        **saved,
        "seed": seed,
        "pool": len(candidates),
        "short_by": max(0, body.count - len(picked)),
    }


@router.post("/admin/test-series/{slug}/lock", dependencies=[Depends(verify_admin)])
def admin_lock(slug: str) -> dict[str, Any]:
    event = _admin_event(slug)
    if event["status"] != "draft":
        raise HTTPException(409, f"Test is already {event['status']}.")
    paper = _paper(event["id"], fresh=True)
    if problems := paper_problems(paper):
        raise HTTPException(422, {"problems": problems})
    supabase.table(EVENTS).update({"status": "locked", "question_count": len(paper), "updated_at": iso(_now())}) \
        .eq("id", event["id"]).eq("status", "draft").execute()
    _forget(slug, event["id"])
    return {"locked": True, "questions": len(paper), "warnings": paper_warnings(paper)}


@router.post("/admin/test-series/{slug}/unlock", dependencies=[Depends(verify_admin)])
def admin_unlock(slug: str) -> dict[str, Any]:
    event = _admin_event(slug)
    if event["status"] != "locked":
        raise HTTPException(409, f"Only a locked test can be unlocked (this one is {event['status']}).")
    started = (
        supabase.table(ATTEMPTS).select("id", count="exact").eq("event_id", event["id"]).limit(1).execute()
    )
    if int(started.count or 0) > 0:
        raise HTTPException(409, "Students have already started this test; its paper cannot change.")
    supabase.table(EVENTS).update({"status": "draft", "updated_at": iso(_now())}).eq("id", event["id"]).execute()
    _forget(slug, event["id"])
    return {"unlocked": True}
