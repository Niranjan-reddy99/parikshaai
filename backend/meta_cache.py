"""
Public catalog/feed/meta caching + admin quality-reporting — extracted from main.py.

Two things live together here because they're tightly coupled: the
in-process caches that serve public catalog/feed/question-meta endpoints,
and the admin-side publish-gate/repair-queue/exam-quality reporting that
reads the same underlying question data. Not routes — a shared service
module that both main.py's remaining public routes and a future admin
router import from.
"""
import json
import os
import re
import threading
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

from fastapi import HTTPException

import logging

from config import supabase
from extraction_cleanup import clean_extracted_question
from routers.engagement import invalidate_leaderboard_cache
from subscriptions import invalidate_free_papers_cache

meta_cache_logger = logging.getLogger("public_meta.cache")
meta_db_logger = logging.getLogger("public_meta.db")

# Admin actions (publish, upload, edit, reject) run against whichever backend
# process handled the request — for local admin work against the production
# database, that's a local dev process, never the separately-running production
# Render service. _invalidate_meta_cache() below only clears the calling
# process's own in-memory cache, which (unlike most caches here) has NO TTL —
# production's catalog_summary cache is served from memory forever once
# populated, until the process restarts. Without this, a paper published via
# local admin would never appear on the live site short of a production
# redeploy. Set PRODUCTION_API_URL only on backend instances whose database
# is the shared production one but which are NOT themselves the production
# deployment (i.e. local dev) — production's own env should leave this unset,
# so it never tries to notify itself.
_PRODUCTION_API_URL = os.getenv("PRODUCTION_API_URL", "").rstrip("/")


def _notify_production_cache_invalidate() -> None:
    if not _PRODUCTION_API_URL:
        return

    def _fire():
        try:
            import httpx
            admin_key = os.getenv("ADMIN_API_KEY", "")
            if not admin_key:
                return
            httpx.post(
                f"{_PRODUCTION_API_URL}/admin/invalidate-cache",
                headers={"X-Admin-Key": admin_key},
                timeout=10,
            )
            meta_cache_logger.info("[public-meta] notified production to invalidate its cache")
        except Exception as e:
            meta_cache_logger.warning(f"[public-meta] failed to notify production cache invalidate: {e}")

    threading.Thread(target=_fire, daemon=True, name="prod-cache-notify").start()


def _admin_disable_paper_locks() -> bool:
    return os.getenv("ADMIN_DISABLE_PAPER_LOCKS", "").strip().lower() in {"1", "true", "yes", "on"}
from papers import (
    get_latest_paper_for_exam,
    latest_live_exam_keys,
    latest_live_paper_ids,
    normalize_exam_name,
    public_paper_ids,
)
from canonical_taxonomy import apply_canonical_taxonomy
from public_metadata_helpers import (
    build_catalog_from_meta,
    build_exam_paper_manifest_from_rows,
    build_feed_from_meta,
    prefer_current_public_manifest_rows,
    public_row_identity,
    row_matches_search,
)
from public_metadata_queries import (
    collect_public_exam_rows,
    collect_public_question_meta_rows,
    build_exam_paper_manifest,
    stream_public_exam_page,
)
from subscriptions import _get_free_papers_set

# ── In-process metadata cache ─────────────────────────────
# /questions/meta is called on every user login. Cache the result for
# 2 minutes so 100 simultaneous logins = 1 Supabase query, not 100.
_meta_cache: dict | None = None
_meta_cache_ts: float = 0.0
_META_CACHE_TTL = 900  # seconds
_catalog_cache: dict | None = None
_catalog_cache_ts: float = 0.0
_catalog_summary_cache: dict | None = None
_catalog_summary_cache_ts: float = 0.0
_commission_catalog_detail_cache: dict[str, dict] = {}
_feed_cache: dict | None = None
_feed_cache_ts: float = 0.0
# Each instance re-reads the one-row feed_summary this often, so a rebuild made by
# any instance (publish, /meta/warm after a deploy) reaches all of them.
_FEED_MEMORY_TTL_S = 600
_meta_snapshot_lock = threading.Lock()
_meta_warm_thread: threading.Thread | None = None
_PUBLIC_META_CACHE_FILE = Path(__file__).parent / "cache" / "public_meta_snapshot.json"
_admin_meta_cache: list | None = None
_admin_meta_cache_ts: float = 0.0
_practice_ready_present_cache: bool | None = None
_practice_ready_present_cache_ts: float = 0.0
_ADMIN_META_CACHE_TTL = 30  # seconds — shorter so admin sees fresh data sooner
_publish_gate_cache: dict | None = None
_publish_gate_cache_ts: float = 0.0
_PUBLISH_GATE_TTL = 120  # seconds
_topic_bucket_cache: dict[tuple[bool, str, str], tuple[float, list[dict]]] = {}
_TOPIC_BUCKET_CACHE_TTL = 600  # 10 minutes — topics change rarely during a session
_topic_first_page_cache: dict[tuple[str, str, int], tuple[float, dict]] = {}
_TOPIC_FIRST_PAGE_CACHE_TTL = 900  # 15 minutes — first topic page is the critical UX path
# Per-exam question cache — keyed by (exam_name, exam_year, is_admin).
# Avoids hitting Supabase on every exam open; TTL 5 min (admin) / 10 min (public).
_exam_qs_cache: dict[tuple[str, int, bool], tuple[float, list[dict]]] = {}
_EXAM_QS_CACHE_TTL_ADMIN  = 300   # 5 min
_EXAM_QS_CACHE_TTL_PUBLIC = 600   # 10 min

# Exam paper manifest cache — keyed by (exam_name, exam_year).
# Caches the final JSON response of /meta/exam-papers; TTL 5 min.
_exam_paper_manifest_cache: dict[tuple[str, int], tuple[float, dict]] = {}
_EXAM_PAPER_MANIFEST_CACHE_TTL = 300  # 5 min

_stats_cache: dict | None = None
_stats_cache_ts: float = 0.0
_STATS_CACHE_TTL = 300  # 5 minutes


def get_stats_cache() -> tuple[dict | None, float]:
    """Called by main.py's get_stats(). A plain `from meta_cache import
    _stats_cache` would snapshot the value at import time (None) and never
    see later updates — imported names aren't live references for
    reassigned scalars/dicts-or-None, only for objects that are mutated
    in place. A function call re-reads the current module attribute."""
    return _stats_cache, _stats_cache_ts


def set_stats_cache(value: dict, ts: float) -> None:
    global _stats_cache, _stats_cache_ts
    _stats_cache = value
    _stats_cache_ts = ts


def get_admin_meta_cache() -> tuple[list | None, float]:
    """Same reasoning as get_stats_cache."""
    return _admin_meta_cache, _admin_meta_cache_ts


def set_admin_meta_cache(value: list, ts: float) -> None:
    global _admin_meta_cache, _admin_meta_cache_ts
    _admin_meta_cache = value
    _admin_meta_cache_ts = ts

# Leaderboard cache, user-stats cache, and free-papers/subscription cache
# all moved to routers/engagement.py and subscriptions.py.

# In-process explanation cache — keyed by question_id. Explanations never change once generated.
# TTL=1h. Evicted on admin delete/repair. Eliminates DB hit for popular questions.
_explanation_text_cache: dict[str, tuple[float, str, str]] = {}  # question_id → (ts, text, source)
_EXPLANATION_CACHE_TTL = 3600  # 1 hour

_REUPLOAD_STRUCTURAL_THRESHOLD_MIN = 3
_REUPLOAD_STRUCTURAL_THRESHOLD_PCT = 0.05
_question_supported_columns_cache: set[str] | None = None
# Cached set of publishable paper IDs — avoids hitting papers table on every /questions call.
_publishable_paper_ids_cache: set[str] | None = None
_publishable_paper_ids_cache_ts: float = 0.0

_free_paper_ids_cache: set[str] | None = None
_free_paper_ids_cache_ts: float = 0.0
_FREE_PAPER_IDS_TTL = 300  # 5 min
_PUBLISHABLE_PAPER_IDS_TTL = 60  # seconds

_DEVANAGARI_RE = re.compile(r'[\u0900-\u097F]')
_TELUGU_RE = re.compile(r'[\u0C00-\u0C7F]')
_MATCH_CODE_OPT_RE = re.compile(
    r'^\s*(?:'
    r'(?:\d+\s*[-–]\s*[A-D](?:\s*,\s*\d+\s*[-–]\s*[A-D]){1,7})'
    r'|'
    r'(?:[A-D]\s*[-–]\s*\d+(?:\s*,\s*[A-D]\s*[-–]\s*\d+){1,7})'
    r')\s*$',
    re.IGNORECASE,
)

def _public_include_all_questions() -> bool:
    raw = os.getenv("PUBLIC_INCLUDE_ALL_QUESTIONS", "0").strip().lower()
    return raw not in {"0", "false", "no", "off"}


def _get_publishable_paper_ids() -> set[str]:
    """Return cached set of latest live paper IDs. Refreshes every 60 s."""
    global _publishable_paper_ids_cache, _publishable_paper_ids_cache_ts
    if _public_include_all_questions():
        return set()
    now = time.time()
    if _publishable_paper_ids_cache is not None and (now - _publishable_paper_ids_cache_ts) < _PUBLISHABLE_PAPER_IDS_TTL:
        return _publishable_paper_ids_cache
    ids = latest_live_paper_ids(sb=supabase)
    _publishable_paper_ids_cache = ids
    _publishable_paper_ids_cache_ts = now
    return ids


_COMMISSION_LABELS: dict[str, str] = {
    "UPSC": "Civil Services",
    "APPSC": "Andhra Pradesh",
    "TSPSC": "Telangana",
    "TSLPRB": "TS Police",
    "APSLPRB": "AP Police",
    "APHC": "AP High Court",
    "TSHC": "TS High Court",
    "SSC": "Staff Selection",
    "IBPS": "Banking",
    "RRB": "Railways",
    "AP": "AP Govt",
    "TS": "TS Govt",
}

_COMMISSION_LOGOS: dict[str, str] = {
    "UPSC": "/assets/commission-emblems/upsc.png",
    "APPSC": "/assets/commission-emblems/appsc.png",
    "TSPSC": "/assets/commission-emblems/tspsc.jpg",
    "TSLPRB": "/assets/commission-emblems/tslprb.png",
    "APSLPRB": "/assets/commission-emblems/apslprb.png",
}

_FALLBACK_CATALOG_COMMISSIONS = ["UPSC", "APPSC", "TSPSC", "TSLPRB", "APSLPRB"]
_CATALOG_COMMISSION_ORDER = ["UPSC", "APPSC", "TSPSC", "TSLPRB", "APSLPRB", "APHC", "TSHC", "SSC", "IBPS", "RRB", "AP", "TS"]


def _fallback_catalog_summary() -> dict[str, Any]:
    return {
        "total_questions": 0,
        "commissions": [
            {
                "commission": commission,
                "full_name": _COMMISSION_LABELS.get(commission, commission),
                "questions": 0,
                "years": 0,
                "papers": 0,
                "logo": _COMMISSION_LOGOS.get(commission),
            }
            for commission in _FALLBACK_CATALOG_COMMISSIONS
        ],
        "stale": True,
    }



def _catalog_summary_from_full_catalog(catalog: dict[str, Any] | None) -> dict[str, Any] | None:
    """Build the lightweight catalog summary from an already available full catalog.

    This is intentionally a pure in-memory transformation. It must not trigger
    the expensive public metadata rebuild path.
    """
    if not isinstance(catalog, dict):
        return None

    commission_map = catalog.get("commission_map") or {}
    if not isinstance(commission_map, dict) or not commission_map:
        return None

    order = ["UPSC", "APPSC", "TSPSC", "TSLPRB", "APSLPRB", "APHC", "TSHC", "SSC", "IBPS", "RRB", "AP", "TS"]
    commissions: list[dict[str, Any]] = []
    total_questions = 0

    for commission, exams in commission_map.items():
        commission_key = str(commission or "").strip().upper()
        if not commission_key or not isinstance(exams, dict):
            continue

        years: set[int] = set()
        questions = 0
        papers = 0

        for info in exams.values():
            if not isinstance(info, dict):
                continue
            papers += 1
            questions += int(info.get("count") or 0)
            for year in info.get("years") or []:
                try:
                    year_num = int(year)
                except (TypeError, ValueError):
                    continue
                if year_num > 0:
                    years.add(year_num)

        if questions <= 0 and papers <= 0:
            continue

        total_questions += questions
        sort_order = order.index(commission_key) if commission_key in order else len(order)
        commissions.append({
            "commission": commission_key,
            "full_name": _COMMISSION_LABELS.get(commission_key, str(commission)),
            "questions": questions,
            "years": len(years),
            "papers": papers,
            "logo": _COMMISSION_LOGOS.get(commission_key),
            "_sort_order": sort_order,
        })

    if not commissions:
        return None

    commissions.sort(key=lambda item: (int(item.get("_sort_order") or 0), str(item.get("commission") or "")))
    for item in commissions:
        item.pop("_sort_order", None)

    return {
        "total_questions": total_questions,
        "commissions": commissions,
    }


def update_catalog_summary_in_db(force_rebuild: bool = False) -> None:
    """Materialize public catalog/feed metadata for fast user-facing reads.

    force_rebuild=True forces a real Supabase re-read before materializing —
    without it, this just re-persists whatever is already sitting in the
    in-process _meta_cache/_catalog_cache/_feed_cache (which _invalidate_meta_cache()
    deliberately does NOT clear, so it can still look "stale but consistent"
    after a real newly-published paper). Admin-triggered refreshes (publish,
    explicit cache invalidation) should always pass True.
    """
    global _catalog_summary_cache, _catalog_summary_cache_ts, _commission_catalog_detail_cache, _feed_cache, _feed_cache_ts
    try:
        snapshot = _get_public_meta_snapshot(force_rebuild=force_rebuild)
        catalog = snapshot.get("catalog") or {}
        commission_map = catalog.get("commission_map") or {}
        feed = snapshot.get("feed") or {}

        summary_payloads = []
        detail_payloads = []

        now_iso = datetime.now(timezone.utc).isoformat()
        for commission, exams in commission_map.items():
            years = set()
            questions = 0
            for info in exams.values():
                questions += int(info.get("count") or 0)
                for year in info.get("years") or []:
                    try:
                        year_num = int(year)
                    except (TypeError, ValueError):
                        continue
                    if year_num > 0:
                        years.add(year_num)

            commission_upper = commission.upper()
            idx = _CATALOG_COMMISSION_ORDER.index(commission_upper) if commission_upper in _CATALOG_COMMISSION_ORDER else len(_CATALOG_COMMISSION_ORDER)
            summary_payloads.append({
                "commission": commission_upper,
                "full_name": _COMMISSION_LABELS.get(commission_upper, commission),
                "questions": questions,
                "years": len(years),
                "papers": len(exams),
                "logo": _COMMISSION_LOGOS.get(commission_upper),
                "sort_order": idx,
                "updated_at": now_iso,
            })
            detail_payloads.append({
                "commission": commission_upper,
                "full_name": _COMMISSION_LABELS.get(commission_upper, commission),
                "questions": questions,
                "years": len(years),
                "papers": len(exams),
                "logo": _COMMISSION_LOGOS.get(commission_upper),
                "sort_order": idx,
                "exam_map": exams,
                "updated_at": now_iso,
            })

        summary_payloads.sort(key=lambda x: x["sort_order"])
        detail_payloads.sort(key=lambda x: x["sort_order"])
        if summary_payloads:
            active_commissions = [p["commission"] for p in summary_payloads]
            try:
                supabase.table("catalog_summary").delete().not_.in_("commission", active_commissions).execute()
                supabase.table("catalog_commission_details").delete().not_.in_("commission", active_commissions).execute()
            except Exception as prune_err:
                print(f"[catalog_summary] Stale commission prune warning: {prune_err}")

            supabase.table("catalog_summary").upsert(summary_payloads).execute()
            supabase.table("catalog_commission_details").upsert(detail_payloads).execute()
            supabase.table("feed_summary").upsert({
                "id": "public",
                "total_questions": int(feed.get("total_questions") or snapshot.get("questions_meta", {}).get("total") or 0),
                "payload": feed,
                "updated_at": now_iso,
            }).execute()
            _catalog_summary_cache = {
                "total_questions": sum(int(item.get("questions") or 0) for item in summary_payloads),
                "commissions": [
                    {
                        "commission": item["commission"],
                        "full_name": item["full_name"],
                        "questions": item["questions"],
                        "years": item["years"],
                        "papers": item["papers"],
                        "logo": item.get("logo"),
                    }
                    for item in summary_payloads
                ],
            }
            _catalog_summary_cache_ts = time.time()
            _commission_catalog_detail_cache = {
                item["commission"].upper(): {
                    "commission": item["commission"],
                    "full_name": item["full_name"],
                    "questions": item["questions"],
                    "years": item["years"],
                    "papers": item["papers"],
                    "exam_map": item["exam_map"],
                }
                for item in detail_payloads
            }
            _feed_cache = feed
            _feed_cache_ts = time.time()
            meta_cache_logger.info(
                "[public-meta] materialized catalog_summary=%d commission_details=%d feed_subjects=%d",
                len(summary_payloads),
                len(detail_payloads),
                len(feed.get("subjects") or []),
            )
    except Exception as e:
        print(f"[public_meta] Failed to materialize public metadata in DB: {e}")


def _read_catalog_summary_from_db() -> dict[str, Any] | None:
    """Return the lightweight /meta/catalog payload from catalog_summary.

    This avoids rebuilding the full public metadata snapshot when the public
    home page only needs commission-level cards.
    """
    try:
        result = (
            supabase.table("catalog_summary")
            .select("commission,full_name,questions,years,papers,logo,sort_order")
            .order("sort_order", desc=False)
            .order("commission", desc=False)
            .execute()
        )
        rows = result.data or []
        if not rows:
            return None

        commissions = []
        total_questions = 0
        for row in rows:
            commission = str(row.get("commission") or "").strip().upper()
            if not commission:
                continue
            questions = int(row.get("questions") or 0)
            total_questions += questions
            commissions.append({
                "commission": commission,
                "full_name": row.get("full_name") or _COMMISSION_LABELS.get(commission, commission),
                "questions": questions,
                "years": int(row.get("years") or 0),
                "papers": int(row.get("papers") or 0),
                "logo": row.get("logo"),
            })

        if not commissions:
            return None
        return {
            "total_questions": total_questions,
            "commissions": commissions,
        }
    except Exception as e:
        print(f"[catalog_summary] Read failed, falling back to metadata snapshot: {e}")
        return None


def _read_commission_catalog_detail_from_db(commission: str) -> dict[str, Any] | None:
    """Return one precomputed commission catalog from catalog_commission_details."""
    requested = str(commission or "").strip().upper()
    if not requested:
        return None

    try:
        result = (
            supabase.table("catalog_commission_details")
            .select("commission,full_name,questions,years,papers,exam_map")
            .eq("commission", requested)
            .limit(1)
            .execute()
        )
        rows = result.data or []
        if not rows:
            return None

        row = rows[0] or {}
        actual = str(row.get("commission") or requested).strip().upper()
        exam_map = row.get("exam_map") or {}
        if not isinstance(exam_map, dict) or not exam_map:
            return None

        return {
            "commission": actual,
            "full_name": row.get("full_name") or _COMMISSION_LABELS.get(actual, actual),
            "questions": int(row.get("questions") or 0),
            "years": int(row.get("years") or 0),
            "papers": int(row.get("papers") or len(exam_map)),
            "exam_map": exam_map,
        }
    except Exception as e:
        meta_cache_logger.warning(
            "[public-meta] commission detail db read failed commission=%s error=%s",
            requested,
            e,
        )
        return None


def _read_feed_summary_from_db() -> dict[str, Any] | None:
    """Return the precomputed premium PYQ feed from feed_summary."""
    try:
        result = (
            supabase.table("feed_summary")
            .select("payload,total_questions")
            .eq("id", "public")
            .limit(1)
            .execute()
        )
        rows = result.data or []
        if not rows:
            return None

        row = rows[0] or {}
        payload = row.get("payload") or {}
        if not isinstance(payload, dict):
            return None
        if not isinstance(payload.get("subjects"), list):
            return None
        payload.setdefault("total_questions", int(row.get("total_questions") or 0))
        return payload
    except Exception as e:
        meta_cache_logger.warning("[public-meta] feed db read failed error=%s", e)
        return None


def _get_public_catalog_summary() -> dict[str, Any]:
    global _catalog_summary_cache, _catalog_summary_cache_ts

    if _catalog_summary_cache is not None:
        meta_cache_logger.info(
            "[public-meta] catalog_summary memory hit commissions=%d",
            len(_catalog_summary_cache.get("commissions") or []),
        )
        return _catalog_summary_cache

    catalog = _read_catalog_summary_from_db()
    if catalog is not None:
        _catalog_summary_cache = catalog
        _catalog_summary_cache_ts = time.time()
        meta_cache_logger.info(
            "[public-meta] catalog_summary db hit commissions=%d total_questions=%d",
            len(catalog.get("commissions") or []),
            int(catalog.get("total_questions") or 0),
        )
        return catalog

    catalog = _catalog_summary_from_full_catalog(_catalog_cache)
    if catalog is not None:
        _catalog_summary_cache = catalog
        _catalog_summary_cache_ts = time.time()
        meta_cache_logger.info(
            "[public-meta] catalog_summary derived from memory snapshot commissions=%d total_questions=%d",
            len(catalog.get("commissions") or []),
            int(catalog.get("total_questions") or 0),
        )
        return catalog

    persisted = _read_public_meta_snapshot(time.time())
    catalog = _catalog_summary_from_full_catalog((persisted or {}).get("catalog"))
    if catalog is not None:
        _catalog_summary_cache = catalog
        _catalog_summary_cache_ts = time.time()
        meta_cache_logger.info(
            "[public-meta] catalog_summary derived from persisted snapshot commissions=%d total_questions=%d",
            len(catalog.get("commissions") or []),
            int(catalog.get("total_questions") or 0),
        )
        return catalog

    meta_cache_logger.warning(
        "[public-meta] catalog_summary unavailable; serving lightweight fallback"
    )
    return _fallback_catalog_summary()


def _get_public_feed_summary() -> dict[str, Any]:
    """Return the premium PYQ feed payload without blocking behind startup warmup."""
    global _feed_cache, _feed_cache_ts

    if _feed_cache is not None and time.time() - _feed_cache_ts < _FEED_MEMORY_TTL_S:
        meta_cache_logger.info(
            "[public-meta] feed memory hit subjects=%d exams=%d",
            len(_feed_cache.get("subjects") or []),
            len(_feed_cache.get("exams") or []),
        )
        return _feed_cache

    feed = _read_feed_summary_from_db()
    if feed is not None:
        _feed_cache = feed
        _feed_cache_ts = time.time()
        meta_cache_logger.info(
            "[public-meta] feed db hit subjects=%d exams=%d",
            len(feed.get("subjects") or []),
            len(feed.get("exams") or []),
        )
        return feed

    persisted = _read_public_meta_snapshot(time.time())
    if persisted is not None:
        _hydrate_public_meta_caches(persisted)
        feed = persisted.get("feed") or {}
        meta_cache_logger.info(
            "[public-meta] feed disk snapshot hit subjects=%d exams=%d",
            len(feed.get("subjects") or []),
            len(feed.get("exams") or []),
        )
        return feed

    if _meta_snapshot_lock.locked():
        _schedule_public_meta_warm("feed-cache-miss")
        meta_cache_logger.warning("[public-meta] feed requested while first snapshot is warming")
        raise HTTPException(503, "PYQ Feed is warming. Please retry shortly.")

    snapshot = _get_public_meta_snapshot()
    return snapshot["feed"]


def _get_public_commission_catalog(commission: str) -> dict[str, Any]:
    requested = str(commission or "").strip().upper()
    if not requested:
        raise HTTPException(400, "Commission is required")

    cached = _commission_catalog_detail_cache.get(requested)
    if cached:
        meta_cache_logger.info(
            "[public-meta] commission detail memory hit commission=%s papers=%d",
            requested,
            int(cached.get("papers") or 0),
        )
        return cached

    catalog = _read_commission_catalog_detail_from_db(requested)
    if catalog is not None:
        _commission_catalog_detail_cache[requested] = catalog
        meta_cache_logger.info(
            "[public-meta] commission detail db hit commission=%s papers=%d questions=%d",
            requested,
            int(catalog.get("papers") or 0),
            int(catalog.get("questions") or 0),
        )
        return catalog

    return _build_commission_catalog_from_meta(requested)


def _build_commission_catalog_from_meta(commission: str) -> dict[str, Any]:
    requested = str(commission or "").strip().upper()
    if not requested:
        raise HTTPException(400, "Commission is required")

    if _catalog_cache is not None:
        catalog = _catalog_cache
    else:
        persisted = _read_public_meta_snapshot(time.time())
        if persisted is not None:
            _hydrate_public_meta_caches(persisted)
            catalog = persisted.get("catalog") or {}
        elif _meta_snapshot_lock.locked():
            _schedule_public_meta_warm("commission-catalog-miss")
            raise HTTPException(503, "Commission catalog is warming. Please retry shortly.")
        else:
            snapshot = _get_public_meta_snapshot()
            catalog = snapshot.get("catalog") or {}

    commission_map = catalog.get("commission_map") or {}
    actual_key = next((key for key in commission_map.keys() if key.upper() == requested), requested)
    exam_map = commission_map.get(actual_key) or {}
    if not exam_map:
        raise HTTPException(404, "Commission not found")

    years = set()
    questions = 0
    for info in exam_map.values():
        questions += int(info.get("count") or 0)
        years.update(int(year) for year in (info.get("years") or []) if int(year or 0) > 0)

    return {
        "commission": actual_key,
        "full_name": _COMMISSION_LABELS.get(actual_key.upper(), actual_key),
        "questions": questions,
        "years": len(years),
        "papers": len(exam_map),
        "exam_map": exam_map,
    }


def _invalidate_meta_cache() -> None:
    global _admin_meta_cache, _admin_meta_cache_ts, _publish_gate_cache, _publish_gate_cache_ts, _topic_bucket_cache, _topic_first_page_cache, _publishable_paper_ids_cache, _publishable_paper_ids_cache_ts, _exam_qs_cache, _practice_ready_present_cache, _practice_ready_present_cache_ts, _stats_cache, _stats_cache_ts, _exam_paper_manifest_cache, _catalog_summary_cache, _catalog_summary_cache_ts, _commission_catalog_detail_cache
    # Do NOT clear _meta_cache, _catalog_cache, or _feed_cache immediately.
    # Do NOT delete the cache file. This ensures stale reads are served instantly.
    with _meta_snapshot_lock:
        _admin_meta_cache = None
        _admin_meta_cache_ts = 0.0
        _publish_gate_cache = None
        _publish_gate_cache_ts = 0.0
        _topic_bucket_cache = {}
        _topic_first_page_cache = {}
        _publishable_paper_ids_cache = None
        _publishable_paper_ids_cache_ts = 0.0
        _exam_qs_cache = {}
        _exam_paper_manifest_cache = {}
        _practice_ready_present_cache = None
        _practice_ready_present_cache_ts = 0.0
        _stats_cache = None
        _stats_cache_ts = 0.0
        invalidate_leaderboard_cache()
        invalidate_free_papers_cache()
        _catalog_summary_cache = None
        _catalog_summary_cache_ts = 0.0
        _commission_catalog_detail_cache = {}
    _schedule_public_meta_warm("invalidate", force_rebuild=True)
    _notify_production_cache_invalidate()


def _meta_cache_control_header() -> str:
    return "public, max-age=300, stale-while-revalidate=1800"


def _write_public_meta_snapshot(payload: dict) -> None:
    try:
        _PUBLIC_META_CACHE_FILE.parent.mkdir(parents=True, exist_ok=True)
        tmp = _PUBLIC_META_CACHE_FILE.with_suffix(".tmp")
        tmp.write_text(json.dumps(payload), encoding="utf-8")
        tmp.replace(_PUBLIC_META_CACHE_FILE)
    except Exception:
        pass


def _read_public_meta_snapshot(now: float) -> dict[str, Any] | None:
    if not _PUBLIC_META_CACHE_FILE.exists():
        return None
    try:
        payload = json.loads(_PUBLIC_META_CACHE_FILE.read_text(encoding="utf-8"))
        if not isinstance(payload.get("questions_meta"), dict):
            return None
        if not isinstance(payload.get("catalog"), dict):
            return None
        if not isinstance(payload.get("feed"), dict):
            return None
        return payload
    except Exception:
        return None


def _hydrate_public_meta_caches(payload: dict) -> None:
    global _meta_cache, _meta_cache_ts, _catalog_cache, _catalog_cache_ts, _feed_cache, _feed_cache_ts
    ts = float(payload.get("ts") or time.time())
    _meta_cache = payload["questions_meta"]
    _meta_cache_ts = ts
    _catalog_cache = payload["catalog"]
    _catalog_cache_ts = ts
    _feed_cache = payload["feed"]
    _feed_cache_ts = ts


def _get_public_meta_snapshot(force_rebuild: bool = False) -> dict[str, Any]:
    global _meta_cache, _meta_cache_ts, _catalog_cache, _catalog_cache_ts, _feed_cache, _feed_cache_ts

    now = time.time()
    if not force_rebuild and (
        _meta_cache is not None and
        _catalog_cache is not None and
        _feed_cache is not None
    ):
        meta_cache_logger.info(
            "[public-meta] memory cache hit questions=%d catalog_keys=%d feed_keys=%d",
            len((_meta_cache or {}).get("questions", []) or []),
            len((_catalog_cache or {}).keys()),
            len((_feed_cache or {}).keys()),
        )
        return {
            "ts": min(_meta_cache_ts, _catalog_cache_ts, _feed_cache_ts),
            "questions_meta": _meta_cache,
            "catalog": _catalog_cache,
            "feed": _feed_cache,
        }

    lock_acquired = _meta_snapshot_lock.acquire(blocking=force_rebuild)
    if not lock_acquired:
        if (
            _meta_cache is not None and
            _catalog_cache is not None and
            _feed_cache is not None
        ):
            meta_cache_logger.info("[public-meta] stale memory snapshot served while rebuild is running")
            return {
                "ts": min(_meta_cache_ts, _catalog_cache_ts, _feed_cache_ts),
                "questions_meta": _meta_cache,
                "catalog": _catalog_cache,
                "feed": _feed_cache,
            }
        persisted = _read_public_meta_snapshot(now)
        if persisted is not None:
            meta_cache_logger.info("[public-meta] stale disk snapshot served while rebuild is running")
            return persisted
        meta_cache_logger.warning("[public-meta] waiting for first snapshot rebuild; no stale snapshot available")
        _meta_snapshot_lock.acquire()

    try:
        now = time.time()
        if not force_rebuild and (
            _meta_cache is not None and
            _catalog_cache is not None and
            _feed_cache is not None
        ):
            meta_cache_logger.info(
                "[public-meta] memory cache hit after lock questions=%d catalog_keys=%d feed_keys=%d",
                len((_meta_cache or {}).get("questions", []) or []),
                len((_catalog_cache or {}).keys()),
                len((_feed_cache or {}).keys()),
            )
            return {
                "ts": min(_meta_cache_ts, _catalog_cache_ts, _feed_cache_ts),
                "questions_meta": _meta_cache,
                "catalog": _catalog_cache,
                "feed": _feed_cache,
            }

        if not force_rebuild:
            persisted = _read_public_meta_snapshot(now)
            if persisted is not None:
                _hydrate_public_meta_caches(persisted)
                meta_cache_logger.info(
                    "[public-meta] disk snapshot hit questions=%d catalog_keys=%d feed_keys=%d",
                    len((persisted.get("questions_meta") or {}).get("questions", []) or []),
                    len((persisted.get("catalog") or {}).keys()),
                    len((persisted.get("feed") or {}).keys()),
                )
                return persisted

        meta_db_logger.info("[public-meta] Supabase metadata rebuild starting force_rebuild=%s", force_rebuild)
        rows = _collect_public_question_meta_rows()
        payload = {
            "ts": now,
            "questions_meta": {"questions": rows, "total": len(rows)},
            "catalog": build_catalog_from_meta(rows),
            "feed": build_feed_from_meta(rows),
        }
        _hydrate_public_meta_caches(payload)
        _write_public_meta_snapshot(payload)
        meta_db_logger.info(
            "[public-meta] Supabase metadata rebuild complete questions=%d catalog_keys=%d feed_keys=%d",
            len(rows),
            len((payload.get("catalog") or {}).keys()),
            len((payload.get("feed") or {}).keys()),
        )
        return payload
    finally:
        _meta_snapshot_lock.release()


def _warm_public_meta_snapshot(force_rebuild: bool = False) -> None:
    try:
        _get_public_meta_snapshot(force_rebuild=force_rebuild)
        update_catalog_summary_in_db()
        print("[startup] Public metadata snapshot warmed and materialized")
    except Exception as exc:
        print(f"[startup] Public metadata warm failed: {exc}")


def _schedule_public_meta_warm(reason: str = "manual", force_rebuild: bool = False) -> None:
    global _meta_warm_thread
    if os.getenv("PUBLIC_META_EAGER_REFRESH", "1").strip().lower() in {"0", "false", "no", "off"}:
        return
    if _meta_warm_thread is not None and _meta_warm_thread.is_alive():
        return

    def _runner() -> None:
        global _meta_warm_thread
        try:
            _warm_public_meta_snapshot(force_rebuild=force_rebuild)
            print(f"[meta] Public metadata snapshot refreshed ({reason})")
        finally:
            _meta_warm_thread = None

    _meta_warm_thread = threading.Thread(
        target=_runner,
        name=f"warm-public-meta-{reason}",
        daemon=True,
    )
    _meta_warm_thread.start()


def _question_supported_columns() -> set[str]:
    global _question_supported_columns_cache
    if _question_supported_columns_cache is not None:
        return _question_supported_columns_cache

    fallback = {
        "question_text", "option_a", "option_b", "option_c", "option_d",
        "correct_answer", "correct_answers", "subject", "topic", "subtopic", "difficulty",
        "canonical_subject", "canonical_topic_family", "canonical_subtopic_family",
        "question_type", "concept", "exam_name", "exam_year", "source_pdf",
        "paper_id", "question_hash", "question_number", "is_active",
        "needs_review", "has_image", "image_url", "shift_label",
        "updated_at",
        "test_date", "test_time", "exam_section", "passage",
        "structural_status", "answer_status", "explanation_status",
        "tagging_status", "review_required", "confidence_score",
        "public_visibility", "practice_ready", "primary_issue_code", "issue_codes",
        "pattern_tag", "trap_tag", "skill_tag", "question_style",
        "pattern_confidence", "pattern_reason", "solve_hint",
    }
    try:
        data = supabase.table("questions").select("*").limit(1).execute().data or []
        _question_supported_columns_cache = set(data[0].keys()) if data else fallback
    except Exception:
        _question_supported_columns_cache = fallback
    return _question_supported_columns_cache


def _question_select_clause(base_cols: list[str], supported_cols: set[str] | None = None) -> str:
    supported = supported_cols or _question_supported_columns()
    # Always include 'id' regardless of caller list.
    cols = [c for c in base_cols if c in supported or c == "id"]
    for optional in ("canonical_subject", "canonical_topic_family", "canonical_subtopic_family"):
        if optional in supported and optional not in cols:
            cols.append(optional)
    return ", ".join(cols)


def _practice_ready_mode(supported_cols: set[str] | None = None) -> bool:
    supported = supported_cols or _question_supported_columns()
    if _public_include_all_questions() or ("practice_ready" not in supported):
        return False

    raw = os.getenv("PUBLIC_USE_PRACTICE_READY", "auto").strip().lower()
    if raw in {"0", "false", "no", "off"}:
        return False

    global _practice_ready_present_cache, _practice_ready_present_cache_ts
    now = time.time()
    if _practice_ready_present_cache is not None and (now - _practice_ready_present_cache_ts) < 60:
        present = _practice_ready_present_cache
    else:
        present = False
        try:
            res = (
                supabase.table("questions")
                .select("id")
                .eq("practice_ready", True)
                .limit(1)
                .execute()
            )
            present = bool(res.data)
        except Exception:
            present = False
        _practice_ready_present_cache = present
        _practice_ready_present_cache_ts = now

    if raw in {"1", "true", "yes", "on"}:
        return present
    return present


def _apply_public_question_filter(query, supported_cols: set[str] | None = None):
    supported = supported_cols or _question_supported_columns()
    if _public_include_all_questions():
        if "is_active" in supported:
            return query.eq("is_active", True)
        return query
    if _practice_ready_mode(supported):
        return query.eq("practice_ready", True)
    if "is_active" in supported:
        query = query.eq("is_active", True)
    return query


def _row_is_public(row: dict, supported_cols: set[str] | None = None) -> bool:
    supported = supported_cols or _question_supported_columns()
    if "public_visibility" in supported and row.get("public_visibility") == "hidden_structural":
        return False
    if _public_include_all_questions():
        return row.get("is_active", True) is True
    if _practice_ready_mode(supported):
        return row.get("practice_ready") is True
    if "is_active" in supported:
        return row.get("is_active", True) is True
    return True


def _filter_question_write_payload(payload: dict, supported_cols: set[str] | None = None) -> dict:
    supported = supported_cols or _question_supported_columns()
    return {key: value for key, value in payload.items() if key in supported}


def _topic_first_page_questions(
    *,
    subject: str,
    topic: str,
    limit: int,
) -> dict:
    cache_key = (subject.strip(), topic.strip(), limit)
    now = time.time()
    cached = _topic_first_page_cache.get(cache_key)
    if cached and (now - cached[0]) <= _TOPIC_FIRST_PAGE_CACHE_TTL:
        result = dict(cached[1])
        result["cache"] = "first-page-hit"
        return result

    t0 = time.perf_counter()
    supported_cols = _question_supported_columns()
    base_cols = [
        "id", "question_text", "option_a", "option_b", "option_c", "option_d",
        "correct_answer", "correct_answers", "answer_status", "subject", "topic", "subtopic", "difficulty", "exam_name", "exam_year",
        "question_type", "concept", "question_number", "needs_review", "has_image", "image_url", "paper_id", "practice_ready", "updated_at",
        "pattern_tag", "trap_tag", "skill_tag", "question_style", "pattern_confidence", "pattern_reason", "solve_hint",
    ]
    if "is_active" in supported_cols and "is_active" not in base_cols:
        base_cols.append("is_active")
    if "public_visibility" in supported_cols and "public_visibility" not in base_cols:
        base_cols.append("public_visibility")
    select_clause = _question_select_clause(base_cols, supported_cols)

    has_canonical_subject = "canonical_subject" in supported_cols
    has_canonical_topic = "canonical_topic_family" in supported_cols
    subject_col = "canonical_subject" if has_canonical_subject else "subject"
    topic_col = "canonical_topic_family" if has_canonical_topic else "topic"

    practice_mode = _practice_ready_mode(supported_cols)
    publishable_paper_ids = None if (_public_include_all_questions() or practice_mode) else latest_live_paper_ids(sb=supabase)
    query_start = time.perf_counter()
    fetch_limit = max(limit * 4, 80)
    q = _apply_public_question_filter(supabase.table("questions").select(select_clause), supported_cols)
    q = q.eq(subject_col, subject.strip()).eq(topic_col, topic.strip())
    if "updated_at" in supported_cols:
        q = q.order("updated_at", desc=True)
    q = q.order("created_at", desc=True).range(0, fetch_limit - 1)
    result = q.execute()
    query_ms = (time.perf_counter() - query_start) * 1000

    sanitize_start = time.perf_counter()
    questions: list[dict] = []
    seen_keys: set[tuple[str, ...]] = set()
    for row in result.data or []:
        if not _row_matches_selected_papers(row, publishable_paper_ids):
            continue
        row_key = public_row_identity(row)
        if row_key in seen_keys:
            continue
        sanitized = _sanitize_public_question_row(row)
        if sanitized is None:
            continue
        if not _row_matches_topic_request(row, sanitized, subject, topic):
            continue
        seen_keys.add(row_key)
        questions.append(sanitized)
        if len(questions) >= limit:
            break
    sanitize_ms = (time.perf_counter() - sanitize_start) * 1000

    # Metadata derives the visible subject from the full taxonomy. If an older
    # row has a stale stored canonical_subject, the fast two-column query can be
    # empty even though the selected topic visibly has questions. Fall back to
    # the topic-wide scanner, which sanitizes and verifies the subject in Python.
    if not questions:
        fallback = _topic_bucket_questions(
            subject=subject,
            topic=topic,
            admin_mode=False,
            limit=limit,
            offset=0,
        )
        fallback["cache"] = "first-page-taxonomy-fallback"
        _topic_first_page_cache[cache_key] = (now, fallback)
        return fallback

    # The old fast path returned ``limit + 1`` as a stand-in for the total.
    # That made the practice navigator look as if a topic contained only 21
    # questions, until a student happened to request another page.  Count the
    # same indexed topic bucket separately: PostgREST returns the count in the
    # response header, so this does not download every question just to render
    # its navigator.
    total = _count_public_topic_questions(
        subject=subject,
        topic=topic,
        supported_cols=supported_cols,
        subject_col=subject_col,
        topic_col=topic_col,
        publishable_paper_ids=publishable_paper_ids,
    )
    # Never let a count/filter mismatch hide rows we have already verified as
    # public. In that rare case retain the honest lower-bound behaviour.
    if total is not None and total < len(questions):
        total = None
    has_more = total > len(questions) if total is not None else (
        len(result.data or []) >= fetch_limit or len(questions) >= limit
    )
    response = {
        "questions": questions[:limit],
        # Keep a conservative lower bound only if the count service is
        # temporarily unavailable.  The client will then say "20+" rather
        # than incorrectly claiming that 21 is the full topic.
        "total": total if total is not None else max(len(questions), limit + 1 if has_more else len(questions)),
        "total_is_exact": total is not None,
        "limit": limit,
        "offset": 0,
        "has_more": has_more,
        "cache": "first-page-miss",
    }
    _topic_first_page_cache[cache_key] = (now, response)
    total_ms = (time.perf_counter() - t0) * 1000
    if total_ms >= 250:
        print(
            "[topic-questions] first-page "
            f"subject={subject!r} topic={topic!r} rows={len(questions)} "
            f"query_ms={query_ms:.1f} sanitize_ms={sanitize_ms:.1f} total_ms={total_ms:.1f}"
        )
    return response


def _count_public_topic_questions(
    *,
    subject: str,
    topic: str,
    supported_cols: set[str],
    subject_col: str,
    topic_col: str,
    publishable_paper_ids: Optional[set[str]],
) -> Optional[int]:
    """Return the lightweight, public count for a canonical topic bucket.

    This deliberately requests only ``id`` plus PostgREST's exact-count
    header.  A count failure must never prevent the first practice page from
    loading, so callers can fall back to an explicitly inexact lower bound.
    """
    try:
        query = _apply_public_question_filter(
            supabase.table("questions").select("id", count="exact"),
            supported_cols,
        )
        query = query.eq(subject_col, subject.strip()).eq(topic_col, topic.strip())

        # Hidden structural rows are excluded by the sanitizer.  Match that
        # public behaviour in the count without excluding older rows where
        # public_visibility is NULL.
        if "public_visibility" in supported_cols:
            query = query.or_("public_visibility.is.null,public_visibility.neq.hidden_structural")

        # When the legacy paper publish gate is active, retain rows without a
        # paper_id just as _row_matches_selected_papers does.
        if publishable_paper_ids is not None:
            ids = sorted(str(value) for value in publishable_paper_ids if str(value))
            if ids:
                query = query.or_(f"paper_id.is.null,paper_id.in.({','.join(ids)})")
            else:
                query = query.is_("paper_id", "null")

        result = query.limit(1).execute()
        return max(0, int(result.count or 0))
    except Exception as exc:
        print(f"[topic-questions] count unavailable subject={subject!r} topic={topic!r}: {exc}")
        return None


def _row_matches_topic_request(row: dict, sanitized: dict, subject: str, topic: str) -> bool:
    requested_subject = subject.strip()
    requested_topic = topic.strip()
    if sanitized.get("subject") == requested_subject and sanitized.get("topic") == requested_topic:
        return True

    # The public sanitizer may remap a broad canonical bucket into a narrower
    # display topic. Topic practice must still honor the user's selected bucket.
    raw_subject = str(row.get("canonical_subject") or row.get("subject") or "").strip()
    raw_topic = str(row.get("canonical_topic_family") or row.get("topic") or "").strip()
    return raw_subject == requested_subject and raw_topic == requested_topic


def _topic_bucket_questions(
    *,
    subject: str,
    topic: str,
    admin_mode: bool,
    limit: int,
    offset: int,
) -> dict:
    t0 = time.perf_counter()
    cache_key = (admin_mode, subject.strip(), topic.strip())
    cached = _topic_bucket_cache.get(cache_key)
    now = time.time()
    if cached and (now - cached[0]) <= _TOPIC_BUCKET_CACHE_TTL:
        cached_rows = cached[1]
        page = cached_rows[offset: offset + limit]
        return {
            "questions": page,
            "total": len(cached_rows),
            "limit": limit,
            "offset": offset,
            "has_more": (offset + len(page)) < len(cached_rows),
        }

    supported_cols = _question_supported_columns()
    base_cols = [
        "id", "question_text", "option_a", "option_b", "option_c", "option_d",
        "correct_answer", "correct_answers", "answer_status", "subject", "topic", "subtopic", "difficulty", "exam_name", "exam_year",
        "question_type", "concept", "question_number", "needs_review", "has_image", "image_url", "paper_id", "practice_ready", "updated_at",
        "pattern_tag", "trap_tag", "skill_tag", "question_style", "pattern_confidence", "pattern_reason", "solve_hint",
    ]
    if "is_active" in supported_cols and "is_active" not in base_cols:
        base_cols.append("is_active")
    if "public_visibility" in supported_cols and "public_visibility" not in base_cols:
        base_cols.append("public_visibility")
    select_clause = _question_select_clause(base_cols, supported_cols)

    # Use canonical columns for DB-level filtering when available (same approach as /practice)
    has_canonical_subject = "canonical_subject" in supported_cols
    has_canonical_topic = "canonical_topic_family" in supported_cols
    subject_col = "canonical_subject" if has_canonical_subject else "subject"
    topic_col = "canonical_topic_family" if has_canonical_topic else "topic"

    practice_mode = _practice_ready_mode(supported_cols)
    publishable_paper_ids = None if (admin_mode or _public_include_all_questions() or practice_mode) else latest_live_paper_ids(sb=supabase)
    all_data: list[dict] = []
    seen_keys: set[tuple[str, ...]] = set()
    scan_offset = 0
    query_ms = 0.0
    sanitize_ms = 0.0
    while True:
        q = supabase.table("questions").select(select_clause)
        if admin_mode:
            if "is_active" in supported_cols:
                q = q.eq("is_active", True)
        else:
            q = _apply_public_question_filter(q, supported_cols)
        # Scan the selected topic and validate its derived subject after
        # sanitization. This includes legacy rows whose stored canonical_subject
        # disagrees with the corrected public taxonomy.
        q = q.eq(topic_col, topic.strip())
        if "updated_at" in supported_cols:
            q = q.order("updated_at", desc=True)
        q = q.order("created_at", desc=True).range(scan_offset, scan_offset + 999)
        query_start = time.perf_counter()
        result = q.execute()
        query_ms += (time.perf_counter() - query_start) * 1000
        batch = result.data or []
        if not batch:
            break

        sanitize_start = time.perf_counter()
        for row in batch:
            if not admin_mode and publishable_paper_ids is not None and str(row.get("paper_id")) not in publishable_paper_ids:
                continue
            row_key = public_row_identity(row)
            if row_key in seen_keys:
                continue
            sanitized = _sanitize_public_question_row(row)
            if sanitized is None:
                continue
            # Guard: sanitizer may remap display labels; keep rows that matched
            # the requested canonical bucket before sanitization.
            if not _row_matches_topic_request(row, sanitized, subject, topic):
                continue
            seen_keys.add(row_key)
            all_data.append(sanitized)
        sanitize_ms += (time.perf_counter() - sanitize_start) * 1000

        if len(batch) < 1000:
            break
        scan_offset += 1000

    sort_start = time.perf_counter()
    all_data.sort(
        key=lambda row: (
            -(int(row.get("year") or row.get("exam_year") or 0)),
            str(row.get("exam") or row.get("exam_name") or ""),
            _safe_question_number_sort_value(row.get("question_number")),
            str(row.get("id") or ""),
        )
    )
    sort_ms = (time.perf_counter() - sort_start) * 1000
    _topic_bucket_cache[cache_key] = (now, all_data)

    total = len(all_data)
    page = all_data[offset: offset + limit]
    total_ms = (time.perf_counter() - t0) * 1000
    if total_ms >= 250:
        print(
            "[topic-questions] full-bucket "
            f"subject={subject!r} topic={topic!r} rows={total} offset={offset} "
            f"query_ms={query_ms:.1f} sanitize_ms={sanitize_ms:.1f} sort_ms={sort_ms:.1f} total_ms={total_ms:.1f}"
        )
    return {
        "questions": page,
        "total": total,
        "limit": limit,
        "offset": offset,
        "has_more": (offset + len(page)) < total,
    }


def _safe_question_number_sort_value(value) -> int:
    if isinstance(value, int):
        return value
    if isinstance(value, str):
        stripped = value.strip()
        if stripped.isdigit():
            return int(stripped)
    return 10**9


def _row_matches_selected_papers(row: dict, selected_paper_ids: Optional[set[str]]) -> bool:
    if _practice_ready_mode():
        return True
    if selected_paper_ids is None:
        return True
    paper_id = row.get("paper_id")
    if not paper_id:
        # Keep legacy rows that predate the papers table so they do not vanish
        # from the public catalog.
        return True
    return str(paper_id) in selected_paper_ids


def _collect_public_exam_rows(
    *,
    exam_name: Optional[str] = None,
    exam_year: Optional[int] = None,
    paper_id: Optional[str] = None,
    shift_label: Optional[str] = None,
    subject: Optional[str] = None,
    topic: Optional[str] = None,
    subtopic: Optional[str] = None,
    difficulty: Optional[str] = None,
    search: Optional[str] = None,
    scoped_by_selector: bool = False,
) -> list[dict]:
    return collect_public_exam_rows(
        exam_name=exam_name,
        exam_year=exam_year,
        paper_id=paper_id,
        shift_label=shift_label,
        subject=subject,
        topic=topic,
        subtopic=subtopic,
        difficulty=difficulty,
        search=search,
        scoped_by_selector=scoped_by_selector,
        normalize_exam_name=normalize_exam_name,
        exam_qs_cache=_exam_qs_cache,
        exam_qs_cache_ttl_public=_EXAM_QS_CACHE_TTL_PUBLIC,
        now_ts=time.time(),
        public_include_all_questions=_public_include_all_questions,
        question_supported_columns=_question_supported_columns,
        practice_ready_mode=_practice_ready_mode,
        latest_live_paper_ids=latest_live_paper_ids,
        latest_live_exam_keys=latest_live_exam_keys,
        get_publishable_paper_ids=_get_publishable_paper_ids,
        question_select_clause=_question_select_clause,
        apply_public_question_filter=_apply_public_question_filter,
        supabase=supabase,
        row_matches_selected_papers=_row_matches_selected_papers,
        public_row_identity=public_row_identity,
        sanitize_public_question_row=_sanitize_public_question_row,
        row_matches_search=row_matches_search,
        merge_public_duplicate_row=_merge_public_duplicate_row,
    )


def _get_free_paper_ids() -> set[str]:
    """Retrieve and cache the set of paper IDs belonging to free exams."""
    global _free_paper_ids_cache, _free_paper_ids_cache_ts
    now = time.time()
    if _free_paper_ids_cache is not None and (now - _free_paper_ids_cache_ts) < _FREE_PAPER_IDS_TTL:
        return _free_paper_ids_cache
    try:
        free_keys = _get_free_papers_set()
        if not free_keys:
            return set()
        res = supabase.table("papers").select("id, exam_name, exam_year").execute()
        rows = res.data or []
        ids = set()
        for r in rows:
            name = str(r.get("exam_name") or "").strip().lower()
            year = int(r.get("exam_year") or 0)
            if (name, year) in free_keys:
                ids.add(str(r["id"]))
        _free_paper_ids_cache = ids
        _free_paper_ids_cache_ts = now
        return ids
    except Exception as e:
        print(f"WARN _get_free_paper_ids failed: {e}")
        return set()


def _stream_public_exam_page(
    *,
    exam_name: Optional[str] = None,
    exam_year: Optional[int] = None,
    paper_id: Optional[str] = None,
    shift_label: Optional[str] = None,
    subject: Optional[str] = None,
    topic: Optional[str] = None,
    subtopic: Optional[str] = None,
    difficulty: Optional[str] = None,
    search: Optional[str] = None,
    limit: int = 20,
    offset: int = 0,
    allowed_paper_ids_override: Optional[set[str]] = None,
) -> dict:
    return stream_public_exam_page(
        exam_name=exam_name,
        exam_year=exam_year,
        paper_id=paper_id,
        shift_label=shift_label,
        subject=subject,
        topic=topic,
        subtopic=subtopic,
        difficulty=difficulty,
        search=search,
        limit=limit,
        offset=offset,
        normalize_exam_name=normalize_exam_name,
        public_include_all_questions=_public_include_all_questions,
        question_supported_columns=_question_supported_columns,
        practice_ready_mode=_practice_ready_mode,
        latest_live_paper_ids=latest_live_paper_ids,
        latest_live_exam_keys=latest_live_exam_keys,
        get_publishable_paper_ids=lambda: allowed_paper_ids_override if allowed_paper_ids_override is not None else _get_publishable_paper_ids(),
        question_select_clause=_question_select_clause,
        apply_public_question_filter=_apply_public_question_filter,
        supabase=supabase,
        row_matches_selected_papers=_row_matches_selected_papers,
        public_row_identity=public_row_identity,
        sanitize_public_question_row=_sanitize_public_question_row,
        row_matches_search=row_matches_search,
        merge_public_duplicate_row=_merge_public_duplicate_row,
    )


def _build_exam_paper_manifest(exam_name: str, exam_year: int) -> dict:
    cache_key = (exam_name, exam_year)
    cached = _exam_paper_manifest_cache.get(cache_key)
    if cached and (time.time() - cached[0]) < _EXAM_PAPER_MANIFEST_CACHE_TTL:
        return cached[1]

    # Try cache snapshot first (extremely fast)
    try:
        snapshot = _get_public_meta_snapshot()
        meta_rows = snapshot.get("questions_meta", {}).get("questions", [])
        normalized_exam_name = normalize_exam_name(exam_name)
        rows = [
            row for row in meta_rows
            if normalize_exam_name(str(row.get("exam_name") or "")) == normalized_exam_name
            and int(row.get("exam_year") or 0) == int(exam_year)
        ]
        if rows:
            current_public_ids = public_paper_ids(
                exam_name=normalized_exam_name,
                exam_year=exam_year,
                sb=supabase,
            )
            filtered_rows = prefer_current_public_manifest_rows(
                rows,
                current_public_ids,
            )
            result = build_exam_paper_manifest_from_rows(filtered_rows, normalized_exam_name, exam_year)
            _exam_paper_manifest_cache[cache_key] = (time.time(), result)
            return result
    except Exception as cache_error:
        print(f"[manifest] cache fallback failed: {cache_error}")

    # Fallback to direct DB collection
    manifest = build_exam_paper_manifest(
        exam_name=exam_name,
        exam_year=exam_year,
        collect_public_exam_rows=_collect_public_exam_rows,
        build_exam_paper_manifest_from_rows=build_exam_paper_manifest_from_rows,
    )
    current_public_ids = public_paper_ids(
        exam_name=exam_name,
        exam_year=exam_year,
        sb=supabase,
    )
    filtered_rows = prefer_current_public_manifest_rows(
        _collect_public_exam_rows(
            exam_name=exam_name,
            exam_year=exam_year,
            scoped_by_selector=True,
        ),
        current_public_ids,
    )
    result = manifest if len(filtered_rows) == manifest.get("total_count", 0) else build_exam_paper_manifest_from_rows(filtered_rows, exam_name, exam_year)
    _exam_paper_manifest_cache[cache_key] = (time.time(), result)
    return result


def _collect_public_question_meta_rows() -> list[dict]:
    supported_cols = _question_supported_columns()
    include_all_or_practice = _public_include_all_questions() or _practice_ready_mode(supported_cols)
    publishable_ids = None if include_all_or_practice else _get_publishable_paper_ids()
    publishable_exam_keys = None if include_all_or_practice else latest_live_exam_keys(sb=supabase)
    
    base_cols = [
        "id", "exam_name", "exam_year", "subject", "topic", "subtopic", "difficulty", "paper_id",
        "question_number", "question_hash", "created_at", "practice_ready", "shift_label",
        "canonical_subject", "canonical_topic_family", "canonical_subtopic_family",
    ]
    if "public_visibility" in supported_cols:
        base_cols.append("public_visibility")

    select_clause = _question_select_clause(base_cols, supported_cols)
    return collect_public_question_meta_rows(
        supabase=supabase,
        supported_cols=supported_cols,
        select_clause=select_clause,
        publishable_ids=publishable_ids,
        publishable_exam_keys=publishable_exam_keys,
        apply_public_question_filter=_apply_public_question_filter,
        row_matches_selected_papers=_row_matches_selected_papers,
        public_row_identity=public_row_identity,
    )


def _dedupe_admin_meta_rows(rows: list[dict]) -> list[dict]:
    grouped: dict[tuple[str, int], list[dict]] = {}
    passthrough: list[dict] = []
    for row in rows:
        exam_name = str(row.get("exam_name") or "").strip()
        exam_year = int(row.get("exam_year") or 0)
        if exam_name and exam_year > 0:
            grouped.setdefault((exam_name, exam_year), []).append(row)
        else:
            passthrough.append(row)

    deduped: list[dict] = []
    for (exam_name, exam_year), candidates in grouped.items():
        deduped.extend(_dedupe_exam_rows_for_admin_session(candidates, exam_name, exam_year))
    deduped.extend(passthrough)
    return deduped


def _dedupe_exam_rows_for_admin_session(
    rows: list[dict],
    exam_name: str,
    exam_year: int,
) -> list[dict]:
    normalized_exam_name = normalize_exam_name(exam_name)
    latest_paper = get_latest_paper_for_exam(normalized_exam_name, int(exam_year), sb=supabase)
    selected_paper_id = str((latest_paper or {}).get("id") or "")

    grouped: dict[tuple[object, ...], list[dict]] = {}
    for row in rows:
        qnum = row.get("question_number")
        # Scope the dedup key by paper_id + shift_label so that questions
        # from different shifts (e.g. AP High Court Shift 1 vs Shift 2)
        # sharing the same question_number are NOT incorrectly collapsed.
        paper_scope = str(row.get("paper_id") or "").strip() or str(row.get("shift_label") or "").strip() or ""
        if isinstance(qnum, int) and qnum > 0:
            key = ("qnum", paper_scope, qnum) if paper_scope else ("qnum", qnum)
        else:
            key = ("id", str(row.get("id") or ""))
        grouped.setdefault(key, []).append(row)

    def _pick_best(candidates: list[dict]) -> dict:
        def _sort_key(item: dict) -> tuple[int, int, int, str, str]:
            paper_match = 1 if selected_paper_id and str(item.get("paper_id") or "") == selected_paper_id else 0
            structurally_valid = 0 if str(item.get("structural_status") or "") == "broken" else 1
            visible = 1 if str(item.get("public_visibility") or "") == "visible" else 0
            created = str(item.get("created_at") or "")
            qid = str(item.get("id") or "")
            return (paper_match, structurally_valid, visible, created, qid)

        return sorted(candidates, key=_sort_key, reverse=True)[0]

    deduped = [_pick_best(candidates) for candidates in grouped.values() if candidates]
    return sorted(
        deduped,
        key=lambda item: (
            item.get("question_number") is None,
            item.get("question_number") if isinstance(item.get("question_number"), int) else 10**9,
            str(item.get("created_at") or ""),
        ),
    )


def _regional_script_ratio(text: str) -> float:
    alpha = [c for c in text if c.isalpha()]
    if not alpha:
        return 0.0
    regional = sum(1 for c in alpha if _DEVANAGARI_RE.match(c) or _TELUGU_RE.match(c))
    return regional / len(alpha)


def _question_publish_issue(q: dict) -> Optional[str]:
    reasons = _row_base_reasons(q)
    structural = [r for r in reasons if r in _STRUCTURAL_ROW_REASONS]
    return structural[0] if structural else None


def _structural_failure_threshold(question_count: int) -> int:
    scaled = int(question_count * _REUPLOAD_STRUCTURAL_THRESHOLD_PCT)
    if (question_count * _REUPLOAD_STRUCTURAL_THRESHOLD_PCT) > scaled:
        scaled += 1
    return max(_REUPLOAD_STRUCTURAL_THRESHOLD_MIN, scaled)


def _compute_publish_gate() -> dict:
    global _publish_gate_cache, _publish_gate_cache_ts
    now = time.time()
    if _publish_gate_cache is not None and (now - _publish_gate_cache_ts) < _PUBLISH_GATE_TTL:
        return _publish_gate_cache

    rows: list[dict] = []
    offset = 0
    while True:
        r = supabase.table("questions").select(
            "id, exam_name, exam_year, question_number, needs_review, correct_answer, "
            "question_text, option_a, option_b, option_c, option_d, question_type, topic"
        ).eq("is_active", True).range(offset, offset + 999).execute()
        batch = r.data or []
        rows.extend(batch)
        if len(batch) < 1000:
            break
        offset += 1000

    grouped: dict[tuple[str, int], list[dict]] = {}
    for row in rows:
        key = (str(row.get("exam_name") or ""), int(row.get("exam_year") or 0))
        grouped.setdefault(key, []).append(row)

    publishable_keys: set[tuple[str, int]] = set()
    reports: list[dict] = []
    for (exam_name, exam_year), exam_rows in grouped.items():
        queue = _build_exam_repair_queue(exam_name, exam_year, exam_rows, contradiction_by_qid={})
        assessment = _paper_publish_assessment(exam_rows, queue)
        reason_set = sorted({
            reason
            for item in queue
            if item["publish_blocker"] in {"row", "paper"}
            for reason in item.get("reasons", [])
        })
        bad_samples = [
            f"Q{item['question_number'] if item.get('question_number') is not None else '?'}:{item['issue_type']}"
            for item in queue
            if item["publish_blocker"] in {"row", "paper"}
        ][:20]
        report = {
            "exam_name": exam_name,
            "exam_year": exam_year,
            "question_count": len(exam_rows),
            "publishable": assessment["publishable"],
            "likely_publishable_with_hidden_rows": assessment["likely_publishable_with_hidden_rows"],
            "reupload_needed": assessment["reupload_needed"],
            "visible_question_count": assessment["visible_question_count"],
            "hidden_question_count": assessment["hidden_question_count"],
            "reasons": reason_set,
            "samples": bad_samples[:20],
        }
        reports.append(report)
        if assessment["publishable"]:
            publishable_keys.add((exam_name, exam_year))

    # Include latest paper records that currently have zero active questions.
    # Without this, failed/fully-blocked uploads disappear from the admin
    # review UI because the gate is built only from active question rows.
    try:
        paper_rows = (
            supabase.table("papers")
            .select(
                "exam_name, exam_year, question_count, visible_question_count, "
                "hidden_question_count, publish_status, lifecycle_status, upload_version"
            )
            .execute()
            .data
            or []
        )
        latest_papers: dict[tuple[str, int], dict] = {}
        for paper in paper_rows:
            if paper.get("lifecycle_status") in {"replaced", "archived"}:
                continue
            key = (str(paper.get("exam_name") or ""), int(paper.get("exam_year") or 0))
            current = latest_papers.get(key)
            if current is None or int(paper.get("upload_version") or 0) > int(current.get("upload_version") or 0):
                latest_papers[key] = paper

        existing_keys = {(r["exam_name"], r["exam_year"]) for r in reports}
        for (exam_name, exam_year), paper in latest_papers.items():
            if (exam_name, exam_year) in existing_keys:
                continue
            reports.append({
                "exam_name": exam_name,
                "exam_year": exam_year,
                "question_count": int(paper.get("question_count") or 0),
                "publishable": False,
                "likely_publishable_with_hidden_rows": False,
                "reupload_needed": paper.get("publish_status") == "reupload_needed",
                "visible_question_count": int(paper.get("visible_question_count") or 0),
                "hidden_question_count": int(paper.get("hidden_question_count") or 0),
                "reasons": ["no-active-questions"],
                "samples": [],
            })
    except Exception:
        pass

    result = {
        "publishable_keys": publishable_keys,
        "reports": sorted(reports, key=lambda x: (x["publishable"], x["exam_year"], x["exam_name"])),
        "computed_at": datetime.now(timezone.utc).isoformat(),
    }
    _publish_gate_cache = result
    _publish_gate_cache_ts = now
    return result


def _publishable_exam_keys() -> set[tuple[str, int]]:
    return _compute_publish_gate()["publishable_keys"]


def _resolve_admin_exam_name(exam_name: str, exam_year: int) -> str:
    normalized_name = normalize_exam_name(exam_name)
    if not normalized_name:
        return normalized_name

    try:
        latest_exact = get_latest_paper_for_exam(normalized_name, exam_year, sb=supabase)
        if latest_exact:
            return normalized_name

        paper_rows = (
            supabase.table("papers")
            .select(
                "exam_name, exam_year, upload_version, visible_question_count, question_count, lifecycle_status"
            )
            .eq("exam_year", int(exam_year))
            .execute()
            .data
            or []
        )
    except Exception:
        return normalized_name

    normalized_lower = normalized_name.lower()

    def _match_score(row: dict[str, Any]) -> tuple[int, int, int, int, int]:
        stored_name = normalize_exam_name(str(row.get("exam_name") or ""))
        stored_lower = stored_name.lower()
        exact = 1 if stored_lower == normalized_lower else 0
        contains = 1 if (normalized_lower in stored_lower or stored_lower in normalized_lower) else 0
        visible = int(row.get("visible_question_count") or 0)
        total = int(row.get("question_count") or 0)
        version = int(row.get("upload_version") or 0)
        return (exact, contains, visible, total, version)

    candidates = []
    for row in paper_rows:
        if str(row.get("lifecycle_status") or "") in {"archived", "replaced"}:
            continue
        stored_name = normalize_exam_name(str(row.get("exam_name") or ""))
        stored_lower = stored_name.lower()
        if (
            stored_lower == normalized_lower
            or normalized_lower in stored_lower
            or stored_lower in normalized_lower
        ):
            candidates.append(row)

    if not candidates:
        return normalized_name

    best = max(candidates, key=_match_score)
    return normalize_exam_name(str(best.get("exam_name") or normalized_name))


def _question_rows_for_exam(
    exam_name: str,
    exam_year: int,
    *,
    is_active: Optional[bool] = True,
    latest_only: bool = False,
) -> list[dict]:
    rows: list[dict] = []
    selected_paper_ids: set[str] | None = None
    normalized_name = _resolve_admin_exam_name(exam_name, exam_year)
    if latest_only:
        latest_paper = get_latest_paper_for_exam(
            normalized_name,
            exam_year,
            sb=supabase,
        )
        if latest_paper and latest_paper.get("id"):
            selected_paper_ids = {str(latest_paper["id"])}
    offset = 0
    while True:
        q = supabase.table("questions").select(
            "id, exam_name, exam_year, question_number, needs_review, correct_answer, "
            "question_text, option_a, option_b, option_c, option_d, question_type, topic, "
            "subject, subtopic, difficulty, concept, passage, has_image, image_url, is_active, paper_id"
        ).eq("exam_name", normalized_name).eq("exam_year", exam_year)
        if is_active is not None:
            q = q.eq("is_active", is_active)
        r = q.range(offset, offset + 999).execute()
        batch = r.data or []
        if selected_paper_ids is not None:
            batch = [
                row for row in batch
                if row.get("paper_id") and str(row.get("paper_id")) in selected_paper_ids
            ]
        rows.extend(batch)
        if len(r.data or []) < 1000:
            break
        offset += 1000
    return rows


def _missing_question_numbers_for_exam(
    exam_name: str,
    exam_year: int,
    *,
    expected_count: int = 0,
) -> list[int]:
    rows = _question_rows_for_exam(exam_name, exam_year)
    numbered = sorted(
        int(q["question_number"])
        for q in rows
        if isinstance(q.get("question_number"), int) and int(q.get("question_number")) > 0
    )
    numbered_set = set(numbered)
    max_seen = max(numbered, default=0)
    upper_bound = max(max_seen, int(expected_count or 0))
    if upper_bound <= 0:
        return []
    return [n for n in range(1, upper_bound + 1) if n not in numbered_set]


def _repair_target_numbers_for_exam(
    exam_name: str,
    exam_year: int,
    *,
    expected_count: int = 0,
) -> list[int]:
    from pipeline import is_row_usable_for_recovery

    rows = _question_rows_for_exam(exam_name, exam_year, is_active=None)
    # Brand new uploads may provide expected_count, but that must not force the
    # request into "repair existing paper" mode when there is nothing in the DB
    # yet for this exam-year. Repair mode is only valid when an exam already
    # exists and has real rows to repair.
    if not rows:
        return []
    active_numbers = {
        int(q["question_number"])
        for q in rows
        if q.get("is_active") is True
        and isinstance(q.get("question_number"), int)
        and int(q.get("question_number")) > 0
    }
    usable_active_numbers = {
        int(q["question_number"])
        for q in rows
        if q.get("is_active") is True
        and isinstance(q.get("question_number"), int)
        and int(q.get("question_number")) > 0
        and is_row_usable_for_recovery(q)
    }
    all_numbered = {
        int(q["question_number"])
        for q in rows
        if isinstance(q.get("question_number"), int)
        and int(q.get("question_number")) > 0
    }
    upper_bound = max(max(all_numbered, default=0), int(expected_count or 0))
    if upper_bound <= 0:
        return []
    # Reupload repair should target:
    # 1. completely missing/inactive numbered rows
    # 2. active but structurally broken rows (for example a match-table question
    #    that was stored without a usable __MATCH__ payload)
    return [
        n for n in range(1, upper_bound + 1)
        if n not in active_numbers or n not in usable_active_numbers
    ]


def _count_explanations(question_ids: list[str]) -> int:
    total = 0
    for i in range(0, len(question_ids), 150):
        chunk = question_ids[i:i+150]
        if not chunk:
            continue
        last_err: Exception | None = None
        for attempt in range(2):
            try:
                r = supabase.table("explanations").select("question_id", count="exact").in_("question_id", chunk).execute()
                total += int(r.count or 0)
                last_err = None
                break
            except Exception as e:
                last_err = e
                time.sleep(0.3)
        if last_err is not None:
            raise last_err
    return total


def _explanation_coverage_summary(rows: list[dict]) -> dict:
    valid_answer = {"A", "B", "C", "D"}
    all_ids = [str(row.get("id") or "") for row in rows if row.get("id")]
    eligible_ids = [
        str(row.get("id") or "")
        for row in rows
        if row.get("id")
        and str(row.get("correct_answer") or "").strip().upper() in valid_answer
        and not bool(row.get("needs_review"))
    ]
    all_generated = _count_explanations(all_ids)
    eligible_generated = _count_explanations(eligible_ids) if eligible_ids else 0
    eligible_total = len(eligible_ids)
    return {
        "generated": all_generated,
        "missing": max(0, len(all_ids) - all_generated),
        "coverage_pct": round((all_generated / max(len(all_ids), 1)) * 100, 1),
        "eligible_total": eligible_total,
        "eligible_generated": eligible_generated,
        "eligible_missing": max(0, eligible_total - eligible_generated),
        "eligible_coverage_pct": round((eligible_generated / max(eligible_total, 1)) * 100, 1),
        "unverified_or_invalid": max(0, len(all_ids) - eligible_total),
    }


def _explanation_contradicts_answer(explanation: str, correct_answer: str) -> bool:
    """Return True when explanation text clearly points to a different option."""
    text = str(explanation or "").strip()
    answer = str(correct_answer or "").strip().upper()
    if not text or answer not in {"A", "B", "C", "D"}:
        return False

    patterns = {
        "A": re.compile(r"\b(?:correct answer|answer)\s*(?:is|:)\s*A\b", re.I),
        "B": re.compile(r"\b(?:correct answer|answer)\s*(?:is|:)\s*B\b", re.I),
        "C": re.compile(r"\b(?:correct answer|answer)\s*(?:is|:)\s*C\b", re.I),
        "D": re.compile(r"\b(?:correct answer|answer)\s*(?:is|:)\s*D\b", re.I),
    }
    implied = [letter for letter, pattern in patterns.items() if pattern.search(text)]
    return len(implied) == 1 and implied[0] != answer


def _canonical_student_question_count(exam_name: str, exam_year: int) -> int:
    """
    Count the exact deduped student-facing rows for one exam-year.

    This is the canonical count that should match the public/admin-on selector,
    even when raw latest-paper visibility differs due to duplicate numbers or
    structurally-hidden placeholder rows.
    """
    try:
        try:
            snapshot = _get_public_meta_snapshot()
            meta_rows = snapshot.get("questions_meta", {}).get("questions", [])
            normalized_exam_name = normalize_exam_name(exam_name)
            count = sum(
                1 for row in meta_rows
                if normalize_exam_name(str(row.get("exam_name") or "")) == normalized_exam_name
                and int(row.get("exam_year") or 0) == int(exam_year)
            )
            if count > 0:
                return count
        except Exception as cache_error:
            print(f"[question count] cache fallback failed: {cache_error}")

        return len(_collect_public_exam_rows(exam_name=exam_name, exam_year=exam_year))
    except Exception:
        return 0


def _exam_quality_report(exam_name: str, exam_year: int) -> dict:
    rows = _question_rows_for_exam(exam_name, exam_year)
    if not rows:
        return {
            "exam_name": exam_name,
            "exam_year": exam_year,
            "question_count": 0,
            "publishable": False,
            "reasons": ["no-active-questions"],
        }

    gate = _compute_publish_gate()
    gate_map = {(r["exam_name"], r["exam_year"]): r for r in gate["reports"]}
    gate_report = gate_map.get((exam_name, exam_year), {})
    contradiction_by_qid = _contradiction_map(exam_name, exam_year)
    repair_queue = _build_exam_repair_queue(exam_name, exam_year, rows, contradiction_by_qid=contradiction_by_qid)
    publish_assessment = _paper_publish_assessment(rows, repair_queue)

    numbered = sorted(int(q["question_number"]) for q in rows if isinstance(q.get("question_number"), int))
    numbered_set = set(numbered)
    max_seen = max(numbered) if numbered else 0
    missing_numbers = [n for n in range(1, max_seen + 1) if n not in numbered_set] if max_seen else []
    duplicate_numbers = sorted({n for n in numbered if numbered.count(n) > 1})
    unnumbered_count = sum(1 for q in rows if not isinstance(q.get("question_number"), int))
    needs_review_count = sum(1 for q in rows if q.get("needs_review") is True)
    invalid_answer_count = sum(1 for q in rows if str(q.get("correct_answer") or "").strip().upper() not in {"A", "B", "C", "D"})
    generic_subject_count = sum(1 for q in rows if (q.get("subject") or "").strip() in {"General Knowledge", "Unclassified", ""})
    generic_topic_count = sum(1 for q in rows if (q.get("topic") or "").strip() in {"General", "Unclassified", ""})
    empty_subtopic_count = sum(1 for q in rows if not (q.get("subtopic") or "").strip())
    explanation_summary = _explanation_coverage_summary(rows)
    canonical_count = _canonical_student_question_count(exam_name, exam_year)

    return {
        "exam_name": exam_name,
        "exam_year": exam_year,
        "question_count": canonical_count or len(rows),
        "raw_question_count": len(rows),
        "publishable": bool(gate_report.get("publishable")),
        "likely_publishable_with_hidden_rows": publish_assessment["likely_publishable_with_hidden_rows"],
        "reupload_needed": publish_assessment["reupload_needed"],
        "canonical_student_question_count": canonical_count,
        "visible_question_count": publish_assessment["visible_question_count"],
        "hidden_question_count": publish_assessment["hidden_question_count"],
        "reasons": gate_report.get("reasons", []),
        "samples": gate_report.get("samples", []),
        "numbering": {
            "numbered": len(numbered),
            "unnumbered": unnumbered_count,
            "max_seen": max_seen,
            "missing_count": len(missing_numbers),
            "missing_numbers": missing_numbers[:25],
            "duplicate_count": len(duplicate_numbers),
            "duplicate_numbers": duplicate_numbers[:25],
        },
        "review": {
            "needs_review": needs_review_count,
            "verified_answers": len(rows) - needs_review_count,
            "invalid_answers": invalid_answer_count,
        },
        "tagging": {
            "generic_subjects": generic_subject_count,
            "generic_topics": generic_topic_count,
            "empty_subtopics": empty_subtopic_count,
        },
        "explanations": {
            **explanation_summary,
        },
        "repair_queue_summary": {
            "rows": len(repair_queue),
            "paper_blockers": publish_assessment["paper_blocker_count"],
            "row_blockers": publish_assessment["row_blocker_count"],
            "structural_failure_count": publish_assessment["structural_failure_count"],
            "structural_failure_threshold": publish_assessment["structural_failure_threshold"],
            "contradictions": len(contradiction_by_qid),
        },
    }


def _iter_active_questions(
    exam_name: Optional[str] = None,
    exam_year: Optional[int] = None,
) -> list[dict]:
    rows: list[dict] = []
    offset = 0
    while True:
        q = supabase.table("questions").select(
            "id, exam_name, exam_year, question_number, question_text, "
            "option_a, option_b, option_c, option_d, correct_answer, needs_review"
        ).eq("is_active", True)
        if exam_name:
            q = q.eq("exam_name", exam_name)
        if exam_year is not None:
            q = q.eq("exam_year", exam_year)
        r = q.range(offset, offset + 999).execute()
        batch = r.data or []
        rows.extend(batch)
        if len(batch) < 1000:
            break
        offset += 1000
    return rows


def _find_explanation_answer_mismatches(
    exam_name: Optional[str] = None,
    exam_year: Optional[int] = None,
) -> list[dict]:
    """Heuristic audit: explanation text explicitly points to a different option.

    We only flag rows where the explanation clearly mentions exactly one option's
    text and that option conflicts with the stored correct_answer.
    """
    rows = _iter_active_questions(exam_name=exam_name, exam_year=exam_year)
    if not rows:
        return []

    ids = [row["id"] for row in rows]
    explanation_map: dict[str, str] = {}
    for i in range(0, len(ids), 50):
        chunk = ids[i:i+50]
        er = supabase.table("explanations").select("question_id, explanation").in_("question_id", chunk).execute()
        for item in (er.data or []):
            qid = item.get("question_id")
            explanation = item.get("explanation")
            if qid and explanation:
                explanation_map[qid] = explanation

    mismatches: list[dict] = []
    for row in rows:
        explanation = explanation_map.get(row["id"])
        if not explanation:
            continue

        answer = str(row.get("correct_answer") or "").strip().upper()
        if answer not in {"A", "B", "C", "D"}:
            continue

        option_map = {
            "A": str(row.get("option_a") or "").strip(),
            "B": str(row.get("option_b") or "").strip(),
            "C": str(row.get("option_c") or "").strip(),
            "D": str(row.get("option_d") or "").strip(),
        }
        explanation_lc = explanation.lower()
        mentioned_letters: list[str] = []
        for letter, option_text in option_map.items():
            if len(option_text) >= 3 and option_text.lower() in explanation_lc:
                mentioned_letters.append(letter)

        mentioned_letters = sorted(set(mentioned_letters))
        if len(mentioned_letters) == 1 and mentioned_letters[0] != answer:
            wrong_letter = mentioned_letters[0]
            mismatches.append({
                "question_id": row["id"],
                "exam_name": row.get("exam_name"),
                "exam_year": row.get("exam_year"),
                "question_number": row.get("question_number"),
                "correct_answer": answer,
                "explanation_implies": wrong_letter,
                "correct_option_text": option_map.get(answer, ""),
                "implied_option_text": option_map.get(wrong_letter, ""),
                "explanation_excerpt": explanation[:240],
            })
    return mismatches


_ANSWER_RELATED_REASONS = {"needs-review", "invalid-answer"}
_STRUCTURAL_REASONS = {
    "missing-question-numbers",
    "duplicate-question-numbers",
    "unnumbered-questions",
    "invalid-match-payload",
    "incomplete-match-columns",
    "incomplete-match-stem",
    "regional-script",
    "short-or-empty-text",
    "no-active-questions",
}
_IMAGE_REPAIR_REASONS = {"image-dependent"}
_STRUCTURAL_ROW_REASONS = {
    "invalid-match-payload",
    "incomplete-match-columns",
    "image-dependent-review",
    "regional-script",
    "short-or-empty-text",
    "incomplete-options",
    "broken-extraction",
    "unnumbered-questions",
}
_QUEUE_ISSUE_ORDER = {
    "numbering/data repair": 0,
    "structural manual review": 1,
    "image/manual review": 2,
    "answer verification": 3,
    "explanation regeneration": 4,
}
_IMAGE_RE = re.compile(
    r"\b(?:bar\s+graph|pie\s+chart|bar\s+chart|line\s+graph|histogram|"
    r"(?:the\s+)?(?:graph|chart|figure|diagram|picture|map)\s+(?:below|above|given|shown|following)|"
    r"(?:following|given|below)\s+(?:graph|chart|figure|diagram|table|map)|"
    r"refer\s+to\s+the|data\s+given\s+(?:below|above)|study\s+the\s+(?:following\s+)?"
    r"(?:graph|chart|figure|table|diagram)|from\s+the\s+(?:graph|chart|figure|table)|"
    r"dice|venn\s+diagram)\b",
    re.IGNORECASE,
)
_INLINE_OPTION_RE = re.compile(r'(?:^|\s)(?:A[\).]|B[\).]|C[\).]|D[\).])\s+', re.IGNORECASE)
_STATEMENT_STYLE_STEM_RE = re.compile(
    r'(?:which\s+(?:\w+\s+){0,3}of\s+the\s+following\b|'
    r'read\s+(?:the\s+)?(?:given\s+|following\s+|above\s+)?(?:statements?|about)\b|'
    r'identify\s+(?:the\s+)?(?:correct|incorrect|true|false|incorrectly|correctly)?\s*(?:statements?|pair/pairs|pairs?)\b|'
    r'choose\s+(?:the\s+)?(?:correct|incorrect|true|false)\b|'
    r'consider\s+the\s+following\b|'
    r'rank\s+the\b|'
    r'which\s+(?:one\s+)?of\s+the\s+(?:following|above)\s+(?:pair/pairs|pairs?|statements?)\b|'
    r'arrange\s+the\s+(?:following|taxonomic|states|three-tier|categories|district|districts|rivers|words|letters|events|chronological)\b|'
    r'arrange\b|'
    r'which\s+of\s+the\s+above|'
    r'select\s+the\s+correct\s+option|'
    r'select\s+the\s+correct\s+pair|'
    r'chronological\s+order|'
    r'jumbled\s+order|'
    r'meaningful\s+sentences?|'
    r'sentences?|'
    r'conclusions?|'
    r'courses?\s+of\s+action|'
    r'synonyms?|'
    r'antonyms?|'
    r'statements?\s+\d|'
    r'correctly\s+(?:matched|paired|matches|matching|paired\s+with)\b|'
    r'correct\s+pair\b|'
    r'order\b|'
    r'hierarchy\b|'
    r'which\s+statements?\s+(?:are|is)\b|'
    r'^\s*[A-I][\).]\s+|'
    r'match\s+the\s+following\b|'
    r'which\s+of\s+the\s+given\s+statements?\b)',
    re.IGNORECASE,
)


def _question_is_image_dependent(row: dict) -> bool:
    if row.get("has_image") or row.get("image_url"):
        return True
    text = " ".join(
        str(row.get(key) or "")
        for key in ("question_text", "option_a", "option_b", "option_c", "option_d")
    )
    return bool(_IMAGE_RE.search(text))


def _has_inline_option_blob(text: str) -> bool:
    return len(_INLINE_OPTION_RE.findall(text or "")) >= 2


def _is_statement_style_question(text: str, filled_opts: list[str]) -> bool:
    if len(_INLINE_OPTION_RE.findall(text or "")) < 2 or len(filled_opts) < 4:
        return False
    if "match the following" in (text or "").lower():
        return True
    if not _STATEMENT_STYLE_STEM_RE.search(text or ""):
        return False
    return all(len(opt.strip()) <= 250 for opt in filled_opts)


def _sanitize_public_question_row(row: dict) -> Optional[dict]:
    supported = _question_supported_columns()
    if "public_visibility" in supported and row.get("public_visibility") == "hidden_structural":
        return None
    cleaned = clean_extracted_question({
        "question_text": row.get("question_text"),
        "option_a": row.get("option_a"),
        "option_b": row.get("option_b"),
        "option_c": row.get("option_c"),
        "option_d": row.get("option_d"),
        "passage": row.get("passage"),
        "question_number": row.get("question_number"),
        "correct_answer": row.get("correct_answer"),
        "correct_answers": row.get("correct_answers"),
        "needs_review": row.get("needs_review"),
    })
    sanitized = apply_canonical_taxonomy(dict(row))
    if cleaned:
        for key in ("question_text", "option_a", "option_b", "option_c", "option_d", "passage"):
            if key in cleaned:
                sanitized[key] = cleaned[key]
        return sanitized

    raw_text = str(row.get("question_text") or "").strip()
    filled_opts = sum(
        1
        for key in ("option_a", "option_b", "option_c", "option_d")
        if str(row.get(key) or "").strip()
    )
    if len(raw_text) < 2 and filled_opts < 2:
        return None
    # Fallback: keep active rows even when cleanup decides the extraction is weak.
    # This restores the older "good enough to practice" catalog behavior instead
    # of silently dropping borderline rows from the public app.
    return sanitized


def _prefer_richer_public_value(current, candidate):
    current_text = str(current or "").strip()
    candidate_text = str(candidate or "").strip()
    if not candidate_text:
        return current
    if not current_text:
        return candidate
    return candidate if len(candidate_text) > len(current_text) else current


def _merge_public_duplicate_row(existing: dict, candidate: dict) -> dict:
    merged = dict(existing)
    for key in (
        "question_text",
        "passage",
        "option_a",
        "option_b",
        "option_c",
        "option_d",
        "correct_answer",
        "answer_status",
        "subject",
        "topic",
        "subtopic",
        "difficulty",
        "concept",
        "question_type",
        "image_url",
    ):
        if not str(merged.get(key) or "").strip():
            merged[key] = candidate.get(key)

    if not merged.get("has_image") and candidate.get("has_image"):
        merged["has_image"] = True
    existing_answers = existing.get("correct_answers") if isinstance(existing.get("correct_answers"), list) else []
    candidate_answers = candidate.get("correct_answers") if isinstance(candidate.get("correct_answers"), list) else []
    if not existing_answers and candidate_answers:
        merged["correct_answers"] = candidate_answers
    elif existing_answers:
        merged["correct_answers"] = existing_answers
    if not merged.get("question_number") and candidate.get("question_number"):
        merged["question_number"] = candidate.get("question_number")
    if not merged.get("shift_label") and candidate.get("shift_label"):
        merged["shift_label"] = candidate.get("shift_label")
    if not merged.get("paper_id") and candidate.get("paper_id"):
        merged["paper_id"] = candidate.get("paper_id")
    if not merged.get("exam_name") and candidate.get("exam_name"):
        merged["exam_name"] = candidate.get("exam_name")
    if not merged.get("exam_year") and candidate.get("exam_year"):
        merged["exam_year"] = candidate.get("exam_year")

    merged["needs_review"] = bool(existing.get("needs_review")) or bool(candidate.get("needs_review"))
    return merged


def _row_base_reasons(row: dict) -> list[str]:
    text = (row.get("question_text") or "").strip()
    opts = [
        (row.get("option_a") or "").strip(),
        (row.get("option_b") or "").strip(),
        (row.get("option_c") or "").strip(),
        (row.get("option_d") or "").strip(),
    ]
    filled_opts = [o for o in opts if o]
    exam_name = str(row.get("exam_name") or "")
    is_upsc_like = any(k in exam_name.lower() for k in ("upsc", "cisf", "nda", "cds"))
    reasons: list[str] = []

    if not text or len(text) < 15:
        reasons.append("short-or-empty-text")
    image_dependent = _question_is_image_dependent(row)
    if len(filled_opts) < 4:
        if image_dependent:
            reasons.append("image-dependent-review")
        else:
            reasons.append("incomplete-options")
    if image_dependent and len(filled_opts) == 0:
        reasons.append("image-dependent-review")
    if row.get("needs_review") is True:
        reasons.append("answer-review")
    if str(row.get("correct_answer") or "").strip().upper() not in ("A", "B", "C", "D"):
        reasons.append("invalid-answer")
    # if _has_inline_option_blob(text) and len(filled_opts) >= 4 and not _is_statement_style_question(text, filled_opts):
    #     reasons.append("broken-extraction")
    if not is_upsc_like and _regional_script_ratio(" ".join([text] + filled_opts)) >= 0.12:
        reasons.append("regional-script")
    if _sanitize_public_question_row(row) is None:
        reasons.append("broken-extraction")

    is_match_like = (
        str(row.get("question_type") or "").lower() == "match"
        or "match the following" in text.lower()
        or str(row.get("topic") or "").strip().lower() == "matching"
    )
    if is_match_like:
        if "__MATCH__:" in text:
            try:
                payload = json.loads(re.split(r'\n*__MATCH__:', text, 1)[1])
                col1 = payload.get("col1") or []
                col2 = payload.get("col2") or []
                if not col1 or not col2:
                    reasons.append("incomplete-match-columns")
            except Exception:
                reasons.append("invalid-match-payload")
        else:
            intro = re.sub(r'(?i)^match\s+the\s+following[:\s-]*', '', text).strip()
            intro_alnum = len(re.sub(r'[^A-Za-z0-9]+', '', intro))
            all_code_opts = len(filled_opts) == 4 and all(_MATCH_CODE_OPT_RE.match(o) for o in filled_opts)
            has_match_structure = bool(re.search(
                r'\b(?:column|list\s+i|list\s+ii|a\.|b\.|c\.|d\.|1\.|2\.|3\.|4\.)',
                text,
                re.IGNORECASE,
            ))
            if all_code_opts and (intro_alnum < 24 or not has_match_structure):
                reasons.append("incomplete-match-stem")

    return sorted(set(reasons))


def _exam_numbering_reasons(rows: list[dict]) -> tuple[list[str], list[str]]:
    reasons: list[str] = []
    samples: list[str] = []
    numbered = [int(q["question_number"]) for q in rows if isinstance(q.get("question_number"), int)]
    mostly_numbered = len(numbered) >= max(5, int(len(rows) * 0.8))
    if not mostly_numbered:
        return reasons, samples
    if len(numbered) != len(rows):
        reasons.append("unnumbered-questions")
        missing_qids = [q for q in rows if not isinstance(q.get("question_number"), int)]
        for row in missing_qids[:10]:
            samples.append(f"Q?:unnumbered-questions")
    dupes = sorted({n for n in numbered if numbered.count(n) > 1})
    if dupes:
        reasons.append("duplicate-question-numbers")
        samples.append(f"dupes:{','.join(map(str, dupes[:10]))}")
    missing = [n for n in range(1, max(numbered) + 1) if n not in set(numbered)]
    if missing:
        reasons.append("missing-question-numbers")
        samples.append(f"missing:{','.join(map(str, missing[:10]))}")
    return reasons, samples


def _contradiction_map(
    exam_name: Optional[str] = None,
    exam_year: Optional[int] = None,
) -> dict[str, dict]:
    return {
        item["question_id"]: item
        for item in _find_explanation_answer_mismatches(exam_name=exam_name, exam_year=exam_year)
    }


def _classify_row_queue_issue(reasons: list[str]) -> tuple[str, str, str, str]:
    reason_set = set(reasons)
    if {"unnumbered-questions", "duplicate-question-numbers", "missing-question-numbers"} & reason_set:
        return ("numbering/data repair", "critical", "none", "P3")
    if {"invalid-match-payload", "incomplete-match-columns", "incomplete-match-stem", "regional-script", "short-or-empty-text", "incomplete-options", "broken-extraction"} & reason_set:
        return ("structural manual review", "critical", "row", "P0")
    if "image-dependent-review" in reason_set:
        return ("image/manual review", "medium", "row", "P1")
    if "answer-explanation-contradiction" in reason_set:
        return ("explanation regeneration", "high", "row", "P1")
    if {"answer-review", "invalid-answer"} & reason_set:
        return ("answer verification", "medium", "none", "P3")
    return ("answer verification", "low", "none", "P3")


def _build_exam_repair_queue(
    exam_name: str,
    exam_year: int,
    rows: list[dict],
    contradiction_by_qid: Optional[dict[str, dict]] = None,
) -> list[dict]:
    contradiction_by_qid = contradiction_by_qid or {}
    numbering_reasons, _ = _exam_numbering_reasons(rows)
    queue: list[dict] = []
    duplicate_numbers: set[int] = set()
    numbered = [int(q["question_number"]) for q in rows if isinstance(q.get("question_number"), int)]
    duplicate_numbers = {n for n in numbered if numbered.count(n) > 1}
    missing_numbers = set()
    if numbered:
        missing_numbers = {n for n in range(1, max(numbered) + 1) if n not in set(numbered)}

    for row in rows:
        reasons = _row_base_reasons(row)
        qid = row.get("id")
        if qid in contradiction_by_qid:
            reasons.append("answer-explanation-contradiction")
        if "unnumbered-questions" in numbering_reasons and not isinstance(row.get("question_number"), int):
            reasons.append("unnumbered-questions")
        if isinstance(row.get("question_number"), int) and row["question_number"] in duplicate_numbers:
            reasons.append("duplicate-question-numbers")
        reasons = sorted(set(reasons))
        if not reasons:
            continue
        issue_type, severity, publish_blocker, priority = _classify_row_queue_issue(reasons)
        queue.append({
            "exam": f"{exam_name} {exam_year}",
            "exam_name": exam_name,
            "exam_year": exam_year,
            "question_number": row.get("question_number"),
            "question_id": qid,
            "question_text": row.get("question_text") or "",
            "option_a": row.get("option_a") or "",
            "option_b": row.get("option_b") or "",
            "option_c": row.get("option_c") or "",
            "option_d": row.get("option_d") or "",
            "correct_answer": row.get("correct_answer") or "",
            "subject": row.get("subject") or "",
            "topic": row.get("topic") or "",
            "subtopic": row.get("subtopic") or "",
            "difficulty": row.get("difficulty") or "",
            "question_type": row.get("question_type") or "",
            "concept": row.get("concept") or "",
            "passage": row.get("passage") or "",
            "has_image": bool(row.get("has_image")),
            "image_url": row.get("image_url"),
            "is_active": bool(row.get("is_active")),
            "needs_review": bool(row.get("needs_review")),
            "issue_type": issue_type,
            "severity": severity,
            "publish_blocker": publish_blocker,
            "repair_path": issue_type,
            "priority": priority,
            "safe_to_hide": publish_blocker == "row",
            "reasons": reasons,
        })

    # Missing-number gaps are audit-only queue items without a specific row.
    if "missing-question-numbers" in numbering_reasons:
        for missing_qn in sorted(missing_numbers):
            queue.append({
                "exam": f"{exam_name} {exam_year}",
                "exam_name": exam_name,
                "exam_year": exam_year,
                "question_number": missing_qn,
                "question_id": None,
                "question_text": "",
                "option_a": "",
                "option_b": "",
                "option_c": "",
                "option_d": "",
                "correct_answer": "",
                "subject": "",
                "topic": "",
                "subtopic": "",
                "difficulty": "",
                "question_type": "",
                "concept": "",
                "passage": "",
                "has_image": False,
                "image_url": None,
                "is_active": False,
                "needs_review": True,
                "issue_type": "numbering/data repair",
                "severity": "critical",
                "publish_blocker": "none",
                "repair_path": "numbering/data repair",
                "priority": "P0",
                "safe_to_hide": False,
                "reasons": ["missing-question-numbers"],
            })

    queue.sort(
        key=lambda item: (
            _QUEUE_ISSUE_ORDER.get(item["issue_type"], 99),
            item["question_number"] is None,
            item["question_number"] if isinstance(item["question_number"], int) else 10**9,
            item["question_id"] or "",
        )
    )
    return queue


def _paper_publish_assessment(rows: list[dict], queue: list[dict]) -> dict:
    structural_row_blockers = [
        item for item in queue
        if item["publish_blocker"] == "row"
        and item["issue_type"] in {"numbering/data repair", "structural manual review", "image/manual review"}
    ]
    threshold = _structural_failure_threshold(len(rows))
    reupload_needed = len(structural_row_blockers) >= threshold
    paper_blockers = [
        item for item in queue
        if item["publish_blocker"] == "paper"
    ]
    if reupload_needed:
        paper_blockers = paper_blockers + structural_row_blockers
    row_blockers = [item for item in queue if item["publish_blocker"] == "row"]
    visible_rows = [row for row in rows if not any(
        item.get("question_id") == row.get("id") and item["publish_blocker"] == "row"
        for item in queue
    )]
    if _admin_disable_paper_locks():
        return {
            "publishable": bool(rows),
            "likely_publishable_with_hidden_rows": bool(rows) and bool(row_blockers),
            "blocked": False,
            "reupload_needed": False,
            "visible_question_count": len(visible_rows),
            "hidden_question_count": len(row_blockers),
            "paper_blocker_count": 0,
            "row_blocker_count": len(row_blockers),
            "structural_failure_count": len(structural_row_blockers),
            "structural_failure_threshold": threshold,
        }
    likely_publishable_with_hidden_rows = bool(rows) and not paper_blockers and bool(row_blockers)
    return {
        "publishable": bool(rows) and not paper_blockers,
        "likely_publishable_with_hidden_rows": likely_publishable_with_hidden_rows,
        "blocked": bool(paper_blockers),
        "reupload_needed": reupload_needed,
        "visible_question_count": len(visible_rows),
        "hidden_question_count": len(row_blockers),
        "paper_blocker_count": len(paper_blockers),
        "row_blocker_count": len(row_blockers),
        "structural_failure_count": len(structural_row_blockers),
        "structural_failure_threshold": threshold,
    }


def _visible_public_question_ids(
    exam_name: str,
    exam_year: int,
    rows: Optional[list[dict]] = None,
    contradiction_by_qid: Optional[dict[str, dict]] = None,
) -> set[str]:
    exam_rows = rows if rows is not None else _question_rows_for_exam(exam_name, exam_year)
    contradiction_by_qid = contradiction_by_qid or _contradiction_map(exam_name, exam_year)
    queue = _build_exam_repair_queue(
        exam_name,
        exam_year,
        exam_rows,
        contradiction_by_qid=contradiction_by_qid,
    )
    hidden_ids = {
        item["question_id"]
        for item in queue
        if item["publish_blocker"] == "row" and item.get("question_id")
    }
    return {
        str(row["id"])
        for row in exam_rows
        if str(row.get("id")) not in hidden_ids
    }


def _question_has_explanation_contradiction(question_id: str, exam_name: Optional[str] = None, exam_year: Optional[int] = None) -> bool:  # noqa: ARG001
    # Fetch only this question's explanation + answer — no full-exam scan needed.
    try:
        qr = supabase.table("questions").select(
            "correct_answer"
        ).eq("id", question_id).limit(1).execute()
        if not qr.data:
            return False
        row = qr.data[0]
        er = supabase.table("explanations").select("explanation").eq("question_id", question_id).limit(1).execute()
        if not er.data:
            return False
        explanation = (er.data[0].get("explanation") or "").strip()
        if not explanation:
            return False
        answer = str(row.get("correct_answer") or "").strip().upper()
        if answer not in {"A", "B", "C", "D"}:
            return False
        return _explanation_contradicts_answer(explanation, answer)
    except Exception:
        return False


def _repair_decision_for_exam(
    exam_name: str,
    exam_year: int,
    rows: list[dict],
    reasons: list[str],
    explanation_count: Optional[int] = None,
    mismatches: Optional[list[dict]] = None,
) -> dict:
    reason_set = set(reasons)
    needs_review_rows = [row for row in rows if row.get("needs_review") is True]
    image_review_rows = [row for row in needs_review_rows if _question_is_image_dependent(row)]
    mismatch_items = mismatches if mismatches is not None else _find_explanation_answer_mismatches(exam_name, exam_year)
    mismatch_count = len(mismatch_items)
    explanation_count = explanation_count if explanation_count is not None else _count_explanations([q["id"] for q in rows])
    missing_explanations = max(0, len(rows) - explanation_count)

    structural_reasons = sorted(reason_set & _STRUCTURAL_REASONS)
    answer_reasons = sorted(reason_set & _ANSWER_RELATED_REASONS)

    if not reason_set:
        return {
            "category": "publishable",
            "summary": "No publish blockers detected.",
            "recommended_actions": [],
            "counts": {
                "needs_review": 0,
                "image_dependent_reviews": 0,
                "answer_explanation_mismatches": mismatch_count,
                "missing_explanations": missing_explanations,
            },
        }

    image_only = (
        bool(answer_reasons)
        and not structural_reasons
        and len(needs_review_rows) > 0
        and len(image_review_rows) == len(needs_review_rows)
    )
    answer_only = bool(answer_reasons) and not structural_reasons and not image_only

    if image_only:
        return {
            "category": "image-dependent",
            "summary": "Blocked rows depend on diagrams, charts, maps, or image-only data.",
            "recommended_actions": [
                "manual review queue",
                "or image-aware extraction flow",
                "do not auto-approve",
            ],
            "counts": {
                "needs_review": len(needs_review_rows),
                "image_dependent_reviews": len(image_review_rows),
                "answer_explanation_mismatches": mismatch_count,
                "missing_explanations": missing_explanations,
            },
        }

    if answer_only:
        return {
            "category": "answer-related",
            "summary": "Blocked only by untrusted answers or answer/explanation disagreement.",
            "recommended_actions": [
                "targeted answer verification",
                "explanation cleanup/regeneration for changed rows",
                "publish approved rows",
            ],
            "counts": {
                "needs_review": len(needs_review_rows),
                "image_dependent_reviews": len(image_review_rows),
                "answer_explanation_mismatches": mismatch_count,
                "missing_explanations": missing_explanations,
            },
        }

    if structural_reasons and not answer_reasons:
        return {
            "category": "extraction-structure-related",
            "summary": "Blocked by numbering, payload, language, or extraction-shape issues.",
            "recommended_actions": [
                "parser fix or remap fix",
                "maybe paper re-ingestion",
                "keep paper blocked until fixed",
            ],
            "counts": {
                "needs_review": len(needs_review_rows),
                "image_dependent_reviews": len(image_review_rows),
                "answer_explanation_mismatches": mismatch_count,
                "missing_explanations": missing_explanations,
            },
        }

    return {
        "category": "mixed",
        "summary": "Blocked by both structural issues and answer-review issues.",
        "recommended_actions": [
            "fix extraction structure first",
            "then run targeted answer verification",
            "then cleanup/regenerate explanations for changed rows",
        ],
        "counts": {
            "needs_review": len(needs_review_rows),
            "image_dependent_reviews": len(image_review_rows),
            "answer_explanation_mismatches": mismatch_count,
            "missing_explanations": missing_explanations,
        },
    }
