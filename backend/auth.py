"""
Authentication and authorization — extracted from main.py.

Two auth paths:
  - get_current_user / optional_user: student-facing, Supabase JWT (new)
    with a Firebase JWT fallback (legacy, not-yet-migrated accounts).
  - verify_admin: either the X-Admin-Key header (restricted to literal
    localhost TCP peers — cannot be spoofed via headers) or a Bearer JWT
    whose email is in ADMIN_EMAILS.
"""
import collections
import concurrent.futures
import os
import secrets
import threading
import time
from datetime import datetime, timezone

import jwt
from fastapi import Depends, Header, HTTPException, Request

from config import supabase, verify_firebase_token

# ── Per-UID scraping rate limit ─────────────────────────────────────────────
# 1200 requests per 10-minute window (legitimate heavy users do 120q practice
# = 300+ requests easily).
_UID_WINDOW_SECONDS = 600
_UID_MAX_REQUESTS = 1200
_uid_rate_store: dict[str, collections.deque] = {}
_uid_rate_lock = threading.Lock()


def _check_uid_rate_limit(uid: str) -> None:
    now = time.time()
    with _uid_rate_lock:
        window = _uid_rate_store.setdefault(uid, collections.deque())
        while window and window[0] < now - _UID_WINDOW_SECONDS:
            window.popleft()
        window.append(now)
        count = len(window)
    if count > _UID_MAX_REQUESTS:
        print(f"[SCRAPER DETECTED] uid={uid} requests={count} window={_UID_WINDOW_SECONDS}s — blocked")
        raise HTTPException(429, "Too many requests. Please slow down.")


# ── Admin allowlist ──────────────────────────────────────────────────────────
_raw_admin_key = os.getenv("ADMIN_API_KEY")
if not _raw_admin_key:
    raise RuntimeError("ADMIN_API_KEY env var is not set — refusing to start without it")
ADMIN_API_KEY = _raw_admin_key
ADMIN_EMAILS = {
    email.strip().lower()
    for email in os.getenv("ADMIN_EMAILS", "").split(",")
    if email.strip()
}


# ── Dependencies ─────────────────────────────────────────

# Firebase token cache — avoids a Google network round-trip on every request.
# Tokens are valid for 1 hour; we cache decoded claims for 5 minutes.
_token_cache: dict[str, tuple[float, dict]] = {}
_TOKEN_CACHE_TTL = 300  # 5 minutes
_token_cache_lock = threading.Lock()

def _verify_firebase_token_cached(token: str) -> dict:
    now = time.time()
    with _token_cache_lock:
        cached = _token_cache.get(token)
        if cached and (now - cached[0]) < _TOKEN_CACHE_TTL:
            return cached[1]
    claims = verify_firebase_token(token)  # network call to Google
    with _token_cache_lock:
        _token_cache[token] = (now, claims)
        # Evict stale entries if cache grows too large
        if len(_token_cache) > 10000:
            cutoff = now - _TOKEN_CACHE_TTL
            stale = [k for k, v in _token_cache.items() if v[0] < cutoff]
            for k in stale:
                del _token_cache[k]
    return claims


# Supabase JWT cache — same TTL pattern as Firebase cache above.
_sb_token_cache: dict[str, tuple[float, dict]] = {}
_sb_token_cache_lock = threading.Lock()

# JWKS client for local Supabase JWT verification (avoids /auth/v1/user API call
# which was returning 403 when gotrue sent the service key as Bearer instead of
# the user's JWT). PyJWKClient fetches and caches keys from Supabase's JWKS endpoint.
_sb_jwks_client: jwt.PyJWKClient | None = None
_sb_jwks_lock = threading.Lock()

def _get_sb_jwks_client() -> jwt.PyJWKClient:
    global _sb_jwks_client
    if _sb_jwks_client is None:
        with _sb_jwks_lock:
            if _sb_jwks_client is None:
                from jwt import PyJWKClient
                from config import SUPABASE_URL
                _sb_jwks_client = PyJWKClient(
                    f"{SUPABASE_URL}/auth/v1/.well-known/jwks.json",
                    cache_keys=True,
                )
    return _sb_jwks_client


def _verify_supabase_token_cached(token: str) -> dict | None:
    """Verify a Supabase JWT locally via JWKS — no API call, no 403."""
    now = time.time()
    with _sb_token_cache_lock:
        cached = _sb_token_cache.get(token)
        if cached and (now - cached[0]) < _TOKEN_CACHE_TTL:
            return cached[1]
    try:
        jwks = _get_sb_jwks_client()
        signing_key = jwks.get_signing_key_from_jwt(token)
        payload = jwt.decode(
            token,
            signing_key.key,
            # Only the public-key algorithms Supabase's JWKS publishes. HS256 is never
            # accepted here, so a token cannot be signed with a public key as its secret.
            algorithms=["ES256", "RS256"],
            options={"verify_exp": True, "verify_aud": False},
        )
        uid = payload.get("sub")
        if not uid:
            return None
        user_meta = payload.get("user_metadata") or {}
        name = (
            user_meta.get("full_name")
            or user_meta.get("name")
            or ""
        ).strip()
        # How the account signs in. app_metadata and is_anonymous are set by Supabase
        # itself (a student cannot change them), so the free Premium day can trust them.
        app_meta = payload.get("app_metadata") or {}
        providers = [str(p) for p in (app_meta.get("providers") or []) if p]
        if app_meta.get("provider") and str(app_meta["provider"]) not in providers:
            providers.append(str(app_meta["provider"]))
        result = {
            "uid": uid,
            "email": payload.get("email", ""),
            "name": name,
            "auth_provider": "supabase",
            "sign_in_providers": providers,
            "is_anonymous": bool(payload.get("is_anonymous")),
        }
        with _sb_token_cache_lock:
            _sb_token_cache[token] = (now, result)
            if len(_sb_token_cache) > 10000:
                cutoff = now - _TOKEN_CACHE_TTL
                stale = [k for k, v in _sb_token_cache.items() if v[0] < cutoff]
                for k in stale:
                    del _sb_token_cache[k]
        return result
    except Exception as e:
        print(f"WARN _verify_supabase_token_cached failed: {type(e).__name__}: {e}")
        return None


_uid_backfill_done: set[str] = set()  # in-process skip set; reset on redeploy (acceptable)
# Bounded pool for backfill work — a burst of first-time-ever Supabase logins used to
# spawn one raw, uncapped OS thread per request (threading.Thread(...).start()), which
# under concurrent load competed with the main request thread pool for the same shared
# CPU. A small bounded pool keeps that burst from ever spawning more than a handful of
# threads at once.
_backfill_executor = concurrent.futures.ThreadPoolExecutor(max_workers=8, thread_name_prefix="uid-backfill")

def _backfill_uid_mapping(supabase_uid: str, email: str, display_name: str = "") -> None:
    """Upsert supabase_uid in user_id_mapping on first Supabase login per process lifetime.
    - Firebase-exported users: updates supabase_uid on their existing row → OR query links old attempts.
    - Missed/new users: inserts a row (firebase_uid = supabase_uid placeholder) so future attempts are tracked.
    """
    if supabase_uid in _uid_backfill_done:
        return
    try:
        clean_email = email.lower().strip()
        now_iso = datetime.now(timezone.utc).isoformat()
        update_data: dict = {"supabase_uid": supabase_uid, "migrated_at": now_iso}
        if display_name:
            update_data["display_name"] = display_name
        # Update any existing row for this email (idempotent — works whether supabase_uid was NULL or already set)
        res = supabase.table("user_id_mapping").update(update_data).eq("email", clean_email).execute()
        # No row existed for this email → insert so the user is tracked going forward
        if not res.data:
            supabase.table("user_id_mapping").insert({
                "firebase_uid": supabase_uid,  # placeholder PK; real firebase_uid unknown
                "email": clean_email,
                "supabase_uid": supabase_uid,
                "display_name": display_name or None,
                "migrated_at": now_iso,
            }).execute()
        _uid_backfill_done.add(supabase_uid)
    except Exception as e:
        print(f"WARN _backfill_uid_mapping failed uid={supabase_uid}: {e}")


# supabase_uid -> resolved firebase_uid. Only ever caches a real (non-None) result —
# an unresolved mapping (backfill thread hasn't landed yet) must keep being retried,
# but once resolved this mapping is effectively permanent, so unlike the token cache
# there's no TTL: every request for an already-resolved user skipped a DB round trip
# entirely instead of re-querying user_id_mapping every single time. Confirmed via
# load test (2026-08-06): re-running the same already-resolved users cut /attempt
# p50 latency roughly in half versus their first-ever request.
_uid_pair_cache: dict[str, str] = {}
_uid_pair_cache_lock = threading.Lock()


def _resolve_uid_pair(user: dict) -> tuple[str, str | None]:
    """For Supabase users: returns (supabase_uid, firebase_uid | None).
    For Firebase users: returns (firebase_uid, firebase_uid).
    Makes one DB lookup only for Supabase users to resolve the mapping, cached
    in-process afterward.

    Race condition safety: if _backfill_uid_mapping thread hasn't completed yet on
    first Supabase login, falls back to email lookup so historical data is never lost.
    """
    uid = user["uid"]
    if user.get("auth_provider") != "supabase":
        return uid, uid
    with _uid_pair_cache_lock:
        cached = _uid_pair_cache.get(uid)
    if cached:
        return uid, cached
    try:
        mapping = supabase.table("user_id_mapping").select("firebase_uid").eq("supabase_uid", uid).maybe_single().execute()
        if mapping.data:
            firebase_uid = mapping.data.get("firebase_uid")
            if firebase_uid:
                with _uid_pair_cache_lock:
                    _uid_pair_cache[uid] = firebase_uid
            return uid, firebase_uid
        # Backfill thread may not have finished yet — try resolving by email
        email = (user.get("email") or "").lower().strip()
        if email:
            by_email = supabase.table("user_id_mapping").select("firebase_uid").eq("email", email).maybe_single().execute()
            if by_email.data:
                firebase_uid = by_email.data.get("firebase_uid")
                if firebase_uid:
                    with _uid_pair_cache_lock:
                        _uid_pair_cache[uid] = firebase_uid
                return uid, firebase_uid
    except Exception:
        pass
    return uid, None


def signed_in_with_google(user: dict) -> bool:
    """True when the account signs in with Google. The app only offers Google sign-in;
    an account made any other way (email and password, anonymous) can only come from
    someone calling Supabase directly, often to make many accounts, so it gets no free
    Premium day. Uses only values the login provider sets, never ones the student sends."""
    if not isinstance(user, dict):
        return False
    if user.get("auth_provider") == "supabase":
        return not user.get("is_anonymous") and "google" in (user.get("sign_in_providers") or [])
    firebase_claims = user.get("firebase") or {}
    return isinstance(firebase_claims, dict) and firebase_claims.get("sign_in_provider") == "google.com"


def ensure_uid_mapping(user: dict) -> None:
    """Links a Supabase login to the student's account row now, instead of in the
    background, so a write that must land where Premium checks read (the free day)
    never races the first sign-in."""
    if user.get("auth_provider") != "supabase":
        return
    uid = user.get("uid")
    email = user.get("email")
    if uid and email and uid not in _uid_backfill_done:
        _backfill_uid_mapping(uid, email, user.get("name", ""))


def get_current_user(authorization: str = Header(None)) -> dict:
    """Verify token — tries Supabase JWT first, falls back to Firebase.
    On first Supabase login, auto-fills supabase_uid in user_id_mapping."""
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(401, "Missing Authorization header")
    token = authorization.split("Bearer ")[1]

    # Try Supabase JWT first (new auth path)
    sb_user = _verify_supabase_token_cached(token)
    if sb_user:
        if uid := sb_user.get("uid"):
            _check_uid_rate_limit(uid)
        # Backfill mapping table on first Supabase login (no-op if already done)
        if email := sb_user.get("email"):
            _backfill_executor.submit(_backfill_uid_mapping, sb_user["uid"], email, sb_user.get("name", ""))
        return sb_user

    # Fall back to Firebase JWT (existing users not yet migrated)
    try:
        user = _verify_firebase_token_cached(token)
        user.setdefault("auth_provider", "firebase")
        if uid := user.get("uid"):
            _check_uid_rate_limit(uid)
        return user
    except HTTPException:
        raise
    except ValueError as e:
        raise HTTPException(401, str(e))


def optional_user(authorization: str = Header(None)) -> dict:
    """Like get_current_user but returns {} instead of 401 for missing/invalid tokens."""
    if not authorization or not authorization.startswith("Bearer "):
        return {}
    token = authorization.split("Bearer ")[1]
    sb_user = _verify_supabase_token_cached(token)
    if sb_user:
        return sb_user
    try:
        user = _verify_firebase_token_cached(token)
        user.setdefault("auth_provider", "firebase")
        return user
    except ValueError:
        return {}


async def verify_admin(
    request: Request,
    x_admin_key: str = Header(None),
    authorization: str = Header(None),
):
    """Allow either backend-only API key auth or Firebase-authenticated admins."""
    if x_admin_key and ADMIN_API_KEY and secrets.compare_digest(x_admin_key, ADMIN_API_KEY):
        # Key auth restricted to direct localhost connections only.
        # request.client.host is the actual TCP peer — cannot be spoofed via headers.
        direct_ip = request.client.host if request.client else "unknown"
        if direct_ip not in {"127.0.0.1", "::1"}:
            raise HTTPException(403, "API key auth is only permitted from localhost.")
        return {"auth_mode": "api_key"}

    if authorization and authorization.startswith("Bearer "):
        token = authorization.split("Bearer ", 1)[1].strip()
        if not token:
            raise HTTPException(403, "Missing admin bearer token")

        # Try Supabase JWT first (web/PWA admin login via Supabase OAuth)
        claims = _verify_supabase_token_cached(token)
        if not claims:
            # Fall back to Firebase JWT (legacy — old Android admin sessions)
            try:
                claims = verify_firebase_token(token)
            except ValueError as e:
                raise HTTPException(401, str(e))

        email = str(claims.get("email") or "").strip().lower()
        if not ADMIN_EMAILS:
            raise HTTPException(
                403,
                "ADMIN_EMAILS is not configured on the backend.",
            )
        if not email or email not in ADMIN_EMAILS:
            raise HTTPException(403, "Signed-in user is not allowed to access admin routes.")
        return claims

    raise HTTPException(403, "Invalid admin authentication")
