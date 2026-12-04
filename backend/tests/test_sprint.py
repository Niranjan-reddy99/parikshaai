"""Tests for the Sprint leaderboard router (routers/sprint.py)."""
from datetime import datetime, timezone

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from tests.conftest import ExecuteResult
from routers import sprint as mod

TODAY = "2026-12-04"
NOW = datetime(2026, 12, 4, 6, 0, tzinfo=timezone.utc)          # 11:30 IST
DEVICE = "0f8e3c1a-1b2c-4d5e-9f00-123456789abc"
GOOD = {
    "date": TODAY, "device_id": DEVICE, "score": 420, "maths_correct": 30,
    "choice_correct": 8, "choice_total": 10, "accuracy": 85, "duration_ms": 150000,
}


@pytest.fixture
def app():
    fastapi_app = FastAPI()
    fastapi_app.include_router(mod.router)
    return fastapi_app


@pytest.fixture
def client(app):
    return TestClient(app)


@pytest.fixture(autouse=True)
def _isolate(monkeypatch, fake_db):
    mod._board_cache.clear()
    monkeypatch.setattr(mod, "supabase", fake_db)
    monkeypatch.setattr(mod, "_now", lambda: NOW)


def _as(app, user=None):
    app.dependency_overrides[mod.optional_user] = lambda: (user or {})


STUDENT = {"uid": "sb-1", "name": "Ravi Kumar Reddy", "auth_provider": "supabase"}


# ── Pure helpers ────────────────────────────────────────────────────────────

def test_accepted_dates_is_today_in_india():
    assert mod.accepted_dates(NOW) == {TODAY}


def test_accepted_dates_allows_yesterday_just_after_midnight():
    just_after = datetime(2026, 12, 3, 18, 40, tzinfo=timezone.utc)  # 00:10 IST on the 4th
    assert mod.accepted_dates(just_after) == {TODAY, "2026-12-03"}


@pytest.mark.parametrize("changes,expected", [
    ({}, None),
    ({"score": 901}, "Score is higher"),
    ({"choice_total": 11}, "Question counts"),
    ({"choice_correct": 9, "choice_total": 8}, "Question counts"),
    ({"maths_correct": 61}, "Maths count"),
    ({"score": 400, "maths_correct": 0, "choice_correct": 2}, "does not match"),
])
def test_score_problem(changes, expected):
    problem = mod.score_problem(mod.DailyScore(**{**GOOD, **changes}))
    if expected is None:
        assert problem is None
    else:
        assert expected in problem


def test_best_possible_score_is_accepted():
    best = mod.DailyScore(**{**GOOD, "score": 900, "maths_correct": 60, "choice_correct": 10})
    assert mod.score_problem(best) is None


@pytest.mark.parametrize("full,short", [
    ("Ravi Kumar Reddy", "Ravi R."),
    ("lakshmi", "Lakshmi"),
    ("", "Aspirant"),
    ("someone@gmail.com", "Aspirant"),
    ("  Anil   Varma ", "Anil V."),
])
def test_short_name(full, short):
    assert mod.short_name(full) == short


def _row(key, score, at, uid=None, name=None, device=None):
    return {"id": key, "player_key": key, "user_uid": uid, "display_name": name,
            "device_id": device, "score": score, "created_at": at}


def test_board_ranks_named_players_and_finds_a_guest():
    rows = [
        _row("u:a", 500, "2026-12-04T05:00", uid="a", name="Asha K."),
        _row("d:guest", 450, "2026-12-04T05:01", device=DEVICE),
        _row("u:b", 500, "2026-12-04T05:02", uid="b", name="Bala S."),
        _row("u:c", 300, "2026-12-04T05:03", uid="c", name="Chitra P."),
        _row("d:x", 100, "2026-12-04T05:04", device="other-device-123456"),
    ]
    board = mod.build_board(rows, None, DEVICE)
    assert board["players"] == 5
    # Equal scores share a rank; the earlier finisher is listed first.
    assert [(t["rank"], t["name"]) for t in board["top"]] == [(1, "Asha K."), (1, "Bala S."), (3, "Chitra P.")]
    assert board["me"] == {"score": 450, "position": 3, "beat_percent": 50, "board_rank": 3, "on_board": False}


def test_board_marks_the_signed_in_student():
    rows = [_row("u:a", 500, "1", uid="a", name="Asha K."), _row("u:b", 200, "2", uid="b", name="Bala S.")]
    board = mod.build_board(rows, "u:b", "")
    assert board["top"][1]["is_me"] is True
    assert board["me"]["on_board"] is True
    assert board["me"]["beat_percent"] == 0


def test_board_with_one_player_has_no_percentile():
    board = mod.build_board([_row("d:g", 300, "1", device=DEVICE)], None, DEVICE)
    assert board["me"]["beat_percent"] is None
    assert board["top"] == []


def test_board_without_the_caller_has_no_me():
    assert mod.build_board([_row("u:a", 1, "1", uid="a")], None, "")["me"] is None


# ── Submit ──────────────────────────────────────────────────────────────────

def test_guest_score_is_saved(app, client, fake_db):
    _as(app)
    fake_db.queue(ExecuteResult(data=[]), ExecuteResult(data=[{"id": 1}]))
    res = client.post("/sprint/daily", json=GOOD)
    assert res.status_code == 200
    assert res.json() == {"saved": True, "score": 420}


def test_second_score_from_the_same_device_is_ignored(app, client, fake_db):
    _as(app)
    fake_db.queue(ExecuteResult(data=[_row(f"d:{DEVICE}", 300, "1", device=DEVICE)]))
    res = client.post("/sprint/daily", json={**GOOD, "score": 550})
    assert res.json() == {"saved": False, "reason": "already_played", "score": 300}


def test_signed_in_student_who_played_as_guest_gets_the_guest_score(app, client, fake_db):
    _as(app, STUDENT)
    fake_db.queue(ExecuteResult(data=[_row(f"d:{DEVICE}", 300, "1", device=DEVICE)]), ExecuteResult(data=[]))
    res = client.post("/sprint/daily", json=GOOD)
    assert res.json()["reason"] == "already_played"
    assert not fake_db._queue  # the guest row was moved onto the student


def test_student_cannot_play_twice_from_another_device(app, client, fake_db):
    _as(app, STUDENT)
    fake_db.queue(ExecuteResult(data=[_row("u:sb-1", 350, "1", uid="sb-1")]))
    assert client.post("/sprint/daily", json=GOOD).json()["score"] == 350


def test_impossible_score_is_rejected(app, client):
    _as(app)
    assert client.post("/sprint/daily", json={**GOOD, "score": 2000}).status_code == 422


def test_old_date_is_rejected(app, client):
    _as(app)
    assert client.post("/sprint/daily", json={**GOOD, "date": "2026-12-01"}).status_code == 422


def test_bad_device_id_is_rejected(app, client):
    _as(app)
    assert client.post("/sprint/daily", json={**GOOD, "device_id": "x; drop"}).status_code == 422


def test_race_between_two_tabs_keeps_one_row(app, client, fake_db):
    _as(app)
    fake_db.queue(ExecuteResult(data=[]), RuntimeError('duplicate key value violates unique constraint "sprint_daily_one_per_day"'))
    assert client.post("/sprint/daily", json=GOOD).json() == {"saved": False, "reason": "already_played"}


# ── Claim ───────────────────────────────────────────────────────────────────

def test_claim_needs_sign_in(app, client):
    _as(app)
    assert client.post("/sprint/daily/claim", json={"date": TODAY, "device_id": DEVICE}).status_code == 401


def test_claim_moves_the_guest_score(app, client, fake_db):
    _as(app, STUDENT)
    fake_db.queue(ExecuteResult(data=[_row(f"d:{DEVICE}", 300, "1", device=DEVICE)]), ExecuteResult(data=[]))
    assert client.post("/sprint/daily/claim", json={"date": TODAY, "device_id": DEVICE}).json() == {"claimed": True}


def test_claim_keeps_the_named_score_when_both_exist(app, client, fake_db):
    _as(app, STUDENT)
    fake_db.queue(
        ExecuteResult(data=[_row("u:sb-1", 500, "1", uid="sb-1"), _row(f"d:{DEVICE}", 300, "2", device=DEVICE)]),
        ExecuteResult(data=[]),
    )
    assert client.post("/sprint/daily/claim", json={"date": TODAY, "device_id": DEVICE}).json()["reason"] == "already_named"


def test_claim_with_nothing_to_claim(app, client, fake_db):
    _as(app, STUDENT)
    fake_db.queue(ExecuteResult(data=[]))
    assert client.post("/sprint/daily/claim", json={"date": TODAY, "device_id": DEVICE}).json()["reason"] == "nothing_to_claim"


# ── Board ───────────────────────────────────────────────────────────────────

def test_board_endpoint(app, client, fake_db):
    _as(app)
    fake_db.queue(ExecuteResult(data=[_row("u:a", 500, "1", uid="a", name="Asha K."), _row(f"d:{DEVICE}", 200, "2", device=DEVICE)]))
    res = client.get(f"/sprint/daily/board?date={TODAY}&device_id={DEVICE}")
    body = res.json()
    assert res.status_code == 200
    assert body["date"] == TODAY and body["players"] == 2
    assert body["me"]["position"] == 2


def test_board_is_cached_briefly(app, client, fake_db):
    _as(app)
    fake_db.queue(ExecuteResult(data=[]))
    client.get(f"/sprint/daily/board?date={TODAY}")
    # A second read inside the cache window makes no database call (none queued).
    assert client.get(f"/sprint/daily/board?date={TODAY}").json()["players"] == 0


def test_board_bad_date(app, client):
    _as(app)
    assert client.get("/sprint/daily/board?date=yesterday").status_code == 422


def test_board_when_the_database_is_down(app, client, fake_db):
    _as(app)
    fake_db.queue(RuntimeError("db down"))
    assert client.get(f"/sprint/daily/board?date={TODAY}").status_code == 503


# ── Avatars ─────────────────────────────────────────────────────────────────

def test_board_shows_chosen_avatars_and_drops_unknown_ones():
    rows = [
        {**_row("u:a", 500, "1", uid="a", name="Asha K."), "avatar_id": "headscarf"},
        {**_row("u:b", 400, "2", uid="b", name="Bala S."), "avatar_id": "javascript:alert(1)"},
        _row("u:c", 300, "3", uid="c", name="Chitra P."),
    ]
    top = mod.build_board(rows, None, "")["top"]
    assert [t["avatar"] for t in top] == ["headscarf", None, None]


def test_guest_submit_with_avatar_is_still_saved(app, client, fake_db):
    _as(app)
    fake_db.queue(ExecuteResult(data=[]), ExecuteResult(data=[{"id": 1}]))
    assert client.post("/sprint/daily", json={**GOOD, "avatar_id": "turban"}).json()["saved"] is True


def test_claim_accepts_an_avatar(app, client, fake_db):
    _as(app, STUDENT)
    fake_db.queue(ExecuteResult(data=[_row(f"d:{DEVICE}", 300, "1", device=DEVICE)]), ExecuteResult(data=[]))
    res = client.post("/sprint/daily/claim", json={"date": TODAY, "device_id": DEVICE, "avatar_id": "side-part"})
    assert res.json() == {"claimed": True}


def test_avatar_ids_match_the_frontend_list():
    import pathlib, re
    from avatars import AVATAR_IDS
    ts = (pathlib.Path(__file__).resolve().parents[2] / "src/lib/avatars.ts").read_text()
    assert set(re.findall(r"\{ id: '([a-z-]+)'", ts)) == AVATAR_IDS
    for avatar in AVATAR_IDS:
        assert (pathlib.Path(__file__).resolve().parents[2] / f"public/avatars/{avatar}.webp").exists()
