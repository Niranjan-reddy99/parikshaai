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


# ── The daily current affairs notification and email ─────────────────────────

def test_ca_slug_matches_the_website_addresses():
    # Same cases as src/lib/caSlug.test.ts: email links must open the same story page.
    assert mod.ca_slug("India and Canada Conclude **CEPA** Talks") == "india-and-canada-conclude-cepa-talks"
    assert mod.ca_slug("HYDRAA Reclaims Land Worth ₹250 Crore") == "hydraa-reclaims-land-worth-rs-250-crore"
    assert mod.ca_slug("India's R&D push: Sagarmala 2.0") == "indias-r-and-d-push-sagarmala-2-0"
    assert mod.ca_slug("") == "story"
    assert mod.ca_slug("తెలుగు") == "story"
    slug = mod.ca_slug("Union Cabinet approves the National Critical Mineral Mission with an outlay of "
                       "sixteen thousand crore rupees over seven years")
    assert len(slug) <= 80 and not slug.endswith("-")
    assert "union-cabinet-approves-the-national-critical-mineral-mission-with-an-outlay-of-sixteen".startswith(slug)
    items = [
        {"rank": 2, "en": {"headline": "Nipah watch"}},
        {"rank": 1, "en": {"headline": "Nipah watch"}},
        {"rank": 3, "en": {"headline": "ISRO opens START"}},
    ]
    assert mod.ca_story_slugs(items) == {1: "nipah-watch", 2: "nipah-watch-2", 3: "isro-opens-start"}


def test_daily_news_message_counts_and_mentions_a_streak_at_risk():
    msg = mod.daily_news_message(10, 10)
    assert msg["title"] == "Today's current affairs are ready"
    assert msg["body"] == "10 exam-focused updates for APPSC, TGPSC and UPSC, with a 10-question quiz."
    assert msg["url"].startswith("/current-affairs?") and msg["tag"] == "daily"
    assert "streak" not in mod.daily_news_message(10, 0, streak=6, set_done=True)["body"]
    assert "6-day streak" in mod.daily_news_message(10, 0, streak=6, set_done=False)["body"]


CA_ITEMS = [
    {"rank": 2, "category": "economy", "en": {"headline": "RBI keeps the **repo rate** at 5.5%"}},
    {"rank": 1, "category": "polity", "en": {"headline": "India & Canada sign CEPA"}},
]


def test_news_email_lists_headlines_with_story_links_and_unsubscribe():
    content = mod.news_email_content(
        day=TODAY, items=CA_ITEMS, mcqs=10, name="<b>Ravi</b> Kumar",
        papers=[{"title": "APPSC Group 2 Prelims 2025", "commission": "APPSC"}],
        unsubscribe_url="https://api.example/unsub?token=x",
    )
    assert content["subject"] == "3 Dec current affairs: India & Canada sign CEPA"
    assert "&lt;b&gt;Ravi&lt;/b&gt;" in content["html"] and "<b>Ravi</b>" not in content["html"]
    story = "/current-affairs/2026-12-03/india-and-canada-sign-cepa?utm_source=daily"
    assert story in content["html"] and story in content["text"]
    html_body = content["html"]
    assert html_body.index("India &amp; Canada") < html_body.index("RBI keeps the repo rate")  # rank order
    assert "**" not in html_body and "Polity &amp; Governance" in html_body
    assert "Read all 2 and take the quiz" in html_body
    assert "APPSC Group 2 Prelims 2025" in html_body and "/commission/APPSC?" in html_body
    assert "unsub?token=x" in content["text"] and "unsub?token=x" in html_body


def _sub(sid, uid, **extra):
    return {"id": sid, "firebase_uid": uid, "endpoint": ENDPOINT + sid, "p256dh": "k", "auth": "a",
            "failure_count": 0, "last_sent_date": None, **extra}


def test_news_push_claims_each_browser_once_and_gives_back_failed_claims(fake_db, monkeypatch):
    sent: list[tuple[str, dict]] = []
    outcomes = {"a": "sent", "b": "failed"}
    monkeypatch.setattr(mod, "_send_push", lambda sub, msg: sent.append((sub["id"], msg)) or outcomes[sub["id"]])
    updates: list[dict] = []
    fake_db.queue_for("push_subscriptions",
        ExecuteResult(data=[
            _sub("a", "u1"), _sub("b", "u2", last_sent_date="2026-12-01"),
            _sub("c", "u3"),                                         # another run took it first
            _sub("off", "u4", daily_reminder=False, updates=False),  # switched off
            _sub("done", "u5", last_sent_date=TODAY.isoformat()),    # already notified today
        ]),
        ExecuteResult(data=[{"id": "a"}, {"id": "b"}]),               # the claim
        ExecuteResult(data=[{}]),                                     # failed: give the claim back
    )
    fake_db.queue_for("daily_sets", ExecuteResult(data=[]))
    fake_db.queue_for("user_stats_cache", ExecuteResult(data=[{"firebase_uid": "u1", "daily_activity": {"2026-12-02": 10, "2026-12-01": 10}}]))
    original = mod._record_outcome
    monkeypatch.setattr(mod, "_record_outcome", lambda sub, outcome, counts, **kw: updates.append(kw) or original(sub, outcome, counts, **kw))
    counts = mod.run_news_push(TODAY, 10, 10)
    assert sorted(sid for sid, _ in sent) == ["a", "b"]
    assert "2-day streak" in dict(sent)["a"]["body"]
    assert counts == {"sent": 1, "failed": 1, "removed": 0}
    assert {"on_failed": {"last_sent_date": "2026-12-01"}} in updates


def test_seven_pm_reminder_skips_browsers_notified_by_the_news_push(client, fake_db, monkeypatch):
    monkeypatch.setattr(mod, "ist_today", lambda: TODAY)
    monkeypatch.setattr(mod, "_send_push", lambda sub, msg: (_ for _ in ()).throw(AssertionError("no second push")))
    fake_db.queue_for("app_secrets", ExecuteResult(data=[{"value": "cron"}]))
    fake_db.queue_for("push_subscriptions", ExecuteResult(data=[_sub("a", "u1", last_sent_date=TODAY.isoformat())]))
    fake_db.queue_for("app_settings", ExecuteResult(data=[{"value": "false"}]))
    fake_db.queue_for("reminder_runs", ExecuteResult(data=[{}]))
    body = client.post("/reminders/run", headers={"X-Cron-Key": "cron"}).json()
    assert body["push"]["sent"] == 0


EVENING = datetime(2026, 12, 3, 12, 35, tzinfo=timezone.utc)  # 6:05 PM IST


def _email_setup(fake_db, monkeypatch, *, limit="3", prefs=None, profiles=None):
    monkeypatch.setattr(mod, "_RESEND_API_KEY", "test-key")
    monkeypatch.setattr(mod.time, "sleep", lambda s: None)
    fake_db.queue_for("app_settings", ExecuteResult(data=[{"value": "true"}]), ExecuteResult(data=[{"value": limit}]))
    fake_db.queue_for("ca_editions", ExecuteResult(data=[{"status": "published", "stats": {"mcqs": 10}}]))
    created = (EVENING - timedelta(days=30)).isoformat()
    fake_db.queue_for("user_profiles", ExecuteResult(data=profiles or [
        {"firebase_uid": "new", "display_name": "New", "email": "new@example.com", "created_at": created},
        {"firebase_uid": "away", "display_name": "Away", "email": "away@example.com", "created_at": created},
        {"firebase_uid": "active", "display_name": "Act", "email": "act@example.com", "created_at": created},
        {"firebase_uid": "twin", "display_name": "Act", "email": "ACT@example.com", "created_at": created},
        {"firebase_uid": "out", "display_name": "Out", "email": "out@example.com", "created_at": created},
        {"firebase_uid": "bad", "display_name": "Bad", "email": "not-an-email", "created_at": created},
    ]))
    fake_db.queue_for("user_stats_cache", ExecuteResult(data=[
        {"firebase_uid": "away", "daily_activity": {"2026-11-28": 5}},
        {"firebase_uid": "active", "daily_activity": {"2026-12-03": 5}},
        {"firebase_uid": "twin", "daily_activity": {"2026-11-01": 5}},
    ]))
    fake_db.queue_for("ca_items", ExecuteResult(data=CA_ITEMS))
    fake_db.queue_for("push_broadcasts", ExecuteResult(data=[]))
    fake_db.queue_for("reminder_prefs", ExecuteResult(data=prefs if prefs is not None else [
        {"firebase_uid": "out", "email_opt_out": True, "unsubscribe_token": "t-out"},
        {"firebase_uid": "active", "email_opt_out": False, "unsubscribe_token": "t-active"},
    ]))


def test_news_email_goes_to_each_address_once_within_the_daily_limit(fake_db, monkeypatch):
    _email_setup(fake_db, monkeypatch, limit="2")
    batches: list[list[dict]] = []
    monkeypatch.setattr(mod, "_send_email_batch", lambda payloads: batches.append(payloads) or "sent")
    fake_db.queue_for("reminder_prefs",
        ExecuteResult(data=[{}]),                                               # create missing rows
        ExecuteResult(data=[{"firebase_uid": "active", "unsubscribe_token": "t-active"},
                            {"firebase_uid": "away", "unsubscribe_token": "t-away"}]),  # the claim
    )
    counts = mod.run_news_email(EVENING)
    assert [p["to"][0] for p in batches[0]] == ["act@example.com", "away@example.com"]  # most recently active first
    assert counts == {"enabled": True, "sent": 2, "failed": 0, "eligible": 3}  # twin shares act@; out unsubscribed
    first = batches[0][0]
    assert first["headers"]["List-Unsubscribe-Post"] == "List-Unsubscribe=One-Click"
    assert "token=t-active" in first["headers"]["List-Unsubscribe"] and "token=t-active" in first["html"]
    assert first["subject"].startswith("3 Dec current affairs:")


def test_news_email_gives_claims_back_when_the_mail_service_refuses(fake_db, monkeypatch):
    _email_setup(fake_db, monkeypatch, limit="1")
    monkeypatch.setattr(mod, "_send_email_batch", lambda payloads: "rate_limited")
    fake_db.queue_for("reminder_prefs",
        ExecuteResult(data=[{"firebase_uid": "active", "unsubscribe_token": "t-active"}]),  # the claim
        ExecuteResult(data=[{}]),                                                           # give it back
    )
    counts = mod.run_news_email(EVENING)
    assert counts["sent"] == 0 and counts["failed"] == 1 and counts["error"] == "rate_limited"
    assert not fake_db._table_queues["reminder_prefs"]  # the give-back ran


def test_news_email_stops_at_the_daily_limit(fake_db, monkeypatch):
    sent_today = _utc_iso(EVENING - timedelta(minutes=5))
    _email_setup(fake_db, monkeypatch, limit="1", prefs=[
        {"firebase_uid": "away", "email_opt_out": False, "email_last_sent_at": sent_today, "unsubscribe_token": "t"},
    ])
    monkeypatch.setattr(mod, "_send_email_batch", lambda payloads: (_ for _ in ()).throw(AssertionError("over the limit")))
    assert mod.run_news_email(EVENING)["skipped"] == "daily limit reached"


def _utc_iso(moment):
    return moment.astimezone(timezone.utc).isoformat()


def test_news_email_waits_for_the_edition_and_the_evening(fake_db, monkeypatch):
    monkeypatch.setattr(mod, "_RESEND_API_KEY", "test-key")
    fake_db.queue_for("app_settings", ExecuteResult(data=[{"value": "true"}]))
    morning = datetime(2026, 12, 3, 4, 0, tzinfo=timezone.utc)  # 9:30 AM IST
    assert mod.run_news_email(morning)["skipped"] == "outside sending hours"
    fake_db.queue_for("ca_editions", ExecuteResult(data=[{"status": "ready"}]))
    assert mod.run_news_email(EVENING)["skipped"] == "today's current affairs are not published"


def test_news_email_is_off_until_switched_on(fake_db):
    fake_db.queue_for("app_settings", ExecuteResult(data=[{"value": "false"}]))
    assert mod.run_news_email(EVENING) == {"enabled": False, "sent": 0, "failed": 0}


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
        {"id": "off", "commission": "APPSC", "updates": False, "daily_reminder": False},
        {"id": "half", "commission": "TSPSC", "updates": False, "daily_reminder": True},
        {"id": "none", "commission": None},
    ]
    plan = mod.plan_updates(broadcasts, subs)
    sent = {(sub["id"], msg["title"]) for sub, msg, _ in plan}
    assert sent == {
        ("a", "For everyone"), ("a", "2 new APPSC papers added"),
        ("t", "For everyone"), ("t", "TSPSC only"),
        ("half", "For everyone"), ("half", "TSPSC only"),
        ("none", "For everyone"),
    }
    paper_ids = next(ids for sub, msg, ids in plan if msg["title"].startswith("2 new"))
    assert sorted(paper_ids) == [1, 2]


def test_updates_wait_for_daytime(client, fake_db, monkeypatch):
    fake_db.queue_for("app_secrets", ExecuteResult(data=[{"value": "cron"}]))
    fake_db.queue_for("app_settings", ExecuteResult(data=[{"value": "false"}]))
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
        {"id": "s2", "firebase_uid": "u2", "commission": "TSPSC", "updates": False, "daily_reminder": False, "failure_count": 0},
    ]))
    fake_db.queue_for("app_settings", ExecuteResult(data=[{"value": "false"}]))
    fake_db.queue_for("user_subscriptions", ExecuteResult(data=[]))   # no free day ending soon
    fake_db.queue_for("reminder_runs", ExecuteResult(data=[{}]))
    body = client.post("/reminders/updates/run", headers={"X-Cron-Key": "cron"}).json()
    assert sent == [("s1", "Mock test is live")]
    assert body.pop("trial") == {"trials": 0, "sent": 0, "failed": 0, "removed": 0}
    alerts = body.pop("owner_alerts")
    assert body.pop("email") == {"enabled": False, "sent": 0, "failed": 0}
    assert body == {"broadcasts": 1, "sent": 1, "failed": 0, "removed": 0}
    assert alerts["sent"] is False  # no mail key in tests: nothing claimed, retried next hour


def test_daily_run_skips_browsers_with_notifications_off(client, fake_db, monkeypatch):
    monkeypatch.setattr(mod, "ist_today", lambda: TODAY)
    monkeypatch.setattr(mod, "_send_push", lambda sub, msg: (_ for _ in ()).throw(AssertionError("should not send")))
    fake_db.queue_for("app_secrets", ExecuteResult(data=[{"value": "cron"}]))
    fake_db.queue_for("push_subscriptions", ExecuteResult(data=[
        {"id": "1", "firebase_uid": "u", "endpoint": ENDPOINT, "p256dh": "k", "auth": "a",
         "daily_reminder": False, "updates": False, "failure_count": 0, "last_sent_date": None},
    ]))
    fake_db.queue_for("app_settings", ExecuteResult(data=[{"value": "false"}]))
    fake_db.queue_for("reminder_runs", ExecuteResult(data=[{}]))
    body = client.post("/reminders/run", headers={"X-Cron-Key": "cron"}).json()
    assert body["push"]["sent"] == 0


# ── Free Premium day reminder ────────────────────────────────────────────────

def test_trial_end_message_names_the_end_time_in_ist():
    message = mod.trial_end_message(datetime(2026, 12, 15, 14, 10, tzinfo=timezone.utc))  # 7:40 PM IST
    assert message["title"] == "Your free Premium day ends at 7:40 PM"
    assert "₹299" in message["body"] and "pay once" in message["body"]
    assert message["url"].startswith("/premium")


def test_trial_reminders_wait_for_daytime(fake_db):
    night = datetime(2026, 12, 3, 18, 0, tzinfo=timezone.utc)  # 11:30 PM IST
    assert mod.run_trial_reminders(night) == {"skipped": "outside sending hours", "sent": 0}


def test_trial_reminder_goes_once_to_each_student_whose_free_day_ends_soon(fake_db, monkeypatch):
    sent: list[tuple[str, str]] = []
    outcomes = {"a": "sent", "b": "failed", "c": "sent"}
    monkeypatch.setattr(mod, "_send_push", lambda sub, msg, ttl=0: sent.append((sub["id"], msg["title"])) or outcomes[sub["id"]])
    ends = (NOW + timedelta(hours=2)).isoformat()
    fake_db.queue_for("user_subscriptions",
        ExecuteResult(data=[
            {"firebase_uid": "u1", "plan_expires_at": ends},
            {"firebase_uid": "u2", "plan_expires_at": ends},
            {"firebase_uid": "u3", "plan_expires_at": ends},   # notifications off
            {"firebase_uid": "u4", "plan_expires_at": ends},   # never turned notifications on
        ]),
        ExecuteResult(data=[{"firebase_uid": "u1"}, {"firebase_uid": "u2"}]),  # the claim
        ExecuteResult(data=[{}]),                                             # u2: give the claim back
    )
    fake_db.queue_for("push_subscriptions",
        ExecuteResult(data=[
            _sub("a", "u1"), _sub("b", "u2"),
            _sub("off", "u3", daily_reminder=False, updates=False),
        ]),
        ExecuteResult(data=[{}]),   # u2's failed send counted on its browser
    )
    counts = mod.run_trial_reminders(NOW)
    assert sorted(sid for sid, _ in sent) == ["a", "b"]
    assert all(title.startswith("Your free Premium day ends at") for _, title in sent)
    assert counts == {"trials": 4, "sent": 1, "failed": 1, "removed": 0}


def test_trial_reminders_do_nothing_without_free_days_ending(fake_db):
    fake_db.queue_for("user_subscriptions", ExecuteResult(data=[]))
    assert mod.run_trial_reminders(NOW) == {"trials": 0, "sent": 0, "failed": 0, "removed": 0}
