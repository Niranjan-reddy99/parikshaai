"""
Subscription/paywall logic — extracted from main.py.

Shared by both the payments router (which activates subscriptions) and
the public question routes (which gate access via _require_exam_access),
so this stays a plain helper module with no APIRouter of its own.
"""
import os
import re
import time
import threading
from datetime import datetime, timezone

from fastapi import HTTPException

from config import supabase
from papers import normalize_exam_name

_UUID_RE = re.compile(r'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$', re.I)

# Per-user subscription cache — avoids a Supabase hit on every paginated question fetch.
_subscription_cache: dict[str, tuple[float, dict]] = {}
_SUBSCRIPTION_CACHE_TTL = 300  # 5 min
_subscription_cache_lock = threading.RLock()
_subscription_cache_epoch = 0
_subscription_aliases: dict[str, str] = {}


def _invalidate_subscription_cache(*uids: str) -> None:
    """Evict both login identities; an in-flight old read must not refill them."""
    global _subscription_cache_epoch
    from auth import _uid_pair_cache, _uid_pair_cache_lock
    identities = set(uids)
    with _uid_pair_cache_lock:
        for login_uid, legacy_uid in _uid_pair_cache.items():
            if login_uid in identities or legacy_uid in identities:
                identities.update((login_uid, legacy_uid))
    with _subscription_cache_lock:
        for login_uid, legacy_uid in _subscription_aliases.items():
            if login_uid in identities or legacy_uid in identities:
                identities.update((login_uid, legacy_uid))
        _subscription_cache_epoch += 1
        for uid in identities:
            _subscription_cache.pop(uid, None)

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
    """Read subscription status without modifying membership records.
    Accepts either a Firebase UID or a Supabase UUID — resolves mapping automatically."""
    resolved_uid = firebase_uid
    if _UUID_RE.match(firebase_uid):
        # uid is a Supabase UUID — resolve to firebase_uid via mapping
        try:
            m = supabase.table("user_id_mapping").select("firebase_uid").eq("supabase_uid", firebase_uid).maybe_single().execute()
            if m.data and m.data.get("firebase_uid"):
                resolved_uid = m.data["firebase_uid"]
                with _subscription_cache_lock:
                    _subscription_aliases[firebase_uid] = resolved_uid
                    if len(_subscription_aliases) > 5000:
                        _subscription_aliases.pop(next(iter(_subscription_aliases)))
        except Exception as exc:
            raise HTTPException(503, "Membership could not be checked. Please retry shortly.") from exc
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
                # A read must never overwrite a renewal committed after this query.
                # Calculate expiry for this response; retain the stored paid history.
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
    except Exception as exc:
        # An unavailable database is not evidence that a paying user is free.
        # Raising prevents a false-free result from entering the membership cache.
        raise HTTPException(503, "Membership could not be checked. Please retry shortly.") from exc


def _get_subscription_cached(firebase_uid: str, *, force_refresh: bool = False) -> dict:
    """_get_subscription with a 5-min in-process cache to avoid a DB hit on every question page."""
    now = time.time()
    with _subscription_cache_lock:
        epoch = _subscription_cache_epoch
        cached = _subscription_cache.get(firebase_uid)
    if not force_refresh and cached and (now - cached[0]) < _SUBSCRIPTION_CACHE_TTL:
        # Do not retain premium beyond its actual paid expiry.
        expiry = cached[1].get('plan_expires_at')
        if not cached[1].get('is_premium') or not expiry or datetime.fromisoformat(str(expiry).replace('Z', '+00:00')) > datetime.now(timezone.utc):
            return cached[1]
    result = _get_subscription(firebase_uid)
    with _subscription_cache_lock:
        if epoch == _subscription_cache_epoch:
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
    _invalidate_subscription_cache(uid)
    return expires_at
