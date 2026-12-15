"""
User engagement routes — extracted from main.py.

Leaderboard, attempt recording, user stats/weakness report, SRS review
queue, and bookmarks. All require a logged-in user (get_current_user).
"""
import threading
import time
from datetime import datetime, timezone, timedelta
from typing import Optional
from zoneinfo import ZoneInfo

from fastapi import APIRouter, BackgroundTasks, HTTPException, Query, Request, Depends
from pydantic import BaseModel, Field

from config import supabase
from auth import get_current_user, _resolve_uid_pair
from avatars import AVATAR_IDS, clean_avatar_id
from subscriptions import _get_subscription_cached, _require_exam_access

router = APIRouter()

_FREE_BOOKMARK_LIMIT = 100

# Leaderboard cache — keyed by (commissions_str, time_filter).
# Avoids a full user_attempts table scan on every request; TTL 2 min.
_leaderboard_cache: dict[tuple[str, str], tuple[float, dict]] = {}
_LEADERBOARD_CACHE_TTL = 120  # 2 minutes
# Serializes the "cache miss -> fetch from DB" step so a burst of concurrent requests
# for the same (commissions, time_filter, limit) — the common case, since most callers
# use the same defaults — don't all independently re-run the same RPC calls at once.
# Without this, N simultaneous requests on a cold/expired cache key do N times the work
# instead of 1; confirmed empirically as a major contributor to /leaderboard's latency
# under concurrent load (measured 2026-08-06 load test against staging).
_leaderboard_cache_lock = threading.Lock()

# In-process cache for /user/stats — 60 second TTL to avoid a Supabase round-trip on every page load.
_user_stats_cache: dict[str, tuple[float, dict]] = {}
_USER_STATS_CACHE_TTL = 60  # seconds


def invalidate_leaderboard_cache() -> None:
    """Called by main.py's _invalidate_meta_cache() after admin writes."""
    global _leaderboard_cache
    _leaderboard_cache = {}

# AUTH ENDPOINT (Firebase token required)
# ══════════════════════════════════════════════════════════

class AttemptCreate(BaseModel):
    question_id: str
    selected_answer: str = Field(..., pattern="^[A-D]$")
    is_correct: bool
    time_taken_seconds: Optional[int] = None
    exam_name: Optional[str] = None
    subject: Optional[str] = None
    topic: Optional[str] = None
    subtopic: Optional[str] = None
    pattern_tag: Optional[str] = None
    mode: Optional[str] = "practice"
    client_attempt_id: Optional[str] = None


_LEADERBOARD_KNOWN_COMMISSIONS = (
    "TSPSC", "APPSC", "UPSC", "UPPSC", "MPPSC", "BPSC", "RPSC", "MPSC",
    "KPSC", "TNPSC", "SSC", "IBPS", "RRB", "NABARD", "TSLPRB",
    "APSLPRB", "APHC", "TSHC",
)
_LEADERBOARD_SPECIAL_COMMISSIONS = (
    ("AP HIGH COURT", "APHC"),
    ("ANDHRA PRADESH HIGH COURT", "APHC"),
    ("TS HIGH COURT", "TSHC"),
    ("TELANGANA HIGH COURT", "TSHC"),
)
_LEADERBOARD_EPOCH = datetime(1970, 1, 1, tzinfo=timezone.utc)


def _parse_leaderboard_commission(exam_name: str) -> str:
    trimmed = str(exam_name or "").strip()
    upper = trimmed.upper()
    for prefix, commission in _LEADERBOARD_SPECIAL_COMMISSIONS:
        if upper.startswith(prefix):
            return commission
    for commission in _LEADERBOARD_KNOWN_COMMISSIONS:
        if upper.startswith(commission):
            return commission
    parts = trimmed.split()
    return parts[0].upper() if parts else "GENERAL"


def _parse_leaderboard_scope(raw: str | None) -> list[str]:
    if not raw:
        return []
    seen: set[str] = set()
    ordered: list[str] = []
    for item in raw.split(","):
        commission = str(item or "").strip().upper()
        if not commission or commission in seen:
            continue
        seen.add(commission)
        ordered.append(commission)
    return ordered


def _leaderboard_start_dt(time_filter: str) -> datetime | None:
    now = datetime.now(timezone.utc)
    if time_filter == "all-time":
        return None
    if time_filter == "monthly":
        return now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    if time_filter == "weekly":
        week_start = now.date() - timedelta(days=now.weekday())
        return datetime.combine(week_start, datetime.min.time(), tzinfo=timezone.utc)
    raise HTTPException(400, "Invalid time_filter. Use all-time, monthly, or weekly.")


def _coerce_attempted_at(value) -> datetime | None:
    if value is None:
        return None
    if isinstance(value, datetime):
        if value.tzinfo is None:
            return value.replace(tzinfo=timezone.utc)
        return value.astimezone(timezone.utc)
    if hasattr(value, "astimezone"):
        try:
            coerced = value.astimezone(timezone.utc)
            if isinstance(coerced, datetime):
                return coerced
        except Exception:
            return None
    return None


def _compute_attempt_streak(daily_activity: dict[str, int]) -> int:
    if not daily_activity:
        return 0
    active_dates = set(daily_activity.keys())
    cursor = datetime.now(timezone.utc).date()
    streak = 0
    while cursor.isoformat() in active_dates:
        streak += 1
        cursor -= timedelta(days=1)
    return streak


def _fallback_leaderboard_name(uid: str) -> str:
    suffix = (uid or "user")[:4].upper()
    return f"Aspirant {suffix}"


_user_name_cache: dict[str, tuple[float, str]] = {}
_USER_NAME_CACHE_TTL = 3600  # 1 hour
_user_name_cache_lock = threading.Lock()
# Serializes the "fetch missing names from user_profiles/Firebase" step so concurrent
# requests for an overlapping cold set (e.g. everyone's request needs the same top-N
# leaderboard names at once) don't all independently re-fetch the same uids.
_name_resolve_fetch_lock = threading.Lock()

def _resolve_leaderboard_names(user_ids: list[str]) -> dict[str, str]:
    unique_ids = list(set(uid for uid in user_ids if uid))
    if not unique_ids:
        return {}

    now = time.time()
    resolved_names: dict[str, str] = {}
    missing_ids: list[str] = []

    # 1. Retrieve from memory cache
    with _user_name_cache_lock:
        for uid in unique_ids:
            cached = _user_name_cache.get(uid)
            if cached and (now - cached[0]) < _USER_NAME_CACHE_TTL:
                resolved_names[uid] = cached[1]
            else:
                missing_ids.append(uid)

    if not missing_ids:
        return resolved_names

    # Concurrent requests that need an overlapping cold set (e.g. everyone reading the
    # same top-N leaderboard at once) would otherwise each independently re-fetch the
    # same uids from user_profiles/Firebase. Serialize the fetch so only the first
    # caller does the real work; the rest re-check the cache once they get the lock
    # and typically find it already populated.
    with _name_resolve_fetch_lock:
        now = time.time()
        still_missing: list[str] = []
        with _user_name_cache_lock:
            for uid in missing_ids:
                cached = _user_name_cache.get(uid)
                if cached and (now - cached[0]) < _USER_NAME_CACHE_TTL:
                    resolved_names[uid] = cached[1]
                else:
                    still_missing.append(uid)

        if not still_missing:
            return resolved_names

        # 2. Query user_profiles table in DB
        db_names: dict[str, str] = {}
        try:
            res = supabase.table("user_profiles").select("firebase_uid, display_name").in_("firebase_uid", still_missing).execute()
            for row in (res.data or []):
                uid = row.get("firebase_uid")
                name = str(row.get("display_name") or "").strip()
                if name and name.lower() != "aspirant":
                    db_names[uid] = name
        except Exception as e:
            print(f"WARN user_profiles DB query failed: {e}")

        for uid, name in db_names.items():
            resolved_names[uid] = name
            if uid in still_missing:
                still_missing.remove(uid)

        # 3. Query Firebase Auth for any remaining missing IDs (fallback)
        if still_missing:
            names_from_firebase: dict[str, str] = {}
            try:
                from firebase_admin import auth as firebase_auth
                identifiers = [firebase_auth.UidIdentifier(uid) for uid in still_missing]
                result = firebase_auth.get_users(identifiers)
                for record in result.users:
                    name_val = (
                        str(record.display_name or "").strip()
                        or str(record.email or "").split("@")[0].strip()
                        or _fallback_leaderboard_name(record.uid)
                    )
                    names_from_firebase[record.uid] = name_val
            except Exception as e:
                print(f"WARN firebase_auth.get_users failed: {e}")

            # Merge Firebase results and save everything to memory cache
            with _user_name_cache_lock:
                for uid in still_missing:
                    name_val = names_from_firebase.get(uid) or db_names.get(uid) or _fallback_leaderboard_name(uid)
                    _user_name_cache[uid] = (now, name_val)
                    resolved_names[uid] = name_val

    return resolved_names


# Chosen avatars for leaderboard rows (user_profiles.avatar_id). Cached like names;
# POST /me/avatar refreshes the student's own entry at once.
_AVATAR_CACHE_TTL = 600
_avatar_cache: dict[str, tuple[float, Optional[str]]] = {}
_avatar_cache_lock = threading.Lock()


def _resolve_leaderboard_avatars(user_ids: list[str]) -> dict[str, Optional[str]]:
    """uid -> chosen avatar id (or None). A failed lookup just shows initials."""
    unique_ids = [u for u in dict.fromkeys(user_ids) if u]
    now = time.time()
    out: dict[str, Optional[str]] = {}
    missing: list[str] = []
    with _avatar_cache_lock:
        for uid in unique_ids:
            hit = _avatar_cache.get(uid)
            if hit and now - hit[0] < _AVATAR_CACHE_TTL:
                out[uid] = hit[1]
            else:
                missing.append(uid)
    if not missing:
        return out
    found: dict[str, Optional[str]] = {}
    try:
        res = supabase.table("user_profiles").select("firebase_uid, avatar_id").in_("firebase_uid", missing).execute()
        for row in res.data or []:
            found[str(row.get("firebase_uid") or "")] = clean_avatar_id(row.get("avatar_id"))
    except Exception as e:
        print(f"WARN leaderboard avatar lookup failed: {e}")
        return {**out, **{uid: None for uid in missing}}
    with _avatar_cache_lock:
        for uid in missing:
            _avatar_cache[uid] = (now, found.get(uid))
            out[uid] = found.get(uid)
    return out


class AvatarChoice(BaseModel):
    avatar_id: Optional[str] = None


@router.post("/me/avatar")
def save_my_avatar(payload: AvatarChoice, user: dict = Depends(get_current_user)):
    """Save the student's chosen avatar for leaderboards (None = their own photo,
    which leaderboards show as initials). The account metadata holds the same
    choice for the app itself; this copy is what other students see."""
    uid = str(user.get("uid") or "").strip()
    if not uid:
        raise HTTPException(401, "Invalid user")
    if payload.avatar_id is not None and payload.avatar_id not in AVATAR_IDS:
        raise HTTPException(422, "Unknown avatar.")
    _, firebase_uid_resolved = _resolve_uid_pair(user)
    profile_uid = firebase_uid_resolved or uid
    try:
        supabase.table("user_profiles").upsert({
            "firebase_uid": profile_uid,
            "avatar_id": payload.avatar_id,
            "updated_at": datetime.now(timezone.utc).isoformat(),
        }, on_conflict="firebase_uid").execute()
    except Exception as e:
        print(f"[ERROR] /me/avatar save failed for {uid}: {e}")
        raise HTTPException(503, "Could not save your avatar right now.")
    with _avatar_cache_lock:
        _avatar_cache[profile_uid] = (time.time(), payload.avatar_id)
    return {"avatar_id": payload.avatar_id}


@router.get("/leaderboard")
def get_leaderboard(
    commissions: str | None = Query(default=None),
    time_filter: str = Query(default="all-time"),
    limit: int = Query(default=50, ge=1, le=200),
    user: dict = Depends(get_current_user),
):
    """Return a commission-scoped leaderboard derived from pre-aggregated stats."""
    current_uid = str(user.get("uid") or "").strip()
    if not current_uid:
        raise HTTPException(401, "Invalid user")

    # leaderboard_stats is keyed by firebase_uid — resolve for Supabase users
    _, resolved_firebase_uid = _resolve_uid_pair(user)
    leaderboard_uid = resolved_firebase_uid or current_uid

    selected_commissions = _parse_leaderboard_scope(commissions)
    
    # Map time_filter to database period_start date
    try:
        now_dt = datetime.now(timezone.utc)
        if time_filter == "all-time":
            period_start = "1970-01-01"
        elif time_filter == "monthly":
            period_start = now_dt.date().replace(day=1).isoformat()
        elif time_filter == "weekly":
            period_start = (now_dt.date() - timedelta(days=now_dt.date().weekday())).isoformat()
        else:
            raise HTTPException(400, "Invalid time_filter. Use all-time, monthly, or weekly.")
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(400, f"Error calculating period: {e}")

    cache_key = (commissions or "", time_filter, limit)
    now_ts = time.time()
    cached_lb = _leaderboard_cache.get(cache_key)

    # 1. Fetch top entries and total count (from cache if valid)
    if cached_lb and (now_ts - cached_lb[0]) < _LEADERBOARD_CACHE_TTL:
        ranked_data = cached_lb[1]["ranked_data"]
        total_aspirants = cached_lb[1]["total_aspirants"]
    else:
        # Double-checked locking: only the first concurrent request for this cache_key
        # actually hits the DB; everyone else queued behind the lock re-checks the
        # cache (now populated) instead of redundantly re-running the same RPC calls.
        with _leaderboard_cache_lock:
            now_ts = time.time()
            cached_lb = _leaderboard_cache.get(cache_key)
            if cached_lb and (now_ts - cached_lb[0]) < _LEADERBOARD_CACHE_TTL:
                ranked_data = cached_lb[1]["ranked_data"]
                total_aspirants = cached_lb[1]["total_aspirants"]
            else:
                try:
                    # Query top users using get_leaderboard_data RPC
                    lb_res = supabase.rpc("get_leaderboard_data", {
                        "p_period_start": period_start,
                        "p_commissions": selected_commissions if selected_commissions else None,
                        "p_limit": limit
                    }).execute()
                    ranked_data = lb_res.data or []

                    # Query total unique aspirants using get_leaderboard_count RPC
                    count_res = supabase.rpc("get_leaderboard_count", {
                        "p_period_start": period_start,
                        "p_commissions": selected_commissions if selected_commissions else None
                    }).execute()
                    total_aspirants = int(count_res.data or 0)

                    _leaderboard_cache[cache_key] = (now_ts, {
                        "ranked_data": ranked_data,
                        "total_aspirants": total_aspirants
                    })
                except Exception as _lb_exc:
                    print(f"WARN leaderboard DB query failed: {_lb_exc}")
                    fallback_commission = selected_commissions[0] if selected_commissions else "GENERAL"
                    fallback_name = str(user.get("name") or user.get("displayName") or "").strip() or _fallback_leaderboard_name(current_uid)
                    return {
                        "time_filter": time_filter,
                        "scope_commissions": selected_commissions,
                        "updated_at": datetime.now(timezone.utc).isoformat(),
                        "total_aspirants": 1,
                        "exams_covered": max(len(selected_commissions), 1),
                        "has_more": False,
                        "entries": [{"rank": 1, "name": fallback_name, "exam": "No attempts yet",
                                     "commission": fallback_commission, "score": 0, "accuracy": 0,
                                     "streak": 0, "attempts": 0, "correct": 0, "is_me": True}],
                        "my_rank": 1,
                        "my_entry": {"rank": 1, "name": fallback_name, "exam": "No attempts yet",
                                     "commission": fallback_commission, "score": 0, "accuracy": 0,
                                     "streak": 0, "attempts": 0, "correct": 0, "is_me": True},
                        "warning": "Leaderboard is temporarily using fallback mode.",
                    }

    # 2. Get user's own entry & rank
    my_rank = 0
    my_agg = None
    
    # Check if user is already in the top fetched results
    for agg in ranked_data:
        if str(agg.get("firebase_uid") or "").strip() == leaderboard_uid:
            my_rank = int(agg.get("rank") or 0)
            my_agg = agg
            break

    # If not in top list, query it separately
    if my_agg is None:
        try:
            my_rank_res = supabase.rpc("get_user_leaderboard_rank", {
                "p_uid": leaderboard_uid,
                "p_period_start": period_start,
                "p_commissions": selected_commissions if selected_commissions else None
            }).execute()
            if my_rank_res.data:
                my_agg = my_rank_res.data[0]
                my_rank = int(my_agg.get("rank") or 0)
        except Exception as _user_rank_exc:
            print(f"WARN failed to get user rank: {_user_rank_exc}")

    # Build entry lists
    visible_user_ids = [str(agg["firebase_uid"]) for agg in ranked_data if agg.get("firebase_uid")]
    if my_agg and str(my_agg.get("firebase_uid")) not in visible_user_ids:
        visible_user_ids.append(str(my_agg["firebase_uid"]))

    # Resolve user names
    names_by_uid = _resolve_leaderboard_names(visible_user_ids)
    avatars_by_uid = _resolve_leaderboard_avatars(visible_user_ids)
    current_name = str(user.get("name") or user.get("displayName") or "").strip()
    if current_name:
        names_by_uid[leaderboard_uid] = current_name

    # Helper function to format entries
    def _fmt(agg):
        uid = str(agg.get("firebase_uid") or "").strip()
        att = int(agg.get("attempted_count") or 0)
        corr = int(agg.get("correct_count") or 0)
        acc = round((corr / max(1, att)) * 100, 1)
        return {
            "uid": uid,
            "name": names_by_uid.get(uid, _fallback_leaderboard_name(uid)),
            "avatar": avatars_by_uid.get(uid),
            "is_me": uid == leaderboard_uid,
            "score": int(agg.get("score") or 0),
            "correct_count": corr,
            "attempted_count": att,
            "accuracy": acc,
            "last_attempt_at": agg.get("last_attempt_at"),
            "rank": int(agg.get("rank") or 0),
            "streak": 0,
            "exam": ""
        }

    formatted_entries = [_fmt(agg) for agg in ranked_data]
    formatted_my_entry = _fmt(my_agg) if my_agg else None

    # If the user has no stats yet, create a default blank entry
    if not formatted_my_entry:
        fallback_commission = selected_commissions[0] if selected_commissions else "GENERAL"
        fallback_name = current_name or _fallback_leaderboard_name(current_uid)
        formatted_my_entry = {
            "uid": current_uid,
            "name": fallback_name,
            "avatar": _resolve_leaderboard_avatars([leaderboard_uid]).get(leaderboard_uid),
            "is_me": True,
            "score": 0,
            "correct_count": 0,
            "attempted_count": 0,
            "accuracy": 0.0,
            "last_attempt_at": None,
            "rank": total_aspirants + 1,
            "streak": 0,
            "exam": ""
        }
        my_rank = total_aspirants + 1

    return {
        "time_filter": time_filter,
        "scope_commissions": selected_commissions,
        "updated_at": datetime.now(timezone.utc).isoformat(),
        "total_aspirants": total_aspirants,
        "exams_covered": len(selected_commissions) if selected_commissions else 1,
        "has_more": total_aspirants > limit,
        "entries": formatted_entries,
        "my_rank": my_rank,
        "my_entry": formatted_my_entry,
    }


@router.post("/me/profile-sync", status_code=202)
async def sync_user_profile(
    request: Request,
    background_tasks: BackgroundTasks,
    user: dict = Depends(get_current_user),
):
    """Accept user profile and persist to Supabase in the background.
    Returns 202 immediately so the client is never blocked waiting for Supabase."""
    uid = str(user.get("uid") or "").strip()
    if not uid:
        raise HTTPException(401, "Invalid user")

    try:
        body = await request.json()
        if not isinstance(body, dict):
            body = {}
    except Exception:
        body = {}

    email = user.get("email")
    explicit_display_name = (body.get("display_name") or body.get("displayName") or "").strip()
    photo_url = body.get("photo_url") or body.get("photoURL") or user.get("picture") or user.get("photo_url")

    is_supabase_user = user.get("auth_provider") == "supabase"
    _, firebase_uid_resolved = _resolve_uid_pair(user)
    profile_firebase_uid = firebase_uid_resolved or uid

    def _write_profile():
        # A name the user explicitly set on the Profile page always wins. Otherwise
        # this fires silently on every login (OAuth re-syncs the provider's name into
        # the JWT each time) — if a profile row already exists, keep its display_name
        # untouched instead of clobbering a custom name back to the Google/provider one.
        display_name = explicit_display_name
        if not display_name:
            try:
                existing = supabase.table("user_profiles").select("display_name").eq(
                    "firebase_uid", profile_firebase_uid
                ).limit(1).execute()
                if existing.data:
                    display_name = (existing.data[0].get("display_name") or "").strip()
            except Exception as e:
                print(f"[ERROR] profile-sync existing-name lookup failed for {uid}: {e}")
        if not display_name:
            # First-ever sync for this user: default to the email handle, not the
            # OAuth provider's real name — matches what a brand-new user sees before
            # they've ever customized it.
            display_name = email.split("@")[0].strip() if email else ""
        if not display_name or display_name.lower() == "aspirant":
            display_name = email.split("@")[0].strip() if email else "Aspirant"

        try:
            supabase.table("user_profiles").upsert({
                "firebase_uid": profile_firebase_uid,
                "display_name": display_name,
                "email": email,
                "photo_url": photo_url,
                "auth_provider": "supabase" if is_supabase_user else "firebase",
                "last_seen_at": datetime.now(timezone.utc).isoformat(),
                "updated_at": datetime.now(timezone.utc).isoformat(),
            }, on_conflict="firebase_uid").execute()
        except Exception as e:
            print(f"[ERROR] Background profile-sync failed for {uid}: {e}")

    background_tasks.add_task(_write_profile)
    resolved_response_name = explicit_display_name
    if not resolved_response_name or resolved_response_name.lower() == "aspirant":
        if email:
            resolved_response_name = email.split("@")[0].strip()
    return {"status": "queued", "display_name": resolved_response_name or None}


@router.get("/me/profile")
async def get_my_profile(user: dict = Depends(get_current_user)):
    """Return this user's app-owned profile fields (display_name, photo_url) —
    the source of truth the frontend should prefer over OAuth-provider metadata,
    since the provider re-syncs its own name into the JWT on every login."""
    uid = str(user.get("uid") or "").strip()
    if not uid:
        raise HTTPException(401, "Invalid user")
    _, firebase_uid_resolved = _resolve_uid_pair(user)
    profile_firebase_uid = firebase_uid_resolved or uid
    try:
        res = supabase.table("user_profiles").select("display_name, photo_url").eq(
            "firebase_uid", profile_firebase_uid
        ).limit(1).execute()
        row = res.data[0] if res.data else None
    except Exception as e:
        print(f"[ERROR] /me/profile fetch failed for {uid}: {e}")
        row = None
    return {
        "display_name": (row.get("display_name") if row else None) or None,
        "photo_url": (row.get("photo_url") if row else None) or None,
    }


# ── Recording answers ──────────────────────────────────────────────────────
#
# These two routes say whether an answer was right, and every recorded attempt
# adds leaderboard points (database trigger on_user_attempt_insert: 10 for right,
# 2 for wrong). So they must:
#   1. only judge questions the student may see the answer of (otherwise a free
#      account learns every Premium answer by trying A, B, C and D);
#   2. never trust the app's own "is_correct";
#   3. count a question at most twice a day per student: one attempt, and one
#      more only if the first was wrong and this one is right. Repeats beyond
#      that are not recorded, so points can't be farmed by answering again.

_MAX_BULK_ATTEMPTS = 300  # longest real paper is 200 questions
_IST = ZoneInfo("Asia/Kolkata")
_QUESTION_FIELDS = "id,correct_answer,correct_answers,exam_name,exam_year"


def is_free_topic_question(question_id: str) -> bool:
    # Imported here: free_topic_sample and routers.daily import meta_cache, which
    # imports this module, so a top-level import would be circular.
    from free_topic_sample import is_free_topic_question as _is_free
    return _is_free(question_id)


def recent_daily_question_ids(user: dict) -> set[str]:
    from routers.daily import recent_daily_question_ids as _daily_ids
    return _daily_ids(user)


class _AnswerAccess:
    """Whether this student may get the answer to a question: the same rule as
    GET /questions/{id} — their plan, the free papers, the free topic questions,
    and their own Daily 10. Daily 10 is read at most once per request."""

    def __init__(self, user: dict):
        self._user = user
        self._daily: set[str] | None = None

    def allows(self, row: dict) -> bool:
        try:
            _require_exam_access(self._user, row.get("exam_name"), row.get("exam_year"))
            return True
        except HTTPException as exc:
            if exc.status_code not in (401, 403):
                raise
        qid = str(row.get("id") or "")
        if is_free_topic_question(qid):
            return True
        if self._daily is None:
            self._daily = recent_daily_question_ids(self._user)
        return qid in self._daily


def _is_right(row: dict, selected: str) -> bool:
    sel = str(selected or "").strip().upper()
    multi = row.get("correct_answers") or []
    if multi:
        return sel in {str(x).strip().upper() for x in multi}
    return sel == str(row.get("correct_answer") or "").strip().upper()


def _ist_day_start_utc() -> str:
    start = datetime.now(_IST).replace(hour=0, minute=0, second=0, microsecond=0)
    return start.astimezone(timezone.utc).isoformat()


def _answered_today(attempt_uid: str, question_ids: list[str]) -> dict[str, bool]:
    """question_id -> whether today's attempts (IST day) include a right answer.
    A question with no attempt today is absent. A failed read returns {} so the
    attempt is still recorded: losing a student's history is worse than a rare
    extra point while the database is struggling."""
    found: dict[str, bool] = {}
    try:
        since = _ist_day_start_utc()
        for i in range(0, len(question_ids), 100):
            rows = (
                supabase.table("user_attempts")
                .select("question_id,is_correct")
                .eq("firebase_uid", attempt_uid)
                .in_("question_id", question_ids[i:i + 100])
                .gte("attempted_at", since)
                .execute()
                .data
                or []
            )
            for r in rows:
                qid = str(r.get("question_id") or "")
                found[qid] = found.get(qid, False) or bool(r.get("is_correct"))
    except Exception as exc:
        print(f"WARN could not read today's attempts uid={attempt_uid}: {exc}")
        return {}
    return found


def _counts_today(today: dict[str, bool], question_id: str, is_correct: bool) -> bool:
    """Record this attempt? Yes for the first attempt today, and once more only
    when every earlier attempt today was wrong and this one is right. Updates
    ``today`` so repeats inside one request follow the same rule."""
    if question_id not in today:
        today[question_id] = is_correct
        return True
    if is_correct and not today[question_id]:
        today[question_id] = True
        return True
    return False


@router.post("/attempt")
def record_attempt(attempt: AttemptCreate, user: dict = Depends(get_current_user)):
    """Store one practice answer and say whether it was right."""
    import traceback as _tb
    persisted = False
    warning: str | None = None
    attempt_id: str | None = None
    attempted_at = datetime.now(timezone.utc).isoformat()
    uid = user.get("uid", "unknown")

    try:
        q_rows = (
            supabase.table("questions").select(_QUESTION_FIELDS).eq("id", attempt.question_id).limit(1).execute().data
            or []
        )
    except Exception as e:
        print(f"WARN record_attempt question lookup failed: {e}")
        raise HTTPException(503, "Could not check this answer right now.")
    if not q_rows:
        raise HTTPException(404, "Question not found")
    q_row = q_rows[0]
    if not _AnswerAccess(user).allows(q_row):
        raise HTTPException(403, "This question is part of Premium.")

    server_is_correct = _is_right(q_row, attempt.selected_answer)

    is_supabase = user.get("auth_provider") == "supabase"
    _, firebase_uid_resolved = _resolve_uid_pair(user)
    attempt_uid = firebase_uid_resolved if firebase_uid_resolved else uid

    today = _answered_today(attempt_uid, [attempt.question_id])
    if not _counts_today(today, attempt.question_id, server_is_correct):
        return {"status": "already_counted", "attemptId": None, "isCorrect": server_is_correct}

    try:
        insert_payload = {
            "firebase_uid": attempt_uid,
            "question_id": attempt.question_id,
            "selected_answer": attempt.selected_answer,
            "is_correct": server_is_correct,
            "time_taken_s": int(attempt.time_taken_seconds or 0),
            # The leaderboard groups by exam board from this name, so take it
            # from the question, not from the app.
            "exam_name": q_row.get("exam_name") or attempt.exam_name,
            "subject": attempt.subject,
            "topic": attempt.topic,
            "subtopic": attempt.subtopic,
            "pattern_tag": attempt.pattern_tag,
            "mode": attempt.mode or "practice",
            "attempted_at": attempted_at,
        }
        if is_supabase:
            insert_payload["user_id"] = uid
        if attempt.client_attempt_id:
            insert_payload["client_attempt_id"] = attempt.client_attempt_id

        res = supabase.table("user_attempts").insert(insert_payload).execute()
        inserted = res.data or []
        if inserted:
            attempt_id = str(inserted[0].get("id") or "")
        persisted = True
    except BaseException as e:
        error_msg = str(e)
        if attempt.client_attempt_id and ("23505" in error_msg or "duplicate key" in error_msg.lower() or "conflict" in error_msg.lower()):
            print(f"[IDEMPOTENCY] Duplicate attempt detected for user={uid}, client_attempt_id={attempt.client_attempt_id}")
            try:
                exist_res = supabase.table("user_attempts")\
                    .select("id")\
                    .eq("firebase_uid", attempt_uid)\
                    .eq("client_attempt_id", attempt.client_attempt_id)\
                    .execute()
                if exist_res.data:
                    attempt_id = str(exist_res.data[0].get("id") or "")
                    persisted = True
            except Exception as exist_err:
                print(f"[IDEMPOTENCY] Failed to retrieve existing duplicate attempt: {exist_err}")

            if not persisted:
                warning = "Duplicate attempt request detected."
        else:
            print(f"WARN record_attempt supabase failed uid={uid}: {type(e).__name__}: {e}\n{_tb.format_exc()}")
            warning = "Attempt was not persisted to the leaderboard store."

    if persisted:
        return {"status": "recorded", "attemptId": attempt_id, "isCorrect": server_is_correct}

    return {
        "status": "deferred",
        "attemptId": None,
        "isCorrect": server_is_correct,
        "warning": warning or "Attempt was not persisted server-side.",
    }


class BulkAttemptCreate(BaseModel):
    attempts: list[AttemptCreate] = Field(default_factory=list, max_length=_MAX_BULK_ATTEMPTS)


@router.post("/attempts/bulk")
def record_attempts_bulk(payload: BulkAttemptCreate, user: dict = Depends(get_current_user)):
    """Bulk insert mock exam attempts — single DB round trip instead of N parallel requests.

    Answers to questions that don't exist, or that the student may not see, are
    skipped, as are repeats beyond what _counts_today allows."""
    if not payload.attempts:
        return {"inserted": 0}

    uid = user.get("uid", "unknown")
    is_supabase = user.get("auth_provider") == "supabase"
    _, firebase_uid_resolved = _resolve_uid_pair(user)
    effective_uid = firebase_uid_resolved if firebase_uid_resolved else uid
    attempted_at = datetime.now(timezone.utc).isoformat()

    question_ids = list(dict.fromkeys(a.question_id for a in payload.attempts))
    question_rows: dict[str, dict] = {}
    try:
        for i in range(0, len(question_ids), 100):
            chunk = question_ids[i:i + 100]
            res = supabase.table("questions").select(_QUESTION_FIELDS).in_("id", chunk).execute()
            for row in (res.data or []):
                question_rows[str(row["id"])] = row
    except Exception as e:
        print(f"WARN bulk_attempts question fetch failed uid={uid}: {e}")
        raise HTTPException(503, "Could not check these answers right now.")

    access = _AnswerAccess(user)
    today = _answered_today(effective_uid, [qid for qid in question_ids if qid in question_rows])

    rows = []
    for a in payload.attempts:
        q_row = question_rows.get(a.question_id)
        if not q_row or not access.allows(q_row):
            continue
        is_correct = _is_right(q_row, a.selected_answer)
        if not _counts_today(today, a.question_id, is_correct):
            continue

        row = {
            "firebase_uid": effective_uid,
            "question_id": a.question_id,
            "selected_answer": a.selected_answer,
            "is_correct": is_correct,
            "time_taken_s": int(a.time_taken_seconds or 0),
            "exam_name": q_row.get("exam_name") or a.exam_name,
            "subject": a.subject,
            "topic": a.topic,
            "subtopic": a.subtopic,
            "pattern_tag": a.pattern_tag,
            "mode": a.mode or "mock",
            "attempted_at": attempted_at,
        }
        if is_supabase:
            row["user_id"] = uid
        if a.client_attempt_id:
            row["client_attempt_id"] = a.client_attempt_id
        rows.append(row)

    skipped = len(payload.attempts) - len(rows)
    if not rows:
        return {"inserted": 0, "skipped": skipped}

    inserted = 0
    try:
        supabase.table("user_attempts").insert(rows, returning="minimal").execute()
        inserted = len(rows)
    except Exception as e:
        error_msg = str(e)
        if "23505" in error_msg or "duplicate key" in error_msg.lower():
            # Some already inserted (re-submit) — upsert by client_attempt_id
            try:
                # The unique index is (firebase_uid, client_attempt_id). Answers saved
                # before stay as they are; only the missing ones are added.
                supabase.table("user_attempts").upsert(
                    rows, on_conflict="firebase_uid,client_attempt_id",
                    ignore_duplicates=True, returning="minimal",
                ).execute()
                inserted = len(rows)
            except Exception as e2:
                print(f"WARN bulk_attempts upsert fallback failed uid={uid}: {e2}")
        else:
            print(f"WARN bulk_attempts insert failed uid={uid}: {e}")

    print(f"[attempts/bulk] user={uid} inserted={inserted} skipped={skipped} total={len(payload.attempts)}")
    return {"inserted": inserted, "skipped": skipped}


# DEAD ENDPOINT — /progress/me is not called from the frontend.
# Superseded by /user/stats which does the same thing with better caching.
# Kept here for reference in case it's needed during debugging.
#
# @app.get("/progress/me")
# def get_my_progress(user: dict = Depends(get_current_user)):
#     """Return dashboard-ready progress. Reads from Supabase user_attempts (no Firestore)."""
#     uid = user["uid"]
#     provider = user.get("auth_provider", "firebase")
#     cutoff = (datetime.now(timezone.utc) - timedelta(days=90)).isoformat()
#
#     try:
#         if provider == "supabase":
#             firebase_uid: str | None = None
#             try:
#                 m = supabase.table("user_id_mapping")\
#                     .select("firebase_uid")\
#                     .eq("supabase_uid", uid)\
#                     .maybe_single().execute()
#                 if m.data:
#                     firebase_uid = m.data.get("firebase_uid")
#             except Exception:
#                 pass
#
#             if firebase_uid:
#                 res = supabase.table("user_attempts")\
#                     .select("is_correct, time_taken_s, subject, topic, attempted_at, exam_name")\
#                     .or_(f"user_id.eq.{uid},firebase_uid.eq.{firebase_uid}")\
#                     .gte("attempted_at", cutoff)\
#                     .order("attempted_at", desc=True)\
#                     .limit(1000)\
#                     .execute()
#             else:
#                 res = supabase.table("user_attempts")\
#                     .select("is_correct, time_taken_s, subject, topic, attempted_at, exam_name")\
#                     .eq("user_id", uid)\
#                     .gte("attempted_at", cutoff)\
#                     .order("attempted_at", desc=True)\
#                     .limit(1000)\
#                     .execute()
#         else:
#             res = supabase.table("user_attempts")\
#                 .select("is_correct, time_taken_s, subject, topic, attempted_at, exam_name")\
#                 .eq("firebase_uid", uid)\
#                 .gte("attempted_at", cutoff)\
#                 .order("attempted_at", desc=True)\
#                 .limit(1000)\
#                 .execute()
#
#         rows: list[dict] = res.data or []
#         by_subject: dict[str, dict[str, int]] = {}
#         daily_activity: dict[str, int] = {}
#         total_answered = 0
#         xp = 0
#
#         for row in rows:
#             subject = str(row.get("subject") or "Unknown")
#             is_correct = bool(row.get("is_correct"))
#             total_answered += 1
#             xp += 10 if is_correct else 2
#             s = by_subject.setdefault(subject, {"correct": 0, "total": 0})
#             s["total"] += 1
#             if is_correct:
#                 s["correct"] += 1
#             date_key = str(row.get("attempted_at") or "")[:10]
#             if date_key:
#                 daily_activity[date_key] = daily_activity.get(date_key, 0) + 1
#
#         streak = 0
#         today = datetime.now(timezone.utc).date()
#         for idx, date_key in enumerate(sorted(daily_activity.keys(), reverse=True)):
#             if date_key == (today - timedelta(days=idx)).isoformat():
#                 streak += 1
#             else:
#                 break
#
#         active_dates = sorted(daily_activity.keys(), reverse=True)
#         recent_attempts = []
#         for row in rows[:20]:
#             secs = int(row.get("time_taken_s") or 0)
#             recent_attempts.append({
#                 "q": str(row.get("exam_name") or row.get("subject") or "Attempt"),
#                 "correct": bool(row.get("is_correct")),
#                 "subject": str(row.get("subject") or "Unknown"),
#                 "topic": str(row.get("topic") or ""),
#                 "time": f"{secs}s" if secs else "saved",
#             })
#
#         return {
#             "bySubject": by_subject,
#             "streak": streak,
#             "lastActiveDate": active_dates[0] if active_dates else "",
#             "xp": xp,
#             "totalAnswered": total_answered,
#             "recentAttempts": recent_attempts,
#             "dailyActivity": daily_activity,
#         }
#     except Exception as e:
#         print(f"[ERROR] /progress/me failed uid={uid}: {e}")
#         raise HTTPException(500, "Failed to load progress")


# ══════════════════════════════════════════════════════════
# USER STATS — Supabase-backed (Priority 3)
# ══════════════════════════════════════════════════════════


def _compute_streak(daily_activity: dict) -> int:
    """Calculate current streak from daily_activity keys (YYYY-MM-DD strings)."""
    if not daily_activity:
        return 0
    from datetime import date, timedelta
    from zoneinfo import ZoneInfo
    # Activity keys are Indian dates (see the on_user_attempt_insert trigger), so
    # "today" must be the Indian date too; the server clock runs on UTC.
    today = datetime.now(timezone.utc).astimezone(ZoneInfo("Asia/Kolkata")).date()
    days = sorted({date.fromisoformat(d) for d in daily_activity if d}, reverse=True)
    if not days or days[0] < today - timedelta(days=1):
        return 0
    streak = 0
    expected = days[0]
    for d in days:
        if d == expected:
            streak += 1
            expected -= timedelta(days=1)
        else:
            break
    return streak


# ── User stats ──────────────────────────────────────────────────────────────────

@router.get("/user/stats")
def get_user_stats(user: dict = Depends(get_current_user)):
    """Return user stats with a 60-second in-process cache.
    Aggregates (totalAnswered, bySubject, dailyActivity, streak, xp) read from
    user_stats_cache — maintained by DB trigger on every attempt insert.
    recentAttempts fetches last 20 rows from user_attempts (with question text join).
    3 DB queries (old) → 2 DB queries (new). 500-row fetch eliminated.
    """
    uid = user["uid"]
    global _user_stats_cache

    now = time.time()
    cached = _user_stats_cache.get(uid)
    if cached and (now - cached[0]) < _USER_STATS_CACHE_TTL:
        return cached[1]

    is_supabase = user.get("auth_provider") == "supabase"
    _, firebase_uid = _resolve_uid_pair(user)

    def _apply_uid_filter(q):
        if is_supabase:
            if firebase_uid:
                return q.or_(f"firebase_uid.eq.{firebase_uid},user_id.eq.{uid}")
            return q.eq("user_id", uid)
        return q.eq("firebase_uid", uid)

    # Query 1: all aggregates from user_stats_cache — single row lookup by primary key
    streak, xp, last_active_date = 0, 0, ""
    total_answered = 0
    by_subject: dict = {}
    daily_activity: dict = {}
    try:
        if is_supabase:
            cache_row = supabase.table("user_stats_cache") \
                .select("streak,xp,last_active,total_answered,by_subject,daily_activity") \
                .eq("user_id", uid).maybe_single().execute()
            if not cache_row.data and firebase_uid:
                cache_row = supabase.table("user_stats_cache") \
                    .select("streak,xp,last_active,total_answered,by_subject,daily_activity") \
                    .eq("firebase_uid", firebase_uid).maybe_single().execute()
        else:
            cache_row = supabase.table("user_stats_cache") \
                .select("streak,xp,last_active,total_answered,by_subject,daily_activity") \
                .eq("firebase_uid", uid).maybe_single().execute()
        if cache_row.data:
            xp = cache_row.data.get("xp") or 0
            last_active_date = str(cache_row.data.get("last_active") or "")
            total_answered = cache_row.data.get("total_answered") or 0
            by_subject = cache_row.data.get("by_subject") or {}
            daily_activity = cache_row.data.get("daily_activity") or {}
            # Compute streak server-side from daily_activity — never trust client value.
            # Client sends stale streak from empty localStorage on fresh sessions.
            streak = _compute_streak(daily_activity)
    except Exception as e:
        print(f"WARN /user/stats cache fetch failed: {e}")

    # Query 2: last 20 attempts with question text for recentAttempts display
    recent_attempts: list = []
    try:
        attempts_q = _apply_uid_filter(
            supabase.table("user_attempts")
            .select("is_correct,time_taken_s,subject,topic,subtopic,pattern_tag,attempted_at,questions!inner(question_text)")
            .order("attempted_at", desc=True)
            .limit(20)
        )
        rows = attempts_q.execute().data or []
        for a in rows:
            correct = bool(a.get("is_correct"))
            subject = str(a.get("subject") or "General")
            secs = a.get("time_taken_s") or 0
            time_str = f"{secs // 60}m {secs % 60}s" if secs >= 60 else f"{secs}s"
            q_text = ""
            if isinstance(a.get("questions"), dict):
                q_text = str(a["questions"].get("question_text", ""))[:90]
            elif isinstance(a.get("questions"), list) and a["questions"]:
                q_text = str(a["questions"][0].get("question_text", ""))[:90]
            recent_attempts.append({
                "q": q_text,
                "correct": correct,
                "subject": subject,
                "topic": str(a.get("topic") or ""),
                "subtopic": a.get("subtopic"),
                "pattern_tag": a.get("pattern_tag"),
                "time": time_str,
            })
    except Exception as e:
        print(f"WARN /user/stats attempts fetch failed: {e}")

    stats_data = {
        "bySubject": by_subject,
        "streak": streak,
        "lastActiveDate": last_active_date,
        "xp": xp,
        "totalAnswered": total_answered,
        "dailyActivity": daily_activity,
        "recentAttempts": recent_attempts,
    }

    _user_stats_cache[uid] = (now, stats_data)
    if len(_user_stats_cache) > 5000:
        evict_before = now - _USER_STATS_CACHE_TTL
        stale = [k for k, v in _user_stats_cache.items() if v[0] < evict_before]
        for k in stale:
            del _user_stats_cache[k]

    return stats_data



@router.get("/user/weakness-report")
def get_weakness_report(user: dict = Depends(get_current_user)):
    """Return per-subject, per-topic, and per-pattern accuracy sorted weakest-first.

    Pattern tags are resolved from the questions table, so this works correctly
    for all attempts made before pattern tagging was introduced.
    """
    uid = user["uid"]
    is_supabase = user.get("auth_provider") == "supabase"
    _, firebase_uid = _resolve_uid_pair(user)

    # Step 1: pull last 500 attempts (include question_id for tag resolution)
    try:
        attempts_q = supabase.table("user_attempts") \
            .select("question_id, subject, topic, subtopic, pattern_tag, is_correct") \
            .order("attempted_at", desc=True) \
            .limit(500)
        if is_supabase:
            if firebase_uid:
                attempts_q = attempts_q.or_(f"firebase_uid.eq.{firebase_uid},user_id.eq.{uid}")
            else:
                attempts_q = attempts_q.eq("user_id", uid)
        else:
            attempts_q = attempts_q.eq("firebase_uid", uid)
        res = attempts_q.execute()
        rows: list[dict] = res.data or []
    except Exception:
        rows = []

    # Step 2: resolve pattern_tag from questions for attempts that predate tagging
    unresolved_ids = [
        r["question_id"] for r in rows
        if r.get("question_id") and not r.get("pattern_tag")
    ]
    tag_map: dict[str, str | None] = {}
    for i in range(0, len(unresolved_ids), 100):
        chunk = unresolved_ids[i:i + 100]
        try:
            q_res = supabase.table("questions") \
                .select("id, pattern_tag") \
                .in_("id", chunk) \
                .execute()
            for q in (q_res.data or []):
                tag_map[q["id"]] = q.get("pattern_tag")
        except Exception:
            pass

    by_subject: dict[str, dict] = {}
    by_topic: dict[str, dict] = {}
    by_pattern: dict[str, dict] = {}

    for r in rows:
        correct = bool(r.get("is_correct"))
        subject = r.get("subject") or "General"
        topic = r.get("topic") or "General"
        subtopic = r.get("subtopic") or ""
        # Use stored attempt tag first; fall back to current question tag
        pattern = r.get("pattern_tag") or tag_map.get(r.get("question_id") or "") or ""

        s = by_subject.setdefault(subject, {"correct": 0, "total": 0})
        s["total"] += 1
        if correct:
            s["correct"] += 1

        topic_key = f"{subject}::{topic}"
        t = by_topic.setdefault(topic_key, {"subject": subject, "topic": topic, "subtopic": subtopic, "correct": 0, "total": 0})
        t["total"] += 1
        if correct:
            t["correct"] += 1

        if pattern:
            p = by_pattern.setdefault(pattern, {"pattern_tag": pattern, "correct": 0, "total": 0})
            p["total"] += 1
            if correct:
                p["correct"] += 1

    def _accuracy(c: int, t: int) -> float:
        return round(c / t * 100, 1) if t > 0 else 0.0

    subject_report = sorted(
        [{"subject": s, "accuracy": _accuracy(v["correct"], v["total"]), "total": v["total"], "correct": v["correct"]}
         for s, v in by_subject.items() if v["total"] >= 3],
        key=lambda x: x["accuracy"]
    )
    topic_report = sorted(
        [{"subject": v["subject"], "topic": v["topic"], "subtopic": v["subtopic"],
          "accuracy": _accuracy(v["correct"], v["total"]), "total": v["total"], "correct": v["correct"]}
         for v in by_topic.values() if v["total"] >= 2],
        key=lambda x: x["accuracy"]
    )
    pattern_report = sorted(
        [{"pattern_tag": v["pattern_tag"], "accuracy": _accuracy(v["correct"], v["total"]),
          "total": v["total"], "correct": v["correct"]}
         for v in by_pattern.values() if v["total"] >= 2],
        key=lambda x: x["accuracy"]
    )

    return {
        "weaknesses": subject_report,
        "topic_weaknesses": topic_report[:10],
        "pattern_weaknesses": pattern_report,
    }

# ══════════════════════════════════════════════════════════
# SRS — SM-2 Spaced Repetition (Priority 4)
# ══════════════════════════════════════════════════════════

class SrsReviewPayload(BaseModel):
    question_id: str
    quality: int = Field(..., ge=0, le=5)  # SM-2: 0=blackout, 5=perfect


def _sm2_next(interval: int, ease: float, reps: int, quality: int) -> tuple[int, float, int]:
    """SM-2 algorithm: returns (new_interval_days, new_ease, new_reps)."""
    if quality < 3:
        return 1, max(1.3, ease - 0.2), 0
    new_ease = ease + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02))
    new_ease = max(1.3, new_ease)
    new_reps = reps + 1
    if new_reps == 1:
        new_interval = 1
    elif new_reps == 2:
        new_interval = 6
    else:
        new_interval = round(interval * new_ease)
    return new_interval, round(new_ease, 3), new_reps


@router.get("/user/srs-queue")
def get_srs_queue(limit: int = 20, user: dict = Depends(get_current_user)):
    """Return questions due for SRS review today (due_date <= today)."""
    uid = user["uid"]
    _, firebase_uid = _resolve_uid_pair(user)
    key = firebase_uid if firebase_uid else uid
    today = datetime.now(timezone.utc).date().isoformat()
    try:
        rows = (
            supabase.table("srs_schedule")
            .select("question_id, due_date, interval_days, ease_factor, repetitions")
            .eq("firebase_uid", key)
            .lte("due_date", today)
            .order("due_date")
            .limit(limit)
            .execute()
            .data or []
        )
        if not rows:
            return {"due": [], "count": 0}

        qids = [r["question_id"] for r in rows]
        questions = (
            supabase.table("questions")
            .select("id,question_text,option_a,option_b,option_c,option_d,subject,topic,exam_name,exam_year")
            .in_("id", qids)
            .execute()
            .data or []
        )
        qmap = {q["id"]: q for q in questions}
        due = []
        for r in rows:
            q = qmap.get(r["question_id"])
            if q:
                due.append({**q, "srs_interval": r["interval_days"], "srs_reps": r["repetitions"]})
        return {"due": due, "count": len(due)}
    except Exception as e:
        print(f"[ERROR] SRS queue error: {e}")
        raise HTTPException(500, "SRS queue error")


@router.post("/user/srs-review")
def submit_srs_review(payload: SrsReviewPayload, user: dict = Depends(get_current_user)):
    """Process an SRS review and schedule the next due date."""
    uid = user["uid"]
    _, firebase_uid = _resolve_uid_pair(user)
    key = firebase_uid if firebase_uid else uid
    try:
        row = (
            supabase.table("srs_schedule")
            .select("interval_days, ease_factor, repetitions")
            .eq("firebase_uid", key)
            .eq("question_id", payload.question_id)
            .maybe_single()
            .execute()
        )
        if row.data:
            interval = row.data["interval_days"]
            ease = row.data["ease_factor"]
            reps = row.data["repetitions"]
        else:
            interval, ease, reps = 1, 2.5, 0

        new_interval, new_ease, new_reps = _sm2_next(interval, ease, reps, payload.quality)
        from datetime import date, timedelta
        due = (date.today() + timedelta(days=new_interval)).isoformat()

        supabase.table("srs_schedule").upsert({
            "firebase_uid": key,
            "question_id": payload.question_id,
            "due_date": due,
            "interval_days": new_interval,
            "ease_factor": new_ease,
            "repetitions": new_reps,
            "last_quality": payload.quality,
        }, on_conflict="firebase_uid,question_id").execute()

        return {"next_due": due, "interval_days": new_interval, "ease_factor": new_ease}
    except Exception as e:
        print(f"[ERROR] SRS review error: {e}")
        raise HTTPException(500, "SRS review error")


# ══════════════════════════════════════════════════════════
# BOOKMARKS (Priority 5)
# ══════════════════════════════════════════════════════════

class BookmarkPayload(BaseModel):
    question_id: str
    note: Optional[str] = None


@router.post("/user/bookmark")
def add_bookmark(payload: BookmarkPayload, user: dict = Depends(get_current_user)):
    uid = user["uid"]
    _, firebase_uid = _resolve_uid_pair(user)
    key = firebase_uid if firebase_uid else uid
    try:
        existing = (
            supabase.table("bookmarks")
            .select("question_id")
            .eq("firebase_uid", key)
            .eq("question_id", payload.question_id)
            .limit(1)
            .execute()
        )
        already_bookmarked = bool(existing.data)
        if not already_bookmarked and not _get_subscription_cached(uid).get("is_premium"):
            current = (
                supabase.table("bookmarks")
                .select("question_id")
                .eq("firebase_uid", key)
                .limit(_FREE_BOOKMARK_LIMIT)
                .execute()
            )
            if len(current.data or []) >= _FREE_BOOKMARK_LIMIT:
                raise HTTPException(
                    403,
                    f"Free plan supports up to {_FREE_BOOKMARK_LIMIT} bookmarks. Upgrade for unlimited bookmarks.",
                )
        supabase.table("bookmarks").upsert(
            {"firebase_uid": key, "question_id": payload.question_id, "note": payload.note},
            on_conflict="firebase_uid,question_id",
        ).execute()
        return {"status": "bookmarked"}
    except HTTPException:
        raise
    except Exception as e:
        print(f"[ERROR] Bookmark failed: {e}")
        raise HTTPException(500, "Bookmark failed")


@router.delete("/user/bookmark/{question_id}")
def remove_bookmark(question_id: str, user: dict = Depends(get_current_user)):
    uid = user["uid"]
    _, firebase_uid = _resolve_uid_pair(user)
    key = firebase_uid if firebase_uid else uid
    try:
        supabase.table("bookmarks").delete().eq("firebase_uid", key).eq("question_id", question_id).execute()
        return {"status": "removed"}
    except Exception as e:
        print(f"[ERROR] Remove bookmark failed: {e}")
        raise HTTPException(500, "Remove bookmark failed")


@router.get("/user/bookmarks")
def list_bookmarks(limit: int = 50, user: dict = Depends(get_current_user)):
    uid = user["uid"]
    _, firebase_uid = _resolve_uid_pair(user)
    key = firebase_uid if firebase_uid else uid
    try:
        rows = (
            supabase.table("bookmarks")
            .select("question_id, note, created_at")
            .eq("firebase_uid", key)
            .order("created_at", desc=True)
            .limit(limit)
            .execute()
            .data or []
        )
        if not rows:
            return {"bookmarks": []}

        qids = [r["question_id"] for r in rows]
        questions = (
            supabase.table("questions")
            .select("id,question_text,option_a,option_b,option_c,option_d,correct_answer,subject,topic,exam_name,exam_year")
            .in_("id", qids)
            .execute()
            .data or []
        )
        qmap = {q["id"]: q for q in questions}
        note_map = {r["question_id"]: r.get("note") for r in rows}
        bookmarks = []
        for r in rows:
            q = qmap.get(r["question_id"])
            if q:
                bookmarks.append({**q, "bookmark_note": note_map.get(r["question_id"])})
        return {"bookmarks": bookmarks}
    except Exception as e:
        print(f"[ERROR] List bookmarks failed: {e}")
        raise HTTPException(500, "List bookmarks failed")


