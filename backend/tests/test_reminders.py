"""Tests for the reminders router (routers/reminders.py)."""
from datetime import date, datetime, timedelta, timezone

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from tests.conftest import ExecuteResult
from routers import reminders as mod

TODAY = date(2026, 12, 3)
NOW = datetime(2026, 12, 3, 13, 30, tzinfo=timezone.utc)
ENDPOINT = "https://fcm.googleapis.com/fcm/send/abc123"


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
    mod._cache.clear()
    monkeypatch.setattr(mod, "supabase", fake_db)
    monkeypatch.setattr(mod, "_resolve_uid_pair", lambda user: (user["uid"], user["uid"]))


def _authed(app, uid="student-1"):
    app.dependency_overrides[mod.get_current_user] = lambda: {"uid": uid, "auth_provider": "firebase"}


# ── Messages ─────────────────────────────────────────────────────────────────

def test_push_message_mentions_streak_when_it_is_at_risk():
    msg = mod.push_message(5, 0, "APPSC")
    assert "5-day streak" in msg["title"]
    assert msg["url"].startswith("/?")


def test_push_message_nudges_a_half_finished_set():
    assert mod.push_message(5, 4, "APPSC")["title"] == "Finish today's 10"


def test_push_message_for_a_new_student_names_the_board():
    msg = mod.push_message(0, 0, "TSPSC")
    assert msg["title"] == "Your Today's 10 is ready"
    assert "TSPSC" in msg["body"]


def test_email_content_escapes_name_and_has_unsubscribe():
    content = mod.email_content("start", "<b>Ravi</b> Kumar", 0, "https://api.example/unsub?token=x")
    assert "<b>Ravi</b>" not in content["html"]
    assert "&lt;b&gt;Ravi&lt;/b&gt;" in content["html"]
    assert "unsub?token=x" in content["text"] and "unsub?token=x" in content["html"]
    assert content["subject"].startswith("<b>Ravi</b>,")  # plain-text subject, not HTML


def test_email_content_comeback_says_days_away():
    assert "5 days ago" in mod.email_content("comeback", "Sita", 5, "u")["text"]


# ── Who gets an email ────────────────────────────────────────────────────────

def _kind(*, created_days=10, last_active=None, prefs=None):
    return mod.pick_email_kind(
        created_at=NOW - timedelta(days=created_days), last_active=last_active,
        prefs=prefs or {}, today=TODAY, now=NOW,
    )


def test_never_started_student_gets_start_email_after_a_day():
    assert _kind(created_days=3) == "start"
    assert _kind(created_days=0) is None


def test_inactive_student_gets_comeback_and_active_one_does_not():
    assert _kind(last_active=TODAY - timedelta(days=2)) == "comeback"
    assert _kind(last_active=TODAY - timedelta(days=1)) is None
    assert _kind(last_active=TODAY) is None


def test_opt_out_and_recent_email_stop_emails():
    assert _kind(prefs={"email_opt_out": True}) is None
    recent = (NOW - timedelta(days=EMAIL_GAP_MINUS_ONE)).isoformat()
    assert _kind(prefs={"email_last_sent_at": recent}) is None
    old = (NOW - timedelta(days=mod.EMAIL_GAP_DAYS)).isoformat()
    assert _kind(prefs={"email_last_sent_at": old}) == "start"


EMAIL_GAP_MINUS_ONE = mod.EMAIL_GAP_DAYS - 1


def test_unanswered_emails_stop_unless_the_student_came_back():
    sent = (NOW - timedelta(days=10)).isoformat()
    prefs = {"email_last_sent_at": sent, "email_unanswered": mod.EMAIL_MAX_UNANSWERED}
    assert _kind(prefs=prefs) is None
    # They practised after that email, then went quiet again: the count resets.
    assert _kind(prefs=prefs, last_active=TODAY - timedelta(days=5)) == "comeback"


def test_last_active_ignores_zero_and_bad_keys():
    assert mod._last_active({"2026-12-01": 0, "bad": 3, "2026-11-30": 2}) == date(2026, 11, 30)
    assert mod._last_active(None) is None


# ── Subscribe ────────────────────────────────────────────────────────────────

def test_subscribe_saves_a_valid_subscription(app, client, fake_db):
    _authed(app)
    fake_db.queue(ExecuteResult(data=[{}]))
    res = client.post("/reminders/push/subscribe", json={
        "endpoint": ENDPOINT, "keys": {"p256dh": "key", "auth": "secret"}, "commission": "appsc",
    })
    assert res.status_code == 200 and res.json() == {"subscribed": True}


@pytest.mark.parametrize("endpoint", [
    "http://fcm.googleapis.com/x", "https://evil.example.com/x", "https://fcm.googleapis.com.evil.com/x", "",
])
def test_subscribe_rejects_unknown_push_services(app, client, endpoint):
    _authed(app)
    res = client.post("/reminders/push/subscribe", json={"endpoint": endpoint, "keys": {"p256dh": "k", "auth": "a"}})
    assert res.status_code == 400


def test_subscribe_requires_sign_in(client):
    res = client.post("/reminders/push/subscribe", json={"endpoint": ENDPOINT, "keys": {"p256dh": "k", "auth": "a"}})
    assert res.status_code in (401, 403)


# ── Run ──────────────────────────────────────────────────────────────────────

def test_run_rejects_a_missing_or_wrong_key(client, fake_db):
    fake_db.queue_for("app_secrets", ExecuteResult(data=[{"value": "right-key"}]))
    assert client.post("/reminders/run").status_code == 403
    assert client.post("/reminders/run", headers={"X-Cron-Key": "wrong"}).status_code == 403


def test_run_pushes_only_to_students_who_have_not_finished(client, fake_db, monkeypatch):
    monkeypatch.setattr(mod, "ist_today", lambda: TODAY)
    sent: list[tuple[str, dict]] = []

    def fake_send(sub, message):
        sent.append((sub["firebase_uid"], message))
        return {"done-student": "sent", "pending": "sent", "expired": "gone"}.get(sub["firebase_uid"], "failed")

    monkeypatch.setattr(mod, "_send_push", fake_send)
    sub = {"p256dh": "k", "auth": "a", "commission": "APPSC", "failure_count": 0, "last_sent_date": None}
    fake_db.queue_for("app_secrets", ExecuteResult(data=[{"value": "cron"}]))
    fake_db.queue_for("push_subscriptions",
        ExecuteResult(data=[
            {**sub, "id": "1", "firebase_uid": "done-student", "endpoint": ENDPOINT + "1"},
            {**sub, "id": "2", "firebase_uid": "pending", "endpoint": ENDPOINT + "2"},
            {**sub, "id": "3", "firebase_uid": "expired", "endpoint": ENDPOINT + "3"},
            {**sub, "id": "4", "firebase_uid": "already", "endpoint": ENDPOINT + "4", "last_sent_date": TODAY.isoformat()},
        ]),
        ExecuteResult(data=[{}]), ExecuteResult(data=[{}]),  # mark sent / delete expired
    )
    fake_db.queue_for("daily_sets", ExecuteResult(data=[{"firebase_uid": "done-student", "completed_at": NOW.isoformat()}]))
    fake_db.queue_for("user_stats_cache", ExecuteResult(data=[
        {"firebase_uid": "pending", "daily_activity": {"2026-12-02": 10, "2026-12-01": 10}},
    ]))
    fake_db.queue_for("app_settings", ExecuteResult(data=[{"value": "false"}]))
    fake_db.queue_for("reminder_runs", ExecuteResult(data=[{}]))

    res = client.post("/reminders/run", headers={"X-Cron-Key": "cron"})
    assert res.status_code == 200
    body = res.json()
    assert sorted(uid for uid, _ in sent) == ["expired", "pending"]
    assert "2-day streak" in dict(sent)["pending"]["title"]
    assert body["push"] == {"sent": 1, "failed": 0, "skipped_done": 1, "removed": 1}
    assert body["email"]["enabled"] is False


def test_run_sends_capped_emails_when_enabled(client, fake_db, monkeypatch):
    monkeypatch.setattr(mod, "ist_today", lambda: TODAY)
    monkeypatch.setattr(mod, "_now", lambda: NOW)
    monkeypatch.setattr(mod, "_RESEND_API_KEY", "test-key")
    emails: list[str] = []
    monkeypatch.setattr(mod, "_send_email", lambda to, content, u, o: emails.append(to) or True)

    fake_db.queue_for("app_secrets", ExecuteResult(data=[{"value": "cron"}]))
    fake_db.queue_for("push_subscriptions", ExecuteResult(data=[]))
    fake_db.queue_for("app_settings", ExecuteResult(data=[{"value": "true"}]), ExecuteResult(data=[{"value": "1"}]))
    created = (NOW - timedelta(days=30)).isoformat()
    fake_db.queue_for("user_profiles", ExecuteResult(data=[
        {"firebase_uid": "new", "display_name": "New", "email": "new@example.com", "created_at": created},
        {"firebase_uid": "away", "display_name": "Away", "email": "away@example.com", "created_at": created},
        {"firebase_uid": "active", "display_name": "Act", "email": "act@example.com", "created_at": created},
        {"firebase_uid": "bad", "display_name": "Bad", "email": "not-an-email", "created_at": created},
    ]))
    fake_db.queue_for("user_stats_cache", ExecuteResult(data=[
        {"firebase_uid": "away", "daily_activity": {"2026-11-28": 5}},
        {"firebase_uid": "active", "daily_activity": {"2026-12-03": 5}},
    ]))
    fake_db.queue_for("reminder_prefs",
        ExecuteResult(data=[]),                                   # prefs read
        ExecuteResult(data=[{"firebase_uid": "away", "unsubscribe_token": "11111111-1111-1111-1111-111111111111"}]),
        ExecuteResult(data=[{}]),                                 # record the send
    )
    fake_db.queue_for("reminder_runs", ExecuteResult(data=[{}]))

    body = client.post("/reminders/run", headers={"X-Cron-Key": "cron"}).json()
    assert emails == ["away@example.com"]  # cap 1; a returning student goes before a never-started one
    assert body["email"]["sent"] == 1 and body["email"]["eligible"] == 2


# ── Email opt-out ────────────────────────────────────────────────────────────

def test_unsubscribe_page_asks_for_confirmation(client):
    res = client.get("/reminders/unsubscribe?token=11111111-1111-1111-1111-111111111111")
    assert res.status_code == 200 and "<form" in res.text


def test_unsubscribe_post_opts_out(client, fake_db):
    fake_db.queue_for("reminder_prefs", ExecuteResult(data=[{"firebase_uid": "x"}]))
    res = client.post("/reminders/unsubscribe?token=11111111-1111-1111-1111-111111111111")
    assert res.status_code == 200 and "unsubscribed" in res.text


def test_unsubscribe_rejects_bad_tokens(client):
    assert "not valid" in client.get("/reminders/unsubscribe?token=../../x").text
    assert client.post("/reminders/unsubscribe?token=nope").status_code == 404


# ── VAPID ────────────────────────────────────────────────────────────────────

def test_public_key_is_generated_once_and_stored(client, fake_db):
    from py_vapid import Vapid
    stored = Vapid()
    stored.generate_keys()
    pem = stored.private_pem().decode()
    fake_db.queue_for("app_secrets",
        ExecuteResult(data=[]),                 # no key yet
        ExecuteResult(data=[{}]),               # insert
        ExecuteResult(data=[{"value": pem}]),   # re-read the winning key
    )
    key = client.get("/reminders/push/key").json()["public_key"]
    assert len(key) == 87 and "=" not in key  # 65-byte uncompressed point, base64url
    assert client.get("/reminders/push/key").json()["public_key"] == key  # cached


# ── Switches and update notifications ────────────────────────────────────────

def test_subscribe_rejects_a_switch_that_is_not_true_or_false(app, client):
    _authed(app)
    res = client.post("/reminders/push/subscribe", json={
        "endpoint": ENDPOINT, "keys": {"p256dh": "k", "auth": "a"}, "updates": "yes",
    })
    assert res.status_code == 400


def test_preferences_read_and_change(app, client, fake_db):
    _authed(app)
    fake_db.queue(ExecuteResult(data=[{"daily_reminder": True, "updates": None}]))
    assert client.get("/reminders/push/preferences", params={"endpoint": ENDPOINT}).json() == {
        "subscribed": True, "daily_reminder": True, "updates": True,
    }
    fake_db.queue(ExecuteResult(data=[{"daily_reminder": False, "updates": True}]))
    res = client.post("/reminders/push/preferences", json={"endpoint": ENDPOINT, "daily_reminder": False})
    assert res.json() == {"subscribed": True, "daily_reminder": False, "updates": True}


def test_preferences_for_an_unknown_browser(app, client, fake_db):
    _authed(app)
    fake_db.queue(ExecuteResult(data=[]))
    assert client.get("/reminders/push/preferences", params={"endpoint": ENDPOINT}).json()["subscribed"] is False
    fake_db.queue(ExecuteResult(data=[]))
    assert client.post("/reminders/push/preferences", json={"endpoint": ENDPOINT, "updates": True}).status_code == 404
    assert client.post("/reminders/push/preferences", json={"endpoint": ENDPOINT}).status_code == 400


def test_new_papers_for_one_board_become_one_notification():
    one = mod.new_papers_message("APPSC", [{"id": 7, "title": "APPSC Group 2 Prelims 2025"}])
    assert one["title"] == "New paper: APPSC Group 2 Prelims 2025"
    assert one["url"].startswith("/commission/APPSC")
    many = mod.new_papers_message("TSPSC", [{"id": i, "title": f"Paper {i}"} for i in (1, 2, 3)])
    assert many["title"] == "3 new TSPSC papers added"
    assert many["body"] == "Paper 1, Paper 2 and 1 more."


def test_announcement_links_stay_on_the_site():
    assert mod.announcement_message({"id": 1, "title": "t", "url": "https://evil.example"})["url"] == "/"
    assert mod.announcement_message({"id": 1, "title": "t", "url": "//evil.example"})["url"] == "/"
    assert mod.announcement_message({"id": 1, "title": "t", "url": "/premium"})["url"] == "/premium"


def test_plan_updates_matches_boards_and_respects_the_switch():
    broadcasts = [
        {"id": 1, "kind": "new_paper", "title": "APPSC Group 2 Prelims 2025", "exam_name": "APPSC Group 2 Prelims"},
        {"id": 2, "kind": "new_paper", "title": "APPSC Group 1 Prelims 2025", "exam_name": "APPSC Group 1 Prelims"},
        {"id": 3, "kind": "announcement", "title": "For everyone", "commission": None},
        {"id": 4, "kind": "announcement", "title": "TSPSC only", "commission": "TSPSC"},
    ]
    subs = [
        {"id": "a", "commission": "APPSC"},
        {"id": "t", "commission": "TSPSC"},
        {"id": "off", "commission": "APPSC", "updates": False},
        {"id": "none", "commission": None},
    ]
    plan = mod.plan_updates(broadcasts, subs)
    sent = {(sub["id"], msg["title"]) for sub, msg, _ in plan}
    assert sent == {
        ("a", "For everyone"), ("a", "2 new APPSC papers added"),
        ("t", "For everyone"), ("t", "TSPSC only"),
        ("none", "For everyone"),
    }
    paper_ids = next(ids for sub, msg, ids in plan if msg["title"].startswith("2 new"))
    assert sorted(paper_ids) == [1, 2]


def test_updates_wait_for_daytime(client, fake_db, monkeypatch):
    fake_db.queue_for("app_secrets", ExecuteResult(data=[{"value": "cron"}]))
    monkeypatch.setattr(mod, "_now", lambda: datetime(2026, 12, 3, 17, 0, tzinfo=timezone.utc))  # 22:30 IST
    body = client.post("/reminders/updates/run", headers={"X-Cron-Key": "cron"}).json()
    assert body["skipped"] == "outside sending hours"


def test_updates_run_sends_claimed_broadcasts(client, fake_db, monkeypatch):
    monkeypatch.setattr(mod, "_now", lambda: NOW)  # 19:00 IST
    sent: list[tuple[str, str]] = []
    monkeypatch.setattr(mod, "_send_push", lambda sub, msg, ttl=0: sent.append((sub["id"], msg["title"])) or "sent")
    row = {"id": 9, "kind": "announcement", "title": "Mock test is live", "body": "Try it", "url": "/", "commission": None}
    fake_db.queue_for("app_secrets", ExecuteResult(data=[{"value": "cron"}]))
    fake_db.queue_for("push_broadcasts",
        ExecuteResult(data=[row]),          # pending
        ExecuteResult(data=[{"id": 9}]),    # claim
        ExecuteResult(data=[{}]),           # mark sent
    )
    fake_db.queue_for("push_subscriptions", ExecuteResult(data=[
        {"id": "s1", "firebase_uid": "u1", "commission": "APPSC", "updates": True, "failure_count": 0},
        {"id": "s2", "firebase_uid": "u2", "commission": "TSPSC", "updates": False, "failure_count": 0},
    ]))
    fake_db.queue_for("reminder_runs", ExecuteResult(data=[{}]))
    body = client.post("/reminders/updates/run", headers={"X-Cron-Key": "cron"}).json()
    assert sent == [("s1", "Mock test is live")]
    alerts = body.pop("owner_alerts")
    assert body == {"broadcasts": 1, "sent": 1, "failed": 0, "removed": 0}
    assert alerts["sent"] is False  # no mail key in tests: nothing claimed, retried next hour


def test_daily_run_skips_browsers_with_the_daily_reminder_off(client, fake_db, monkeypatch):
    monkeypatch.setattr(mod, "ist_today", lambda: TODAY)
    monkeypatch.setattr(mod, "_send_push", lambda sub, msg: (_ for _ in ()).throw(AssertionError("should not send")))
    fake_db.queue_for("app_secrets", ExecuteResult(data=[{"value": "cron"}]))
    fake_db.queue_for("push_subscriptions", ExecuteResult(data=[
        {"id": "1", "firebase_uid": "u", "endpoint": ENDPOINT, "p256dh": "k", "auth": "a",
         "daily_reminder": False, "failure_count": 0, "last_sent_date": None},
    ]))
    fake_db.queue_for("app_settings", ExecuteResult(data=[{"value": "false"}]))
    fake_db.queue_for("reminder_runs", ExecuteResult(data=[{}]))
    body = client.post("/reminders/run", headers={"X-Cron-Key": "cron"}).json()
    assert body["push"]["sent"] == 0
