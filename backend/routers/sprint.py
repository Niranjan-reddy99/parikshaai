"""ParikshaGPT Sprint: the daily challenge leaderboard (the page lives at /sprint).

POST /sprint/daily         saves today's score (first score of the day wins)
POST /sprint/daily/claim   moves a guest score from this device onto the signed-in student
GET  /sprint/daily/board   today's leaderboard, the player count and the caller's place

Everyone gets the same challenge each day (the questions are generated in the
browser from the date), so only the score comes here. Guests are kept by a random
device id and count towards "players today" and percentiles; only signed-in
students appear by name on the board, as "First L.". One row per player per day:
key 'u:<uid>' for a signed-in student, 'd:<device id>' for a guest.

Scores are checked against the most the challenge allows (see DAILY_MAX_SCORE in
src/sprint/engine.ts), so an edited request cannot put an impossible score on top.
"""
from __future__ import annotations

import math
import re
import threading
import time
from datetime import date, datetime, timedelta, timezone
from typing import Any, Optional

from fastapi import APIRouter, Body, Depends, HTTPException, Query
from pydantic import BaseModel, Field

from auth import optional_user
from avatars import clean_avatar_id
from config import supabase
from routers.daily import IST

router = APIRouter()

TABLE = "sprint_daily"
DAILY_MAX_SCORE = 900
MAX_MATHS = 60            # the maths round is 60 s; points assume at most one per second
MAX_CHOICES = 10          # 5 reasoning + 5 GK
MATHS_MAX_POINTS = 8      # 5 points × 1.5 combo, rounded
CHOICE_MAX_POINTS = 45    # (20 + 10 speed bonus) × 1.5 combo
BOARD_SIZE = 20
BOARD_CACHE_S = 15
LATE_GRACE_MIN = 30       # a game started before midnight may finish just after it
_DEVICE_RE = re.compile(r"^[A-Za-z0-9-]{16,64}$")

_board_cache: dict[str, tuple[float, list[dict]]] = {}
_board_lock = threading.Lock()


class DailyScore(BaseModel):
    date: str
    device_id: str
    score: int = Field(ge=0)
    maths_correct: int = Field(ge=0)
    choice_correct: int = Field(ge=0)
    choice_total: int = Field(ge=0)
    accuracy: int = Field(ge=0, le=100)
    duration_ms: int = Field(ge=0)
    avatar_id: Optional[str] = None


class ClaimRequest(BaseModel):
    date: str
    device_id: str
    avatar_id: Optional[str] = None


# ── Pure helpers (unit-tested) ───────────────────────────────────────────────

def _now() -> datetime:
    return datetime.now(timezone.utc)


def accepted_dates(now: Optional[datetime] = None) -> set[str]:
    """Today in India, plus yesterday for the first few minutes after midnight."""
    local = (now or _now()).astimezone(IST)
    dates = {local.date().isoformat()}
    if local.hour == 0 and local.minute < LATE_GRACE_MIN:
        dates.add((local.date() - timedelta(days=1)).isoformat())
    return dates


def score_problem(s: DailyScore) -> Optional[str]:
    """Why a submitted score cannot be real, or None if it is possible."""
    if s.choice_total > MAX_CHOICES or s.choice_correct > s.choice_total:
        return "Question counts are not possible."
    if s.maths_correct > MAX_MATHS:
        return "Maths count is not possible."
    if s.score > DAILY_MAX_SCORE:
        return "Score is higher than the challenge allows."
    if s.score > s.maths_correct * MATHS_MAX_POINTS + s.choice_correct * CHOICE_MAX_POINTS:
        return "Score does not match the answers."
    return None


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


def build_board(rows: list[dict], me_key: Optional[str], device_id: str = "", size: int = BOARD_SIZE) -> dict:
    """The board response from today's rows (any order).

    Players are ranked by score, ties by who finished first. Ranks are shared on
    equal scores. "beat_percent" is the share of the other players with a lower
    score, so it is None until there is someone to compare with.
    """
    ordered = sorted(rows, key=lambda r: (-int(r.get("score") or 0), str(r.get("created_at") or "")))
    players = len(ordered)

    me_row = None
    if me_key:
        me_row = next((r for r in ordered if r.get("player_key") == me_key), None)
    if me_row is None and device_id:
        me_row = next((r for r in ordered if r.get("device_id") == device_id), None)

    named = [r for r in ordered if r.get("user_uid")]
    top: list[dict] = []
    for i, r in enumerate(named[:size]):
        score = int(r.get("score") or 0)
        rank = i + 1 if i == 0 or score != int(named[i - 1].get("score") or 0) else top[-1]["rank"]
        top.append({
            "rank": rank,
            "name": r.get("display_name") or "Aspirant",
            "avatar": clean_avatar_id(r.get("avatar_id")),
            "score": score,
            "is_me": me_row is not None and r is me_row,
        })

    me = None
    if me_row is not None:
        score = int(me_row.get("score") or 0)
        higher = sum(1 for r in ordered if int(r.get("score") or 0) > score)
        lower = sum(1 for r in ordered if int(r.get("score") or 0) < score)
        me = {
            "score": score,
            "position": higher + 1,
            "beat_percent": math.floor(100 * lower / (players - 1)) if players > 1 else None,
            "board_rank": sum(1 for r in named if int(r.get("score") or 0) > score) + 1,
            "on_board": any(t["is_me"] for t in top),
        }
    return {"players": players, "top": top, "me": me}


# ── Database ────────────────────────────────────────────────────────────────

_COLUMNS = "id, player_key, device_id, user_uid, display_name, avatar_id, score, created_at"


def _day_rows(play_date: str, fresh: bool = False) -> list[dict]:
    """Every score for one day, cached for a few seconds (the board is read often)."""
    now = time.monotonic()
    if not fresh:
        with _board_lock:
            hit = _board_cache.get(play_date)
            if hit and now - hit[0] < BOARD_CACHE_S:
                return hit[1]
    out: list[dict] = []
    offset, page = 0, 1000
    while True:
        rows = (
            supabase.table(TABLE).select(_COLUMNS).eq("play_date", play_date)
            .range(offset, offset + page - 1).execute().data or []
        )
        out.extend(rows)
        if len(rows) < page or offset >= 20000:
            break
        offset += page
    with _board_lock:
        _board_cache[play_date] = (now, out)
    return out


def _forget_day(play_date: str) -> None:
    with _board_lock:
        _board_cache.pop(play_date, None)


def _player(user: dict) -> tuple[Optional[str], str]:
    """(uid, display name) of the signed-in caller, or (None, '') for a guest."""
    uid = str(user.get("uid") or "") if user else ""
    if not uid:
        return None, ""
    return uid, short_name(str(user.get("name") or ""))


def _existing(play_date: str, uid: Optional[str], device_id: str) -> tuple[Optional[dict], Optional[dict]]:
    """Today's row for this student (by uid) and for this device, if any."""
    keys = [f"d:{device_id}"] + ([f"u:{uid}"] if uid else [])
    rows = (
        supabase.table(TABLE).select(_COLUMNS).eq("play_date", play_date).in_("player_key", keys)
        .execute().data or []
    )
    by_user = next((r for r in rows if uid and r.get("player_key") == f"u:{uid}"), None)
    by_device = next((r for r in rows if r.get("player_key") == f"d:{device_id}"), None)
    return by_user, by_device


def _move_to_user(row: dict, uid: str, name: str, avatar_id: Optional[str] = None) -> None:
    supabase.table(TABLE).update({
        "player_key": f"u:{uid}", "user_uid": uid, "display_name": name, "avatar_id": avatar_id,
    }).eq("id", row["id"]).execute()


def _check_device(device_id: str) -> None:
    if not _DEVICE_RE.match(device_id or ""):
        raise HTTPException(422, "Invalid device id.")


def _check_date(play_date: str) -> None:
    if play_date not in accepted_dates():
        raise HTTPException(422, "Scores can only be saved for today's challenge.")


# ── Routes ──────────────────────────────────────────────────────────────────

@router.post("/sprint/daily")
def submit_daily(payload: DailyScore = Body(...), user: dict = Depends(optional_user)) -> dict[str, Any]:
    _check_device(payload.device_id)
    _check_date(payload.date)
    if problem := score_problem(payload):
        raise HTTPException(422, problem)

    uid, name = _player(user)
    by_user, by_device = _existing(payload.date, uid, payload.device_id)

    if by_user is not None:
        return {"saved": False, "reason": "already_played", "score": by_user.get("score")}
    if by_device is not None:
        # This device already has today's score (first one wins). If the student
        # has signed in since, the score now carries their name.
        if uid:
            _move_to_user(by_device, uid, name, clean_avatar_id(payload.avatar_id))
            _forget_day(payload.date)
        return {"saved": False, "reason": "already_played", "score": by_device.get("score")}

    row = {
        "play_date": payload.date,
        "player_key": f"u:{uid}" if uid else f"d:{payload.device_id}",
        "device_id": payload.device_id,
        "user_uid": uid,
        "display_name": name or None,
        "avatar_id": clean_avatar_id(payload.avatar_id) if uid else None,
        "score": payload.score,
        "maths_correct": payload.maths_correct,
        "choice_correct": payload.choice_correct,
        "choice_total": payload.choice_total,
        "accuracy": payload.accuracy,
        "duration_ms": min(payload.duration_ms, 30 * 60 * 1000),
    }
    try:
        supabase.table(TABLE).insert(row).execute()
    except Exception as exc:  # a second tab won the race: the unique key keeps one row
        if "duplicate" in str(exc).lower() or "23505" in str(exc):
            return {"saved": False, "reason": "already_played"}
        raise HTTPException(503, "Could not save the score right now.") from exc
    _forget_day(payload.date)
    return {"saved": True, "score": payload.score}


@router.post("/sprint/daily/claim")
def claim_daily(payload: ClaimRequest = Body(...), user: dict = Depends(optional_user)) -> dict[str, Any]:
    uid, name = _player(user)
    if not uid:
        raise HTTPException(401, "Sign in to put your score on the leaderboard.")
    _check_device(payload.device_id)
    _check_date(payload.date)
    by_user, by_device = _existing(payload.date, uid, payload.device_id)
    if by_device is None:
        return {"claimed": False, "reason": "nothing_to_claim" if by_user is None else "already_named"}
    if by_user is not None:
        # They already have a named score today; the guest score is a second try.
        supabase.table(TABLE).delete().eq("id", by_device["id"]).execute()
        _forget_day(payload.date)
        return {"claimed": False, "reason": "already_named"}
    _move_to_user(by_device, uid, name, clean_avatar_id(payload.avatar_id))
    _forget_day(payload.date)
    return {"claimed": True}


@router.get("/sprint/daily/board")
def daily_board(
    date_: str = Query(..., alias="date"),
    device_id: str = Query(""),
    user: dict = Depends(optional_user),
) -> dict[str, Any]:
    try:
        play_date = date.fromisoformat(date_).isoformat()
    except ValueError:
        raise HTTPException(422, "Invalid date.")
    uid, _ = _player(user)
    device = device_id if _DEVICE_RE.match(device_id or "") else ""
    try:
        rows = _day_rows(play_date)
    except Exception as exc:
        raise HTTPException(503, "Leaderboard unavailable right now.") from exc
    board = build_board(rows, f"u:{uid}" if uid else None, device)
    return {"date": play_date, **board}
