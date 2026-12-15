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
_subscription_cache: dict[str, tuple[float, dict]] = {}
_SUBSCRIPTION_CACHE_TTL = 300  # 5 min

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



def dev_override(name: str) -> bool:
    """A local-testing switch such as FORCE_PREMIUM or DISABLE_EXAM_GATING.

    These open Premium to everyone, so they only work off Cloud Run: Cloud Run always sets
    K_SERVICE, so a switch left on the live or staging server by mistake does nothing."""
    if os.getenv("K_SERVICE"):
        return False
    return os.getenv(name, "").strip().lower() in ("1", "true", "yes")


def _normalize_payment_plan(plan: str | None) -> str:
    value = str(plan or "").strip().lower()
    if value in {"6_months", "six_months", "halfyearly", "half-yearly"}:
        value = "half_yearly"
    if value not in _PLAN_DAYS:
        raise HTTPException(400, f"Invalid plan '{value}'. Must be 'half_yearly' or 'yearly'.")
    return value


def _subscription_plan_label(plan: str | None) -> str:
    value = str(plan or "free").strip().lower()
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
        is_forced = dev_override("FORCE_PREMIUM")
        if not r.data:
            plan = "free" if not is_forced else "pro"
            return {
                "plan": plan,
                "plan_label": _subscription_plan_label(plan),
                "status": "active",
                "is_premium": is_forced,
                "plan_expires_at": None,
            }
        sub = r.data[0]
        plan   = str(sub.get("plan") or "free").lower()
        status = str(sub.get("status") or "active").lower()
        expires_at = sub.get("plan_expires_at")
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
        }
    except Exception as e:
        print(f"WARN _get_subscription({firebase_uid}): {e}")
        is_forced = dev_override("FORCE_PREMIUM")
        plan = "free" if not is_forced else "pro"
        return {
            "plan": plan,
            "plan_label": _subscription_plan_label(plan),
            "status": "active",
            "is_premium": is_forced,
            "plan_expires_at": None,
        }


def _get_subscription_cached(firebase_uid: str) -> dict:
    """_get_subscription with a 5-min in-process cache to avoid a DB hit on every question page."""
    now = time.time()
    cached = _subscription_cache.get(firebase_uid)
    if cached and (now - cached[0]) < _SUBSCRIPTION_CACHE_TTL:
        return cached[1]
    result = _get_subscription(firebase_uid)
    _subscription_cache[firebase_uid] = (now, result)
    # Evict stale entries occasionally to prevent unbounded growth.
    if len(_subscription_cache) > 5000:
        cutoff = now - _SUBSCRIPTION_CACHE_TTL
        stale = [k for k, v in _subscription_cache.items() if v[0] < cutoff]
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
    if dev_override("DISABLE_EXAM_GATING") or dev_override("FORCE_PREMIUM"):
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


def _current_premium_end(firebase_uid: str) -> datetime | None:
    """When the student's active Premium ends, if it is still running; else None.
    A failed read returns None: the payment then counts from today, never lost."""
    try:
        rows = (
            supabase.table("user_subscriptions")
            .select("status, plan_expires_at")
            .eq("firebase_uid", firebase_uid)
            .limit(1)
            .execute()
            .data
            or []
        )
    except Exception as exc:
        print(f"WARN could not read current Premium for {firebase_uid}: {exc}")
        return None
    if not rows or str(rows[0].get("status") or "").lower() != "active":
        return None
    raw = rows[0].get("plan_expires_at")
    if not raw:
        return None
    try:
        end = datetime.fromisoformat(str(raw).replace("Z", "+00:00"))
    except ValueError:
        return None
    if end.tzinfo is None:
        end = end.replace(tzinfo=timezone.utc)
    return end if end > datetime.now(timezone.utc) else None


def _activate_premium_subscription(firebase_uid: str, plan: str) -> str:
    uid = str(firebase_uid or "").strip()
    if not uid:
        raise HTTPException(400, "Missing firebase_uid for premium activation.")
    normalized_plan = _normalize_payment_plan(plan)
    from datetime import timedelta
    # A student who buys again while Premium is still running gets the new days
    # on top of the days they have left, not from today.
    start = _current_premium_end(uid) or datetime.now(timezone.utc)
    expires_at = (start + timedelta(days=_PLAN_DAYS[normalized_plan])).isoformat()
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
