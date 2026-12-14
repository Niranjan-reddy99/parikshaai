"""
Subscription/paywall logic — extracted from main.py.

Shared by both the payments router (which activates subscriptions) and
the public question routes (which gate access via _require_exam_access),
so this stays a plain helper module with no APIRouter of its own.
"""
import os
import re
import time
from datetime import datetime, timezone

from fastapi import HTTPException

from config import supabase
from papers import normalize_exam_name

_UUID_RE = re.compile(r'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$', re.I)

# Per-user subscription cache — avoids a Supabase hit on every paginated question fetch.
# Each entry is (time it stops being used, result). The server runs as several copies
# that do not share this cache, so:
#   * a Premium answer is kept at most 5 minutes and never past the plan's end time,
#     so a free day (or any plan) stops exactly when it ends on every copy;
#   * a not-Premium answer is kept 1 minute, so a free day or payment started on one
#     copy shows on the others within a minute.
_subscription_cache: dict[str, tuple[float, dict]] = {}
_SUBSCRIPTION_CACHE_TTL = 300  # 5 min, Premium answers
_SUBSCRIPTION_CACHE_TTL_FREE = 60  # 1 min, not-Premium answers

# Free-papers cache — frozenset of (exam_name_lower, year) pairs accessible on free plan.
# Derived from catalog snapshot; refreshed every 15 min.
_free_papers_cache: frozenset | None = None
_free_papers_cache_ts: float = 0.0
_FREE_PAPERS_CACHE_TTL = 900  # 15 min

_KNOWN_COMMISSION_PREFIXES = (
    "UPSC",
    "APPSC",
    "TSPSC",
    "SSC",
    "APSLPRB",
    "TSLPRB",
    "APHC",
    "TSHC",
    "IBPS",
    "RRB",
)

_PLAN_LABELS: dict[str, str] = {"half_yearly": "6 Months", "yearly": "1 Year"}
_LEGACY_PREMIUM_PLANS = {"pro", "basic", "elite"}
_PLAN_DAYS: dict[str, int] = {"half_yearly": 182, "yearly": 365}

# The free Premium day: one 24-hour trial per account, stored as plan 'trial' with an
# expiry, so every existing Premium check (papers, AI, bookmarks) treats it as Premium
# and it lapses on its own like any other plan. trial_started_at stays on the row after
# it ends, so the same account never gets a second one. It unlocks once the student has
# answered TRIAL_MIN_ANSWERS different questions (today's 10 counts), so they try Premium
# after they have seen how the app works, not in their first minute.
# The database enforces these numbers (start_free_premium_day and its trigger); the
# values here only word the replies and must match it.
TRIAL_PLAN = "trial"
TRIAL_HOURS = 24
TRIAL_MIN_ANSWERS = 10


def _normalize_payment_plan(plan: str | None) -> str:
    value = str(plan or "").strip().lower()
    if value in {"6_months", "six_months", "halfyearly", "half-yearly"}:
        value = "half_yearly"
    if value not in _PLAN_DAYS:
        raise HTTPException(400, f"Invalid plan '{value}'. Must be 'half_yearly' or 'yearly'.")
    return value


def _subscription_plan_label(plan: str | None) -> str:
    value = str(plan or "free").strip().lower()
    if value == TRIAL_PLAN:
        return "Free Premium day"
    if value in _PLAN_LABELS:
        return f"{_PLAN_LABELS[value]} Premium"
    if value in _LEGACY_PREMIUM_PLANS:
        return "Premium"
    return "Free"


def _get_subscription(firebase_uid: str) -> dict:
    """Fetch and auto-expire subscription row. Returns normalized dict.
    Accepts either a Firebase UID or a Supabase UUID — resolves mapping automatically."""
    resolved_uid = firebase_uid
    if _UUID_RE.match(firebase_uid):
        # uid is a Supabase UUID — resolve to firebase_uid via mapping
        try:
            m = supabase.table("user_id_mapping").select("firebase_uid").eq("supabase_uid", firebase_uid).maybe_single().execute()
            if m.data and m.data.get("firebase_uid"):
                resolved_uid = m.data["firebase_uid"]
        except Exception:
            pass
    try:
        r = supabase.table("user_subscriptions").select("*").eq("firebase_uid", resolved_uid).limit(1).execute()
        is_forced = os.getenv("FORCE_PREMIUM", "").lower() in ("1", "true", "yes")
        if not r.data:
            plan = "free" if not is_forced else "pro"
            return {
                "plan": plan,
                "plan_label": _subscription_plan_label(plan),
                "status": "active",
                "is_premium": is_forced,
                "plan_expires_at": None,
                "trial_available": not is_forced,
                "trial_ends_at": None,
            }
        sub = r.data[0]
        plan   = str(sub.get("plan") or "free").lower()
        status = str(sub.get("status") or "active").lower()
        expires_at = sub.get("plan_expires_at")
        # Only an account that has never had Premium gets a free day: not one that has
        # had a free day, or any plan, even one that has run out. Same rule as the
        # database function start_free_premium_day.
        trial_spent = bool(sub.get("trial_started_at")) or plan != "free" or status == "expired"
        if plan != "free" and expires_at:
            expiry = datetime.fromisoformat(str(expires_at).replace("Z", "+00:00"))
            if expiry < datetime.now(timezone.utc):
                plan = "free"
                status = "expired"
                try:
                    supabase.table("user_subscriptions").update({
                        "plan": "free", "status": "expired",
                        "updated_at": datetime.now(timezone.utc).isoformat(),
                    }).eq("firebase_uid", resolved_uid).execute()
                except Exception:
                    pass
        is_premium = (plan != "free") and (status == "active")
        if is_forced:
            is_premium = True
            plan = "pro"
        return {
            "plan": plan,
            "plan_label": _subscription_plan_label(plan),
            "status": status,
            "is_premium": is_premium,
            "plan_expires_at": expires_at,
            "trial_available": not is_premium and not trial_spent and status != "expired",
            "trial_ends_at": expires_at if is_premium and plan == TRIAL_PLAN else None,
        }
    except Exception as e:
        print(f"WARN _get_subscription({firebase_uid}): {e}")
        is_forced = os.getenv("FORCE_PREMIUM", "").lower() in ("1", "true", "yes")
        plan = "free" if not is_forced else "pro"
        return {
            "plan": plan,
            "plan_label": _subscription_plan_label(plan),
            "status": "active",
            "is_premium": is_forced,
            "plan_expires_at": None,
            "trial_available": False,
            "trial_ends_at": None,
        }


def _cache_seconds(result: dict, now: float) -> float:
    """How long this answer may be reused (see _subscription_cache)."""
    if not result.get("is_premium"):
        return _SUBSCRIPTION_CACHE_TTL_FREE
    expires_at = result.get("plan_expires_at")
    if not expires_at:
        return _SUBSCRIPTION_CACHE_TTL
    try:
        ends = datetime.fromisoformat(str(expires_at).replace("Z", "+00:00"))
        if ends.tzinfo is None:
            ends = ends.replace(tzinfo=timezone.utc)
    except ValueError:
        return _SUBSCRIPTION_CACHE_TTL_FREE
    return max(0.0, min(float(_SUBSCRIPTION_CACHE_TTL), ends.timestamp() - now))


def _get_subscription_cached(firebase_uid: str) -> dict:
    """_get_subscription with a short in-process cache to avoid a DB hit on every question page."""
    now = time.time()
    cached = _subscription_cache.get(firebase_uid)
    if cached and now < cached[0]:
        return cached[1]
    result = _get_subscription(firebase_uid)
    _subscription_cache[firebase_uid] = (now + _cache_seconds(result, now), result)
    # Evict stale entries occasionally to prevent unbounded growth.
    if len(_subscription_cache) > 5000:
        stale = [k for k, v in _subscription_cache.items() if v[0] <= now]
        for k in stale:
            del _subscription_cache[k]
    return result


def _infer_commission_from_exam_name(exam_name: str) -> str:
    upper_name = (exam_name or "").upper()
    for commission in _KNOWN_COMMISSION_PREFIXES:
        if upper_name.startswith(commission) or f" {commission} " in upper_name:
            return commission
    return upper_name.split()[0] if upper_name.split() else "GENERAL"


def _get_free_papers_set() -> frozenset:
    """Return one free (exam_name_lower, year) pair per commission."""
    global _free_papers_cache, _free_papers_cache_ts
    now = time.time()
    if _free_papers_cache is not None and (now - _free_papers_cache_ts) < _FREE_PAPERS_CACHE_TTL:
        return _free_papers_cache
    try:
        res = supabase.table("papers").select("exam_name, exam_year").execute()
        rows = res.data or []
        candidates_by_commission: dict[str, tuple[str, int]] = {}
        for row in rows:
            name = normalize_exam_name(str(row.get("exam_name") or ""))
            try:
                year = int(row.get("exam_year") or 0)
            except (TypeError, ValueError):
                year = 0
            if not name or not year:
                continue
            commission = _infer_commission_from_exam_name(name)
            current = candidates_by_commission.get(commission)
            candidate = (name, year)

            def get_sort_key(n: str, y: int) -> tuple:
                n_lower = n.lower()
                is_flagship = 0 if any(k in n_lower for k in ("prelims", "cse", "civil", "cgl", "group")) else 1
                return (is_flagship, -y, n_lower)

            if current is None or get_sort_key(name, year) < get_sort_key(current[0], current[1]):
                candidates_by_commission[commission] = candidate
        _free_papers_cache = frozenset(
            (name.lower(), year) for name, year in candidates_by_commission.values()
        )
        _free_papers_cache_ts = now
        return _free_papers_cache
    except Exception as exc:
        print(f"WARN _get_free_papers_set: {exc}")
        return _free_papers_cache or frozenset()


def invalidate_free_papers_cache() -> None:
    """Called by main.py's _invalidate_meta_cache() after admin writes that could
    change which papers are free (publish, delete, rename)."""
    global _free_papers_cache, _free_papers_cache_ts
    _free_papers_cache = None
    _free_papers_cache_ts = 0.0


def _require_exam_access(user: dict, exam_name: str | None, exam_year: int | None) -> None:
    """Raise 403 if this user cannot access the requested exam paper.
    Free users may only access one paper per commission (first exam type, latest year).
    Anonymous users (no uid) can only access free papers."""
    if not exam_name or not exam_year:
        return
    # Dev bypass: localhost with no real auth infrastructure can skip gating
    if os.getenv("DISABLE_EXAM_GATING", "").lower() in ("1", "true", "yes") or os.getenv("FORCE_PREMIUM", "").lower() in ("1", "true", "yes"):
        return
    uid = user.get("uid") if isinstance(user, dict) else None
    if uid:
        sub = _get_subscription_cached(uid)
        if sub.get("is_premium"):
            return
    if (normalize_exam_name(exam_name).lower(), exam_year) in _get_free_papers_set():
        return
    if not uid:
        raise HTTPException(401, "Login required to access this exam.")
    raise HTTPException(403, "This paper requires a premium subscription.")


def _activate_premium_subscription(firebase_uid: str, plan: str) -> str:
    uid = str(firebase_uid or "").strip()
    if not uid:
        raise HTTPException(400, "Missing firebase_uid for premium activation.")
    normalized_plan = _normalize_payment_plan(plan)
    from datetime import timedelta
    expires_at = (datetime.now(timezone.utc) + timedelta(days=_PLAN_DAYS[normalized_plan])).isoformat()
    try:
        supabase.table("user_subscriptions").upsert({
            "firebase_uid": uid,
            "plan": normalized_plan,
            "status": "active",
            "plan_expires_at": expires_at,
            "updated_at": datetime.now(timezone.utc).isoformat(),
        }, on_conflict="firebase_uid").execute()
    except Exception as exc:
        raise HTTPException(500, f"Subscription update failed: {exc}")
    _subscription_cache.pop(uid, None)
    return expires_at


_FREE_DAY_REFUSALS: dict[str, str] = {
    "already_premium": "Premium is already on for this account.",
    "used": "This account has already had its free Premium day.",
}


def _start_free_day(firebase_uid: str) -> dict:
    """Turns on the free Premium day for this account, or raises 409 with a code the app
    explains: 'already_premium', 'used' or 'need_answers' (with answered and needed).

    Every rule is checked and written by one database function,
    public.start_free_premium_day (migrations/20261214_premium_free_day.sql). It locks the
    account while it works, so two taps at once, or a payment landing at the same moment,
    can never give a second free day or replace a paid plan. A database trigger refuses
    any free day longer than 24 hours or a second one, whoever tries to write it."""
    uid = str(firebase_uid or "").strip()
    if not uid:
        raise HTTPException(400, "Missing firebase_uid for the free day.")
    try:
        res = supabase.rpc("start_free_premium_day", {"p_uid": uid}).execute()
    except Exception as exc:
        print(f"WARN _start_free_day({uid}): {exc}")
        raise HTTPException(503, "The free Premium day could not start just now. Please try again in a minute.")
    finally:
        _subscription_cache.pop(uid, None)
    reply = res.data[0] if isinstance(res.data, list) and res.data else res.data
    if not isinstance(reply, dict):
        print(f"WARN _start_free_day({uid}): unexpected reply {reply!r}")
        raise HTTPException(503, "The free Premium day could not start just now. Please try again in a minute.")
    if reply.get("ok") is True and reply.get("ends_at"):
        return {
            "plan": TRIAL_PLAN,
            "is_premium": True,
            "ends_at": str(reply["ends_at"]),
            "hours": int(reply.get("hours") or TRIAL_HOURS),
        }
    code = str(reply.get("code") or "")
    if code in _FREE_DAY_REFUSALS:
        raise HTTPException(409, {"code": code, "message": _FREE_DAY_REFUSALS[code]})
    if code == "need_answers":
        needed = int(reply.get("needed") or TRIAL_MIN_ANSWERS)
        answered = int(reply.get("answered") or 0)
        raise HTTPException(409, {
            "code": "need_answers",
            "answered": answered,
            "needed": needed,
            "message": f"Answer {needed - answered} more questions to unlock your free Premium day.",
        })
    if code == "bad_uid":
        raise HTTPException(400, "Missing firebase_uid for the free day.")
    print(f"WARN _start_free_day({uid}): unexpected reply {reply!r}")
    raise HTTPException(503, "The free Premium day could not start just now. Please try again in a minute.")
