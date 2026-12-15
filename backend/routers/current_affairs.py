"""Daily current affairs API.

Students (no sign-in needed):
  GET  /ca/status                   is the page live, latest date, card count
  GET  /ca/edition?date=YYYY-MM-DD  one day's cards + MCQs (latest when no date)
                                    and the list of recent dates
  GET  /ca/pages                    every published day's stories in English, for
                                    the public story pages the website build writes
  POST /ca/items/{id}/report        "Report an error"; 3 different people hide a card

Owner (admin email signed in):
  GET  /ca/edition?preview=1        also shows days that are built but not
                                    published, hidden cards and build stats
  POST /ca/items/{id}/hidden        hide or show a card
  POST /ca/run?force=1              rebuild today from scratch
  GET  /ca/feeds-check              which news feeds the server can read (also cron key)

Scheduled (pg_cron with X-Cron-Key, see migrations/20261207_current_affairs.sql):
  POST /ca/run      every 10 minutes 4:30-7:20 PM IST: runs the next build
                    steps, then publishes once it is 6 PM
  POST /ca/publish  6:00 PM IST: publishes today's edition, then sends the day's
                    one notification and the daily email (routers/reminders.py)

app_settings.ca_mode = 'hidden' keeps everything owner-only (editions are still
built every day so they can be checked); 'live' publishes at 6 PM.
"""
from __future__ import annotations

import hashlib
import logging
import random
import threading
import time
from datetime import date, datetime, timedelta, timezone
from typing import Any, Optional

from fastapi import APIRouter, Body, Depends, Header, HTTPException, Query, Request

import current_affairs as ca
import owner_alerts
from client_ip import client_ip
from auth import ADMIN_EMAILS, optional_user
from config import supabase
from routers import reminders as _rem

router = APIRouter()
logger = logging.getLogger(__name__)

RUN_BUDGET_S = 120.0
LOCK_S = 285
MAX_ATTEMPTS = 3
REPORTS_TO_HIDE = 3  # different signed-in students; reports without sign-in never hide a card
ANON_REPORTS_PER_CARD = 20
ARCHIVE_DAYS = 30
PAGES_DAYS = 400        # days of stories the website's public pages cover
_PAGE_ROWS = 1000       # Supabase returns at most this many rows per request
_ITEM_FIELDS = "id, rank, category, tags, en, te, hidden, report_count, sources"

# Outlets students recognise, by the web address a card was checked against. Only
# these names are shown ("Source: PIB, The Hindu"); other addresses (social media,
# small sites) stay internal.
SOURCE_NAMES = {
    "pib.gov.in": "PIB",
    "rbi.org.in": "RBI",
    "mea.gov.in": "Ministry of External Affairs",
    "isro.gov.in": "ISRO",
    "sansad.in": "Parliament of India",
    "ap.gov.in": "Government of Andhra Pradesh",
    "telangana.gov.in": "Government of Telangana",
    "ddnews.gov.in": "DD News",
    "newsonair.gov.in": "All India Radio",
    "thehindu.com": "The Hindu",
    "thehindubusinessline.com": "BusinessLine",
    "indianexpress.com": "The Indian Express",
    "newindianexpress.com": "The New Indian Express",
    "telanganatoday.com": "Telangana Today",
    "thehansindia.com": "The Hans India",
    "deccanchronicle.com": "Deccan Chronicle",
    "deccanherald.com": "Deccan Herald",
    "timesofindia.indiatimes.com": "The Times of India",
    "economictimes.indiatimes.com": "The Economic Times",
    "m.economictimes.com": "The Economic Times",
    "hindustantimes.com": "Hindustan Times",
    "livemint.com": "Mint",
    "business-standard.com": "Business Standard",
    "tribuneindia.com": "The Tribune",
    "indiatoday.in": "India Today",
    "ndtv.com": "NDTV",
    "aninews.in": "ANI",
    "downtoearth.org.in": "Down To Earth",
    "reuters.com": "Reuters",
    "bbc.com": "BBC",
}
OFFICIAL_SOURCES = {
    SOURCE_NAMES[h] for h in SOURCE_NAMES
    if h.endswith(".gov.in") or h in {"rbi.org.in", "sansad.in", "ap.gov.in", "telangana.gov.in"}
}
MAX_SOURCE_NAMES = 3


def source_names(domains: Any) -> list[str]:
    """Readable outlet names for a card, official ones first, at most three."""
    if not isinstance(domains, list):
        return []
    names: list[str] = []
    for raw in domains:
        host = str(raw or "").strip().lower()
        host = host[4:] if host.startswith("www.") else host
        name = SOURCE_NAMES.get(host)
        if name and name not in names:
            names.append(name)
    names.sort(key=lambda n: n not in OFFICIAL_SOURCES)  # stable: official first, order kept
    return names[:MAX_SOURCE_NAMES]
_MCQ_FIELDS = "rank, item_rank, answer, en, te"

_profile_cache: dict[str, Any] = {}
_profile_lock = threading.Lock()

# Students' status and edition replies are the same for everyone, so each server
# copy keeps them for a minute instead of reading Supabase on every page open.
# Publishing, saving and hiding a card clear this copy at once; other server copies
# catch up within PUBLIC_CACHE_S.
PUBLIC_CACHE_S = 60.0
_public_cache: dict[str, tuple[float, Any]] = {}
_public_lock = threading.Lock()


def _cached_public(key: str, load):
    now = time.monotonic()
    with _public_lock:
        hit = _public_cache.get(key)
        if hit and now - hit[0] < PUBLIC_CACHE_S:
            return hit[1]
    value = load()
    with _public_lock:
        _public_cache[key] = (time.monotonic(), value)
    return value


def clear_public_cache() -> None:
    with _public_lock:
        _public_cache.clear()


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _is_admin(user: dict) -> bool:
    email = str((user or {}).get("email") or "").strip().lower()
    return bool(email) and email in ADMIN_EMAILS


def _live() -> bool:
    return _rem._setting("ca_mode", "hidden").strip().lower() == "live"


def _parse_day(value: Optional[str]) -> Optional[date]:
    if not value:
        return None
    try:
        return date.fromisoformat(value[:10])
    except ValueError:
        raise HTTPException(400, "Use a date like 2026-12-07.")


# ── build inputs ─────────────────────────────────────────────────────────────

def _rpc(name: str, params: dict) -> Any:
    """Call a Supabase database function (used for the feed relay, see ca.relay_fetch)."""
    return supabase.rpc(name, params).execute().data


def _pyq_profile() -> dict:
    """How often each current-affairs area appears in real past questions, plus
    25 sample questions. Cached for 6 hours."""
    with _profile_lock:
        cached = _profile_cache.get("profile")
        if cached and time.time() - cached[0] < 6 * 3600:
            return cached[1]
    rows = (
        supabase.table("questions").select("topic, question_text")
        .eq("subject", "Current Affairs").eq("is_active", True).limit(2000).execute().data or []
    )
    mix: dict[str, int] = {}
    for r in rows:
        topic = str(r.get("topic") or "").strip()
        if topic:
            mix[topic] = mix.get(topic, 0) + 1
    total = sum(mix.values()) or 1
    mix_pct = {k: f"{round(100 * v / total)}%" for k, v in sorted(mix.items(), key=lambda kv: -kv[1])}
    texts = [ca.clean_text(r.get("question_text"), 220) for r in rows]
    texts = [t for t in texts if len(t) > 30]
    examples = random.Random(len(texts)).sample(texts, min(25, len(texts)))
    profile = {"mix": mix_pct, "examples": examples}
    with _profile_lock:
        _profile_cache["profile"] = (time.time(), profile)
    return profile


def _recent_headlines(day: date) -> list[str]:
    since = (day - timedelta(days=7)).isoformat()
    rows = (
        supabase.table("ca_items").select("en").gte("edition_date", since)
        .lt("edition_date", day.isoformat()).limit(80).execute().data or []
    )
    return [str((r.get("en") or {}).get("headline") or "") for r in rows if (r.get("en") or {}).get("headline")]


def _deps(day: date) -> ca.Deps:
    try:
        profile = _pyq_profile()
    except Exception as exc:
        print(f"WARN ca profile unavailable: {exc}")
        profile = {"mix": {}, "examples": []}
    try:
        recent = _recent_headlines(day)
    except Exception as exc:
        print(f"WARN ca recent headlines unavailable: {exc}")
        recent = []
    return ca.Deps(llm=ca.gemini_call, get=ca.make_get(_rpc), profile=profile, recent_headlines=recent)


# ── edition rows ─────────────────────────────────────────────────────────────

def _get_edition(day: date) -> Optional[dict]:
    rows = supabase.table("ca_editions").select("*").eq("edition_date", day.isoformat()).limit(1).execute().data or []
    return rows[0] if rows else None


def _ensure_edition(day: date) -> dict:
    existing = _get_edition(day)
    if existing:
        return existing
    supabase.table("ca_editions").upsert(
        {"edition_date": day.isoformat(), "publish_at": ca.publish_at_for(day).isoformat()},
        on_conflict="edition_date", ignore_duplicates=True,
    ).execute()
    return _get_edition(day) or {"edition_date": day.isoformat(), "status": "building", "stage": "collect", "state": {}, "attempts": 0}


def _take_lock(day: date, now: datetime) -> bool:
    res = (
        supabase.table("ca_editions")
        .update({"locked_until": (now + timedelta(seconds=LOCK_S)).isoformat()})
        .eq("edition_date", day.isoformat()).lt("locked_until", now.isoformat()).execute()
    )
    return bool(res.data)


def _update_edition(day: date, fields: dict) -> None:
    supabase.table("ca_editions").update({**fields, "updated_at": _now().isoformat()}).eq(
        "edition_date", day.isoformat()
    ).execute()


def _pyq_count(subject: str, topic: str, cache: dict) -> Optional[int]:
    """Active past questions on a syllabus topic, so a card can offer real practice."""
    key = (subject, topic)
    if key not in cache:
        try:
            res = (supabase.table("questions").select("id", count="exact")
                   .eq("subject", subject).eq("topic", topic).eq("is_active", True).limit(1).execute())
            cache[key] = int(res.count or 0)
        except Exception as e:
            logger.warning("ca pyq count failed for %s / %s: %s", subject, topic, e)
            cache[key] = None
    return cache[key]


def _attach_pyq_counts(items: list[dict]) -> None:
    cache: dict = {}
    for item in items:
        syl = (item.get("en") or {}).get("syllabus")
        if not syl:
            continue
        count = _pyq_count(syl["subject"], syl["topic"], cache)
        if count:
            syl["pyqs"] = count


def _save_final(day: date, state: dict) -> dict:
    items, mcqs = ca.final_rows(state, day)
    _attach_pyq_counts(items)
    supabase.table("ca_mcqs").delete().eq("edition_date", day.isoformat()).execute()
    supabase.table("ca_items").delete().eq("edition_date", day.isoformat()).execute()
    if items:
        supabase.table("ca_items").insert(items).execute()
    if mcqs:
        supabase.table("ca_mcqs").insert(mcqs).execute()
    stats = {
        "cards": len(items),
        "mcqs": len(mcqs),
        "telugu_cards": sum(1 for i in items if i.get("te")),
        "context_cards": sum(1 for i in items if (i.get("en") or {}).get("context")),
        "candidates": len(state.get("candidates") or []),
        "shortlisted": len(state.get("picks") or []),
        "written": int(state.get("written_count") or 0),
        "national_cards": int((state.get("mix") or {}).get("national") or 0),
        "state_cards": int((state.get("mix") or {}).get("state") or 0),
        "passed_check": int((state.get("mix") or {}).get("passed_check") or 0),
        "dropped": state.get("dropped") or {},
        "feeds": state.get("collect_report") or {},
        "feed_errors": state.get("feed_errors") or {},
        "select_errors": state.get("select_errors") or {},
        "write_errors": state.get("write_errors") or [],
        "usage": state.get("usage") or {},
        "cost_inr": ca.usage_cost_inr(state.get("usage") or {}),
    }
    # The bulky working data is not needed once the cards are saved.
    _update_edition(day, {"status": "ready", "stage": "done", "state": {}, "stats": stats, "error": None})
    clear_public_cache()
    return stats


def _publish(day: date, now: datetime) -> dict:
    edition = _get_edition(day)
    if not edition:
        return {"published": False, "reason": "no edition"}
    if edition.get("status") == "published":
        return {"published": False, "reason": "already published"}
    if edition.get("status") != "ready":
        return {"published": False, "reason": f"edition is {edition.get('status')}"}
    if not _live():
        return {"published": False, "reason": "ca_mode is hidden"}
    if now < ca.publish_at_for(day):
        return {"published": False, "reason": "before 6 PM"}
    _update_edition(day, {"status": "published", "published_at": now.isoformat()})
    clear_public_cache()
    stats = edition.get("stats") or {}
    count = int(stats.get("cards") or 10)
    mcqs = int(stats.get("mcqs") or 0)
    # The day's one notification and the daily email. Both claim each browser or
    # student first, so a second publish call never sends anything twice.
    if day == now.astimezone(_rem.IST).date():
        try:
            push = _rem.run_news_push(day, count, mcqs)
        except Exception as exc:
            push = {"error": str(exc)[:300]}
    else:
        push = {"skipped": "not today's edition"}
    try:
        email = _rem.run_news_email(now)
    except Exception as exc:
        email = {"error": str(exc)[:300]}
    _rem.log_run("current_affairs", push, email, date=day.isoformat())
    return {"published": True, "push": push, "email": email}


def run_build(day: date, now: datetime, *, force: bool = False, deps: Optional[ca.Deps] = None,
              budget_s: float = RUN_BUDGET_S) -> dict:
    """One scheduled call: run the next build steps for `day`, then publish if due."""
    edition = _ensure_edition(day)
    if force:
        supabase.table("ca_mcqs").delete().eq("edition_date", day.isoformat()).execute()
        supabase.table("ca_items").delete().eq("edition_date", day.isoformat()).execute()
        _update_edition(day, {"status": "building", "stage": "collect", "state": {}, "stats": {},
                              "attempts": 0, "error": None, "published_at": None})
        edition = {**edition, "status": "building", "stage": "collect", "state": {}, "attempts": 0}

    status = edition.get("status")
    if status in ("ready", "published"):
        return {"date": day.isoformat(), "status": status, **_publish(day, now)}
    if status == "failed":
        return {"date": day.isoformat(), "status": "failed", "error": edition.get("error")}
    if not _take_lock(day, now):
        return {"date": day.isoformat(), "status": "busy"}

    stage = edition.get("stage") or "collect"
    state = edition.get("state") or {}
    started_stage = stage
    try:
        deps = deps or _deps(day)

        def save(next_stage: str, next_state: dict) -> None:
            _update_edition(day, {"stage": next_stage, "state": next_state})

        stage, state = ca.advance(stage, state, day, deps, budget_s=budget_s, on_progress=save)
    except Exception as exc:
        attempts = int(edition.get("attempts") or 0) + 1
        failed = attempts >= MAX_ATTEMPTS
        _update_edition(day, {
            "attempts": attempts, "error": f"{started_stage}: {str(exc)[:400]}",
            "status": "failed" if failed else "building",
            "locked_until": "1970-01-01T00:00:00+00:00",
        })
        print(f"[ca] {day} failed at {started_stage} (attempt {attempts}): {exc}")
        return {"date": day.isoformat(), "status": "failed" if failed else "building", "error": str(exc)[:400]}

    if stage != "done":
        _update_edition(day, {"locked_until": "1970-01-01T00:00:00+00:00"})
        return {"date": day.isoformat(), "status": "building", "stage": stage}

    try:
        stats = _save_final(day, state)
    except Exception as exc:
        # The finished cards stay in `state`, so the next scheduled call retries the
        # save at no extra cost; the error is kept where the owner's preview shows it.
        attempts = int(edition.get("attempts") or 0) + 1
        failed = attempts >= MAX_ATTEMPTS
        _update_edition(day, {
            "attempts": attempts, "error": f"save: {str(exc)[:400]}",
            "status": "failed" if failed else "building",
            "locked_until": "1970-01-01T00:00:00+00:00",
        })
        print(f"[ca] {day} save failed (attempt {attempts}): {exc}")
        return {"date": day.isoformat(), "status": "failed" if failed else "building", "error": str(exc)[:400]}
    _update_edition(day, {"locked_until": "1970-01-01T00:00:00+00:00"})
    print(f"[ca] {day} ready: {stats}")
    return {"date": day.isoformat(), "status": "ready", "stats": stats, **_publish(day, now)}


# ── scheduled endpoints ──────────────────────────────────────────────────────

@router.post("/ca/run")
def ca_run(
    force: bool = Query(False),
    x_cron_key: Optional[str] = Header(None),
    user: dict = Depends(optional_user),
):
    admin = _is_admin(user)
    if not admin:
        _rem._check_cron_key(x_cron_key)
    now = _now()
    return run_build(ca.edition_date_for(now), now, force=force and admin)


@router.post("/ca/publish")
def ca_publish(x_cron_key: Optional[str] = Header(None), user: dict = Depends(optional_user)):
    if not _is_admin(user):
        _rem._check_cron_key(x_cron_key)
    now = _now()
    day = ca.edition_date_for(now)
    return {"date": day.isoformat(), **_publish(day, now)}


@router.get("/ca/feeds-check")
def ca_feeds_check(x_cron_key: Optional[str] = Header(None), user: dict = Depends(optional_user)):
    """Which news feeds this server can read right now, and why the others fail."""
    if not _is_admin(user):
        _rem._check_cron_key(x_cron_key)
    rows = ca.probe_feeds(rpc=_rpc)
    return {"checked_at": _now().isoformat(), "ok": sum(1 for r in rows if r["result"] == "ok"), "feeds": rows}


# ── student endpoints ────────────────────────────────────────────────────────

def _visible_statuses(preview: bool) -> list[str]:
    return ["published", "ready"] if preview else ["published"]


@router.get("/ca/status")
def ca_status(user: dict = Depends(optional_user)):
    admin = _is_admin(user)
    if admin:
        return _status_body(True)
    return _cached_public("status", lambda: _status_body(False))


def _status_body(admin: bool) -> dict:
    live = _live()
    if not live and not admin:
        return {"live": False}
    rows = (
        supabase.table("ca_editions").select("edition_date, status, stats")
        .in_("status", _visible_statuses(admin)).order("edition_date", desc=True).limit(1).execute().data or []
    )
    latest = rows[0] if rows else None
    return {
        "live": live,
        "preview": admin and not live,
        "latest": latest["edition_date"] if latest else None,
        "count": ((latest or {}).get("stats") or {}).get("cards", 0),
        "today": ca.edition_date_for(_now()).isoformat(),
    }


@router.get("/ca/edition")
def ca_edition(
    date_: Optional[str] = Query(None, alias="date"),
    preview: bool = Query(False),
    user: dict = Depends(optional_user),
):
    admin = _is_admin(user)
    preview = preview and admin
    if not _live() and not preview:
        raise HTTPException(404, "Current affairs are not available yet.")
    wanted = _parse_day(date_)
    if preview:
        return _edition_body(wanted, True)
    return _cached_public(f"edition:{wanted.isoformat() if wanted else 'latest'}",
                          lambda: _edition_body(wanted, False))


def _edition_body(wanted: Optional[date], preview: bool) -> dict:
    statuses = _visible_statuses(preview)
    dates = (
        supabase.table("ca_editions").select("edition_date, status")
        .in_("status", statuses).order("edition_date", desc=True).limit(ARCHIVE_DAYS).execute().data or []
    )
    if wanted is None:
        if not dates:
            return {"date": None, "items": [], "mcqs": [], "dates": [], "next_at": ca.publish_at_for(ca.edition_date_for(_now())).isoformat()}
        wanted = date.fromisoformat(dates[0]["edition_date"])
    # Only the small columns: `state` holds the whole day's working data while building.
    rows = (
        supabase.table("ca_editions").select("edition_date, status, stats, error")
        .eq("edition_date", wanted.isoformat()).limit(1).execute().data or []
    )
    edition = rows[0] if rows else None
    if not edition or edition.get("status") not in statuses:
        raise HTTPException(404, "No current affairs for that day.")
    items_q = supabase.table("ca_items").select(_ITEM_FIELDS).eq("edition_date", wanted.isoformat())
    if not preview:
        items_q = items_q.eq("hidden", False)
    items = items_q.order("rank").execute().data or []
    mcqs = (
        supabase.table("ca_mcqs").select(_MCQ_FIELDS).eq("edition_date", wanted.isoformat())
        .order("rank").execute().data or []
    )
    shown_ranks = {i["rank"] for i in items if not i.get("hidden")}
    mcqs = [m for m in mcqs if m.get("item_rank") is None or m["item_rank"] in shown_ranks]
    for i in items:
        i["source_names"] = source_names(i.get("sources"))
    if not preview:
        for i in items:
            i.pop("hidden", None)
            i.pop("report_count", None)
            i.pop("sources", None)
    body: dict[str, Any] = {
        "date": wanted.isoformat(),
        "status": edition.get("status"),
        "items": items,
        "mcqs": mcqs,
        "dates": [d["edition_date"] for d in dates],
        "next_at": ca.publish_at_for(ca.edition_date_for(_now())).isoformat(),
    }
    if preview:
        body["preview"] = True
        body["stats"] = edition.get("stats") or {}
        body["error"] = edition.get("error")
    return body


@router.get("/ca/pages")
def ca_pages():
    """Every published day (newest first, at most PAGES_DAYS) with its visible stories
    and quiz questions in English. The website build turns each story into a public
    page (scripts/generate-ca-pages.ts); hidden cards are left out."""
    if not _live():
        raise HTTPException(404, "Current affairs are not available yet.")
    return _cached_public("pages", _pages_body)


def _all_rows(build) -> list[dict]:
    """Every row of a query, a page of _PAGE_ROWS at a time."""
    rows: list[dict] = []
    start = 0
    while True:
        batch = build().range(start, start + _PAGE_ROWS - 1).execute().data or []
        rows.extend(batch)
        if len(batch) < _PAGE_ROWS:
            return rows
        start += _PAGE_ROWS


def _pages_body() -> dict:
    days = (
        supabase.table("ca_editions").select("edition_date").eq("status", "published")
        .order("edition_date", desc=True).limit(PAGES_DAYS).execute().data or []
    )
    dates = [d["edition_date"] for d in days]
    if not dates:
        return {"editions": []}
    oldest = dates[-1]
    items = _all_rows(lambda: supabase.table("ca_items").select("edition_date, rank, category, tags, en, sources")
                      .eq("hidden", False).gte("edition_date", oldest)
                      .order("edition_date", desc=True).order("rank"))
    mcqs = _all_rows(lambda: supabase.table("ca_mcqs").select("edition_date, rank, item_rank, answer, en")
                     .gte("edition_date", oldest).order("edition_date", desc=True).order("rank"))
    by_day: dict[str, list[dict]] = {}
    for i in items:
        en = i.get("en") if isinstance(i.get("en"), dict) else None
        if not en or not en.get("headline"):
            continue
        category = i.get("category") or "national"
        by_day.setdefault(i["edition_date"], []).append({
            "rank": i["rank"],
            "category": category,
            "category_label": ca.CATEGORIES.get(category, ("Current affairs", ""))[0],
            "tags": i.get("tags") or [],
            "en": en,
            "source_names": source_names(i.get("sources")),
        })
    quiz: dict[str, list[dict]] = {}
    for m in mcqs:
        if isinstance(m.get("en"), dict) and m.get("item_rank") is not None:
            quiz.setdefault(m["edition_date"], []).append(
                {"rank": m["rank"], "item_rank": m["item_rank"], "answer": m.get("answer"), "en": m["en"]})
    editions = []
    for day in dates:
        stories = by_day.get(day) or []
        if not stories:
            continue
        shown = {s["rank"] for s in stories}
        editions.append({"date": day, "items": stories,
                         "mcqs": [m for m in quiz.get(day, []) if m["item_rank"] in shown]})
    return {"editions": editions}


def _reporter_key(user: dict, request: Request) -> str:
    if user.get("uid"):
        return f"u:{user['uid']}"
    ip = client_ip(request)
    ua = request.headers.get("user-agent", "")
    return "a:" + hashlib.sha256(f"{ip}|{ua}".encode()).hexdigest()[:32]


@router.post("/ca/items/{item_id}/report")
def ca_report(
    item_id: int,
    request: Request,
    payload: dict = Body(default={}),
    user: dict = Depends(optional_user),
):
    rows = supabase.table("ca_items").select("id, hidden").eq("id", item_id).limit(1).execute().data or []
    if not rows:
        raise HTTPException(404, "Card not found.")
    reason = ca.clean_text((payload or {}).get("reason"), 300)
    reporter_key = _reporter_key(user, request)
    signed_in = reporter_key.startswith("u:")
    if not signed_in:
        # A visitor who is not signed in can be anyone (a new User-Agent is a new "person"),
        # so their reports only reach the owner and never hide a card. Cap them per card so
        # a script cannot fill the table.
        anon = (
            supabase.table("ca_reports").select("id", count="exact")
            .eq("item_id", item_id).like("reporter_key", "a:%").execute().count or 0
        )
        if anon >= ANON_REPORTS_PER_CARD:
            return {"ok": True}
    supabase.table("ca_reports").upsert(
        {"item_id": item_id, "reporter_key": reporter_key, "reason": reason},
        on_conflict="item_id,reporter_key", ignore_duplicates=True,
    ).execute()
    count = (
        supabase.table("ca_reports").select("id", count="exact").eq("item_id", item_id).execute().count or 0
    )
    signed_in_count = (
        supabase.table("ca_reports").select("id", count="exact")
        .eq("item_id", item_id).like("reporter_key", "u:%").execute().count or 0
    )
    fields: dict[str, Any] = {"report_count": count}
    if signed_in_count >= REPORTS_TO_HIDE:
        fields["hidden"] = True
    supabase.table("ca_items").update(fields).eq("id", item_id).execute()
    if fields.get("hidden") and not rows[0].get("hidden"):
        clear_public_cache()
    owner_alerts.flush()  # email the owner now; never raises
    return {"ok": True}


@router.post("/ca/items/{item_id}/hidden")
def ca_set_hidden(item_id: int, payload: dict = Body(...), user: dict = Depends(optional_user)):
    if not _is_admin(user):
        raise HTTPException(403, "Admins only.")
    hidden = bool((payload or {}).get("hidden"))
    fields: dict[str, Any] = {"hidden": hidden}
    if not hidden:
        fields["report_count"] = 0
        supabase.table("ca_reports").delete().eq("item_id", item_id).execute()
    res = supabase.table("ca_items").update(fields).eq("id", item_id).execute()
    if not res.data:
        raise HTTPException(404, "Card not found.")
    clear_public_cache()
    return {"ok": True, "hidden": hidden}
