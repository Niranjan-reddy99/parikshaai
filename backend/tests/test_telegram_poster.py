"""Tests for the Telegram poster (routers/telegram.py): approval, no double posts,
resume after errors, expiry, dry run, the "nothing to post" notice and the webhook."""
import copy
from datetime import date, datetime, timedelta, timezone

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

import telegram_channel as tc
from routers import telegram as mod
from tests.test_telegram_channel import item, mcq

DAY = date(2026, 12, 14)          # a Monday
SUNDAY = date(2026, 12, 13)
CHANNEL = "-1001234567890"
ADMIN = "555000111"
TOKEN = "123456:TEST-TOKEN-NOT-REAL"


def ist(hour, minute=0, day=DAY):
    return datetime(day.year, day.month, day.day, hour, minute, tzinfo=tc.IST)


# ── fakes ────────────────────────────────────────────────────────────────────

class FakeStore:
    def __init__(self):
        self.editions, self.items_by, self.mcqs_by = {}, {}, {}
        self.pyqs, self.expl = [], {}
        self.posts, self.polls = {}, {}
        self.next_id = 1
        self.now = ist(12)
        self.writes = 0

    def edition(self, day):
        return copy.deepcopy(self.editions.get(day))

    def items(self, day):
        return copy.deepcopy(sorted(self.items_by.get(day, []), key=lambda r: r["rank"]))

    def mcqs(self, day):
        return copy.deepcopy(sorted(self.mcqs_by.get(day, []), key=lambda r: r["rank"]))

    def pyq_candidates(self, subject, topic):
        return [copy.deepcopy(r) for r in self.pyqs
                if r["subject"] == subject and (topic is None or r["topic"] == topic)]

    def explanations(self, ids):
        return {i: self.expl[i] for i in ids if i in self.expl}

    def get_post(self, post_date, kind):
        for row in self.posts.values():
            if row["post_date"] == post_date.isoformat() and row["kind"] == kind:
                return copy.deepcopy(row)
        return None

    def post_by_id(self, post_id):
        return copy.deepcopy(self.posts.get(post_id))

    def insert_post(self, row):
        if any(r["post_date"] == row["post_date"] and r["kind"] == row["kind"] for r in self.posts.values()):
            return None
        self.writes += 1
        new = {"attempts": 0, "sent": [], "final_steps": None, "preview_message_ids": [], "error": None,
               "decided_at": None, "posted_at": None, **copy.deepcopy(row), "id": self.next_id,
               "updated_at": mod.utc_stamp(self.now)}
        self.posts[self.next_id] = new
        self.next_id += 1
        return copy.deepcopy(new)

    def update_post(self, post_id, fields, statuses=None, updated_before=None):
        row = self.posts.get(post_id)
        if not row or (statuses and row["status"] not in statuses):
            return None
        if updated_before and mod.parse_ts(row["updated_at"]) >= updated_before:
            return None
        self.writes += 1
        row.update(copy.deepcopy(fields))
        row["updated_at"] = mod.utc_stamp(self.now)
        return copy.deepcopy(row)

    def posts_with_status(self, statuses):
        rows = [r for r in self.posts.values() if r["status"] in statuses]
        return copy.deepcopy(sorted(rows, key=lambda r: r["scheduled_at"]))

    def batch_posts(self, batch):
        return copy.deepcopy([r for r in self.posts.values() if r.get("batch") == batch])

    def used_pyq_refs(self):
        return {ref for r in self.posts.values() if r["kind"] == "pyq_quiz"
                and r["status"] in ("new", "previewed", "approved", "posting", "posted") for ref in r["refs"]}

    def insert_poll(self, row):
        self.writes += 1
        self.polls[row["poll_id"]] = {"total_voters": 0, "option_votes": [], **copy.deepcopy(row)}

    def update_poll(self, poll_id, total, votes):
        if poll_id in self.polls:
            self.polls[poll_id].update({"total_voters": total, "option_votes": votes})

    def polls_since(self, since):
        rows = [p for p in self.polls.values() if mod.parse_ts(p["posted_at"]) >= since]
        return copy.deepcopy(sorted(rows, key=lambda p: p["posted_at"], reverse=True))


class FakeAPI:
    def __init__(self):
        self.messages, self.edits, self.answers = [], [], []
        self.next_id = 100
        self.webhook = ""
        self.fail_channel_after = None   # raise after this many channel messages

    def _maybe_fail(self, chat_id):
        if chat_id == CHANNEL and self.fail_channel_after is not None:
            if len(self.channel()) >= self.fail_channel_after:
                raise mod.TelegramError("sendMessage: Too Many Requests")

    def send_text(self, chat_id, html_text, buttons=None):
        self._maybe_fail(chat_id)
        assert tc.visible_len(html_text) <= tc.TEXT_LIMIT
        self.next_id += 1
        self.messages.append({"chat": chat_id, "type": "text", "html": html_text, "buttons": buttons, "id": self.next_id})
        return self.next_id

    def send_poll(self, chat_id, step):
        self._maybe_fail(chat_id)
        assert tc.tg_len(step["question"]) <= tc.POLL_QUESTION_LIMIT
        assert all(tc.tg_len(o) <= tc.POLL_OPTION_LIMIT for o in step["options"])
        assert tc.tg_len(step.get("explanation", "")) <= tc.POLL_EXPLANATION_LIMIT
        self.next_id += 1
        self.messages.append({"chat": chat_id, "type": "poll", "step": step, "id": self.next_id})
        return self.next_id, f"poll-{self.next_id}"

    def edit_buttons(self, chat_id, message_id, buttons):
        self.edits.append((chat_id, message_id, buttons))

    def answer_callback(self, callback_id, text):
        self.answers.append(text)

    def webhook_info(self):
        return {"url": self.webhook}

    def set_webhook(self, url, secret):
        self.webhook = url

    def channel(self):
        return [m for m in self.messages if m["chat"] == CHANNEL]

    def admin(self):
        return [m for m in self.messages if m["chat"] == ADMIN]


def seed(store, day=DAY, status="published"):
    store.editions[day] = {"edition_date": day.isoformat(), "status": status}
    store.items_by[day] = [item(r) for r in range(1, 8)]
    store.mcqs_by[day] = [mcq(r) for r in range(1, 5)]
    topic = ("Polity", "Parliament & State Legislature")
    store.pyqs = [
        {"id": "up1", "question_text": "UPSC question on Parliament?", "option_a": "a", "option_b": "b",
         "option_c": "c", "option_d": "d", "correct_answer": "A", "correct_answers": None,
         "exam_name": "UPSC CSE", "exam_year": 2019, "subject": topic[0], "topic": topic[1], "passage": None},
        {"id": "ts1", "question_text": "TSPSC question on the Legislature?", "option_a": "a", "option_b": "b",
         "option_c": "c", "option_d": "d", "correct_answer": "C", "correct_answers": None,
         "exam_name": "TSPSC GROUP 2", "exam_year": 2023, "subject": topic[0], "topic": topic[1], "passage": None},
        {"id": "ts2", "question_text": "TSPSC question with a passage?", "option_a": "a", "option_b": "b",
         "option_c": "c", "option_d": "d", "correct_answer": "B", "correct_answers": None,
         "exam_name": "TSPSC GROUP 1", "exam_year": 2022, "subject": topic[0], "topic": topic[1],
         "passage": "Read the passage."},
        {"id": "ap1", "question_text": "APPSC question with two answers?", "option_a": "a", "option_b": "b",
         "option_c": "c", "option_d": "d", "correct_answer": "B", "correct_answers": ["B", "C"],
         "exam_name": "APPSC GROUP 2", "exam_year": 2022, "subject": topic[0], "topic": topic[1], "passage": None},
        {"id": "up2", "question_text": "Another UPSC question on Polity?", "option_a": "a", "option_b": "b",
         "option_c": "c", "option_d": "d", "correct_answer": "D", "correct_answers": None,
         "exam_name": "UPSC CSE", "exam_year": 2020, "subject": topic[0], "topic": "Other topic", "passage": None},
    ]
    store.expl = {"up1": "Because of Article 79.", "ts1": "Article 168 sets up the legislature.",
                  "ts2": "x", "ap1": "x", "up2": "Polity explanation."}


def make(store=None, api=None, mode="live", **kw):
    store = store or FakeStore()
    api = api or FakeAPI()
    logs = []
    poster = mod.Poster(store, api, mode=mode, channel_id=CHANNEL, admin_chat_id=ADMIN,
                        channel_username="parikshagpt", webhook_url="https://api.example/telegram/webhook",
                        secret="s", sleep=lambda _s: None, log=logs.append, **kw)
    return poster, store, api, logs


def run(poster, store, when):
    store.now = when
    return poster.run(when)


def tap(poster, store, data, when, from_id=ADMIN):
    store.now = when
    return poster.handle_update({"callback_query": {"id": "cb", "from": {"id": int(from_id)}, "data": data}}, when)


def post_id(store, kind):
    return next(r["id"] for r in store.posts.values() if r["kind"] == kind)


# ── modes ────────────────────────────────────────────────────────────────────

def test_off_does_nothing():
    poster, store, api, _ = make(mode="off")
    seed(store)
    assert run(poster, store, ist(18, 10)) == {"mode": "off", "at": "2026-12-14T12:40:00Z"}
    assert api.messages == [] and store.writes == 0


def test_dry_run_logs_only_never_sends_or_writes():
    poster, store, api, logs = make(mode="dry_run")
    seed(store)
    out = run(poster, store, ist(18, 10))
    assert out["dry_run"] == {"logged": 3}
    assert api.messages == [] and store.writes == 0 and store.posts == {}
    assert any("ca_post for 2026-12-14" in line for line in logs)
    assert any("pyq_quiz for 2026-12-15" in line for line in logs)
    logs.clear()
    run(poster, store, ist(18, 30))           # only once a day
    assert logs == []


def test_live_without_secrets_reports_and_sends_nothing():
    store = FakeStore()
    seed(store)
    poster = mod.Poster(store, None, mode="live")
    out = poster.run(ist(18, 10))
    assert "not set" in out["error"]
    assert store.writes == 0


# ── previews and approval ────────────────────────────────────────────────────

def test_previews_go_only_to_owner_and_nothing_posts_without_approval():
    poster, store, api, _ = make()
    seed(store)
    run(poster, store, ist(17, 50))
    assert api.messages == []                 # before preview time
    out = run(poster, store, ist(18, 10))
    assert out["daily"]["previewed"] == ["ca_post", "ca_quiz", "pyq_quiz"]
    assert api.channel() == []
    assert len(api.admin()) >= 5              # intro, 3 previews, "approve all"
    assert {r["status"] for r in store.posts.values()} == {"previewed"}
    assert api.webhook == "https://api.example/telegram/webhook"
    # 6:30 and 7:00 pass with no answer: nothing goes out.
    run(poster, store, ist(18, 30))
    run(poster, store, ist(19, 0))
    assert api.channel() == []
    # More than 3 hours late: dropped for good.
    run(poster, store, ist(22, 10))
    statuses = {r["kind"]: r["status"] for r in store.posts.values()}
    assert statuses["ca_post"] == "expired" and statuses["ca_quiz"] == "expired"
    assert statuses["pyq_quiz"] == "previewed"    # tomorrow 8 AM, still waiting
    assert api.channel() == []


def test_second_run_does_not_preview_again():
    poster, store, api, _ = make()
    seed(store)
    run(poster, store, ist(18, 10))
    count = len(api.admin())
    out = run(poster, store, ist(18, 20))
    assert out["daily"] == {"skipped": "already prepared"}
    assert len(api.admin()) == count


def test_approve_then_posts_at_time_once():
    poster, store, api, _ = make()
    seed(store)
    run(poster, store, ist(18, 10))
    pid = post_id(store, "ca_post")
    result = tap(poster, store, f"a:{pid}", ist(18, 12))
    assert result == {"approved": pid}
    assert api.answers[-1] == "Approved. It posts at 6:30 PM."
    assert api.channel() == []
    assert api.edits[-1][2][0][0]["text"] == "✅ Approved · posts at 6:30 PM"
    run(poster, store, ist(18, 20))
    assert api.channel() == []                 # not before its time
    run(poster, store, ist(18, 30))
    channel = api.channel()
    assert len(channel) == 1 and "Current Affairs · 14 Dec 2026" in channel[0]["html"]
    assert store.posts[pid]["status"] == "posted"
    assert store.posts[pid]["sent"] == [{"ref": "post", "message_id": channel[0]["id"]}]
    run(poster, store, ist(18, 40))
    run(poster, store, ist(18, 50))
    assert len(api.channel()) == 1             # never twice
    # A second tap on Approve does nothing.
    tap(poster, store, f"a:{pid}", ist(18, 55))
    assert len(api.channel()) == 1
    assert api.answers[-1] == "Already posted."


def test_late_approval_posts_straight_away():
    poster, store, api, _ = make()
    seed(store)
    run(poster, store, ist(18, 10))
    pid = post_id(store, "ca_post")
    result = tap(poster, store, f"a:{pid}", ist(19, 15))
    assert result["posted"]["posted"] == pid
    assert len(api.channel()) == 1
    assert api.answers[-1] == "Approved. Posting now."


def test_approval_too_late_expires():
    poster, store, api, _ = make()
    seed(store)
    run(poster, store, ist(18, 10))
    pid = post_id(store, "ca_post")
    assert tap(poster, store, f"a:{pid}", ist(21, 35)) == {"expired": pid}
    assert store.posts[pid]["status"] == "expired"
    assert api.channel() == []


def test_skip_and_undo():
    poster, store, api, _ = make()
    seed(store)
    run(poster, store, ist(18, 10))
    pid = post_id(store, "ca_post")
    tap(poster, store, f"s:{pid}", ist(18, 12))
    assert store.posts[pid]["status"] == "skipped"
    tap(poster, store, f"u:{pid}", ist(18, 13))
    assert store.posts[pid]["status"] == "previewed"
    tap(poster, store, f"s:{pid}", ist(18, 14))
    run(poster, store, ist(18, 30))
    assert api.channel() == []


def test_only_the_owner_can_press_buttons():
    poster, store, api, _ = make()
    seed(store)
    run(poster, store, ist(18, 10))
    pid = post_id(store, "ca_post")
    assert tap(poster, store, f"a:{pid}", ist(18, 12), from_id="999") == {"refused": "not the owner"}
    assert store.posts[pid]["status"] == "previewed"
    assert api.answers[-1] == "Only the channel owner can use these buttons."


def test_approve_all_and_quiz_question_toggle():
    poster, store, api, _ = make()
    seed(store)
    run(poster, store, ist(18, 10))
    quiz = post_id(store, "ca_quiz")
    tap(poster, store, f"t:{quiz}:1", ist(18, 11))
    assert store.posts[quiz]["excluded"] == ["mcq:mcq-2"]
    toggles = api.edits[-1][2][0]
    assert [b["text"] for b in toggles] == ["✅ Q1", "❌ Q2", "✅ Q3", "✅ Q4"]
    tap(poster, store, "A:2026-12-14", ist(18, 12))
    assert {r["kind"]: r["status"] for r in store.posts.values()} == {
        "ca_post": "approved", "ca_quiz": "approved", "pyq_quiz": "approved"}
    run(poster, store, ist(18, 30))
    run(poster, store, ist(19, 0))
    polls = [m for m in api.channel() if m["type"] == "poll"]
    assert [p["step"]["ref"] for p in polls] == ["mcq:mcq-1", "mcq:mcq-3", "mcq:mcq-4"]
    assert polls[1]["step"]["question"].startswith("Q2. ")
    assert len(store.polls) == 3
    # Votes come back through the webhook.
    first = polls[0]
    poster.handle_update({"poll": {"id": f"poll-{first['id']}", "total_voter_count": 7,
                                   "options": [{"voter_count": 1}, {"voter_count": 4},
                                               {"voter_count": 1}, {"voter_count": 1}]}}, ist(19, 5))
    assert store.polls[f"poll-{first['id']}"]["total_voters"] == 7
    # The PYQ quiz waits for 8 AM tomorrow.
    pyq = post_id(store, "pyq_quiz")
    assert store.posts[pyq]["status"] == "approved"
    run(poster, store, ist(8, 0, DAY + timedelta(days=1)))
    assert store.posts[pyq]["status"] == "posted"


def test_cannot_approve_a_quiz_with_every_question_off():
    poster, store, api, _ = make()
    seed(store)
    store.mcqs_by[DAY] = [mcq(1)]
    run(poster, store, ist(18, 10))
    quiz = post_id(store, "ca_quiz")
    store.posts[quiz]["excluded"] = ["mcq:mcq-1"]
    tap(poster, store, f"a:{quiz}", ist(18, 12))
    assert store.posts[quiz]["status"] == "previewed"
    assert "Every question is switched off" in api.answers[-1]


# ── errors, retries and hidden stories ───────────────────────────────────────

def test_error_mid_quiz_resumes_without_repeating():
    poster, store, api, _ = make()
    seed(store)
    run(poster, store, ist(18, 10))
    quiz = post_id(store, "ca_quiz")
    tap(poster, store, f"a:{quiz}", ist(18, 12))
    api.fail_channel_after = 2
    out = run(poster, store, ist(19, 0))
    assert out["posted"][0]["will_retry"] is True
    assert store.posts[quiz]["status"] == "approved"
    assert len(store.posts[quiz]["sent"]) == 2
    api.fail_channel_after = None
    run(poster, store, ist(19, 10))
    refs = [m.get("step", {}).get("ref") or m["html"][:20] for m in api.channel()]
    assert len(api.channel()) == len(store.posts[quiz]["final_steps"])
    assert len(refs) == len(set(refs))          # nothing sent twice
    assert store.posts[quiz]["status"] == "posted"


def test_gives_up_after_three_tries_and_tells_owner():
    poster, store, api, _ = make()
    seed(store)
    run(poster, store, ist(18, 10))
    pid = post_id(store, "ca_post")
    tap(poster, store, f"a:{pid}", ist(18, 12))
    api.fail_channel_after = 0
    for minute in (30, 40, 50):
        run(poster, store, ist(18, minute))
    assert store.posts[pid]["status"] == "failed"
    assert store.posts[pid]["attempts"] == 3
    assert "Could not post the Current affairs post after 3 tries" in api.admin()[-1]["html"]
    api.fail_channel_after = None
    run(poster, store, ist(19, 0))
    assert api.channel() == []


def test_story_hidden_after_approval_is_left_out():
    poster, store, api, _ = make()
    seed(store)
    run(poster, store, ist(18, 10))
    tap(poster, store, "A:2026-12-14", ist(18, 12))
    store.items_by[DAY][0]["hidden"] = True     # e.g. reported by students
    run(poster, store, ist(18, 30))
    run(poster, store, ist(19, 0))
    post = api.channel()[0]["html"]
    assert "Story 1 headline" not in post and "Story 2 headline" in post
    refs = [m["step"]["ref"] for m in api.channel() if m["type"] == "poll"]
    assert "mcq:mcq-1" not in refs and refs


def test_stuck_posting_is_picked_up_after_ten_minutes():
    poster, store, api, _ = make()
    seed(store)
    run(poster, store, ist(18, 10))
    pid = post_id(store, "ca_post")
    tap(poster, store, f"a:{pid}", ist(18, 12))
    store.now = ist(18, 30)
    store.update_post(pid, {"status": "posting", "attempts": 1})   # a run that died mid-way
    run(poster, store, ist(18, 35))
    assert api.channel() == []                 # another run may still be working
    run(poster, store, ist(18, 45))
    assert len(api.channel()) == 1 and store.posts[pid]["status"] == "posted"


def test_failed_preview_is_sent_again_next_run():
    poster, store, api, _ = make()
    seed(store)
    original = api.send_text
    calls = {"n": 0}

    def flaky(chat_id, html_text, buttons=None):
        calls["n"] += 1
        if html_text.startswith("👀") and calls["n"] < 4:
            raise mod.TelegramError("network error")
        return original(chat_id, html_text, buttons)

    api.send_text = flaky
    run(poster, store, ist(18, 10))
    assert "new" in {r["status"] for r in store.posts.values()}
    out = run(poster, store, ist(18, 20))
    assert out["resend"]["resent"]
    assert {r["status"] for r in store.posts.values()} == {"previewed"}


# ── nothing to post, PYQ choice, weekly ──────────────────────────────────────

def test_nothing_to_post_tells_owner_once():
    poster, store, api, _ = make()
    store.editions[DAY] = {"edition_date": DAY.isoformat(), "status": "failed"}
    out = run(poster, store, ist(19, 0))
    assert out["daily"] == {"skipped": "today's current affairs is not published yet"}
    assert api.messages == []
    out = run(poster, store, ist(19, 30))
    assert out["daily"] == {"notice": "nothing to post"}
    assert len(api.admin()) == 1 and "Nothing to post on Telegram today" in api.admin()[0]["html"]
    assert "<b>failed</b>" in api.admin()[0]["html"]
    run(poster, store, ist(19, 40))
    run(poster, store, ist(19, 50))
    assert len(api.admin()) == 1 and api.channel() == []


def test_pyqs_prefer_state_exams_and_skip_bad_or_used_ones():
    poster, store, api, _ = make()
    seed(store)
    run(poster, store, ist(18, 10))
    pyq = store.posts[post_id(store, "pyq_quiz")]
    ids = [q["id"] for q in pyq["payload"]["questions"]]
    assert ids[0] == "ts1"                     # TSPSC first; passage and two-answer ones never
    assert "ts2" not in ids and "ap1" not in ids
    assert pyq["payload"]["questions"][0]["explanation"] == "Article 168 sets up the legislature."
    assert pyq["payload"]["questions"][0]["correct"] == 2
    # Next day: questions already used are not picked again.
    next_day = DAY + timedelta(days=1)
    seed(store, next_day)
    store.pyqs = store.pyqs                    # same bank
    run(poster, store, ist(18, 10, next_day))
    later = store.get_post(next_day + timedelta(days=1), "pyq_quiz")
    later_ids = [q["id"] for q in (later or {}).get("payload", {}).get("questions", [])]
    assert not set(later_ids) & set(ids)


def test_weekly_picks_hardest_polls():
    poster, store, api, _ = make()
    now = ist(16, 0, SUNDAY)
    for n, (total, right) in enumerate([(10, 9), (10, 2), (8, 1), (12, 6), (2, 0)]):
        store.polls[f"p{n}"] = {"poll_id": f"p{n}", "post_id": 1, "ref": f"mcq:{n}", "question": f"Question {n}",
                                "options": ["a", "b", "c", "d"], "correct_option": 1, "total_voters": total,
                                "option_votes": [total - right, right, 0, 0],
                                "posted_at": mod.utc_stamp(now - timedelta(days=1, minutes=n))}
    out = run(poster, store, now)
    assert out["weekly"] == {"previewed": ["weekly"]}
    row = store.posts[post_id(store, "weekly")]
    assert row["payload"]["by_votes"] is True
    assert [p["ref"] for p in row["payload"]["polls"]][:3] == ["mcq:2", "mcq:1", "mcq:3"]
    assert "mcq:4" not in row["refs"]          # too few votes to count
    tap(poster, store, f"a:{row['id']}", ist(16, 5, SUNDAY))
    run(poster, store, ist(18, 0, SUNDAY))
    assert "toughest questions" in api.channel()[0]["html"]


def test_weekly_not_on_weekdays():
    poster, store, api, _ = make()
    assert run(poster, store, ist(16, 0))["weekly"] == {"skipped": "not weekly preview time"}


# ── endpoints ────────────────────────────────────────────────────────────────

@pytest.fixture
def client(monkeypatch):
    app = FastAPI()
    app.include_router(mod.router)
    monkeypatch.setenv("TELEGRAM_BOT_TOKEN", TOKEN)
    monkeypatch.setenv("TELEGRAM_CHANNEL_ID", CHANNEL)
    monkeypatch.setenv("TELEGRAM_ADMIN_CHAT_ID", ADMIN)
    poster, store, api, _ = make()
    monkeypatch.setattr(mod, "build_poster", lambda store_=None: poster)
    test_client = TestClient(app)
    test_client.poster, test_client.store, test_client.api = poster, store, api
    test_client.app_ = app
    return test_client


def test_webhook_rejects_missing_or_wrong_secret(client):
    update = {"callback_query": {"id": "1", "from": {"id": int(ADMIN)}, "data": "a:1"}}
    assert client.post("/telegram/webhook", json=update).status_code == 403
    wrong = {"X-Telegram-Bot-Api-Secret-Token": "nope"}
    assert client.post("/telegram/webhook", json=update, headers=wrong).status_code == 403


def test_webhook_accepts_telegram_and_always_answers_200(client, monkeypatch):
    monkeypatch.setattr(mod, "_now", lambda: ist(18, 12))
    seed(client.store)
    run(client.poster, client.store, ist(18, 10))
    pid = post_id(client.store, "ca_post")
    headers = {"X-Telegram-Bot-Api-Secret-Token": mod.webhook_secret(TOKEN)}
    update = {"callback_query": {"id": "1", "from": {"id": int(ADMIN)}, "data": f"a:{pid}"}}
    response = client.post("/telegram/webhook", json=update, headers=headers)
    assert response.status_code == 200
    assert client.store.posts[pid]["status"] == "approved"
    assert client.post("/telegram/webhook", content=b"not json", headers=headers).status_code == 200
    assert client.post("/telegram/webhook", json={"callback_query": {"data": "a:x"}}, headers=headers).status_code == 200


def test_webhook_secret_is_not_the_token():
    secret = mod.webhook_secret(TOKEN)
    assert TOKEN not in secret and len(secret) == 64


def test_run_needs_cron_key_or_owner(client, monkeypatch):
    def check(given):
        if given != "good":
            raise mod.HTTPException(403, "Forbidden")
    monkeypatch.setattr(mod._rem, "_check_cron_key", check)
    assert client.post("/telegram/run").status_code == 403
    assert client.post("/telegram/run", headers={"X-Cron-Key": "good"}).status_code == 200
    client.app_.dependency_overrides[mod.optional_user] = lambda: {"email": "admin@example.com", "email_verified": True}
    assert client.post("/telegram/run").status_code == 200


def test_preview_is_owner_only_and_sends_nothing(client):
    seed(client.store)
    assert client.get("/telegram/preview?date=2026-12-14").status_code == 403
    client.app_.dependency_overrides[mod.optional_user] = lambda: {"email": "admin@example.com", "email_verified": True}
    body = client.get("/telegram/preview?date=2026-12-14").json()
    assert [p["kind"] for p in body["posts"]] == ["ca_post", "ca_quiz", "pyq_quiz"]
    assert body["edition"] == "published"
    assert client.api.messages == [] and client.store.writes == 0
    assert client.get("/telegram/preview?date=bad").status_code == 400


def test_mode_setting_and_dry_run_override(monkeypatch):
    values = {"telegram_mode": "live"}
    monkeypatch.setattr(mod._rem, "_setting", lambda name, default: values.get(name, default))
    monkeypatch.delenv("TELEGRAM_DRY_RUN", raising=False)
    assert mod._mode() == "live"
    monkeypatch.setenv("TELEGRAM_DRY_RUN", "1")
    assert mod._mode() == "dry_run"
    values["telegram_mode"] = "weird"
    assert mod._mode() == "off"


# ── test run ─────────────────────────────────────────────────────────────────

def test_send_test_previews_now_and_posts_on_approve():
    poster, store, api, _ = make()
    seed(store)
    store.now = ist(21, 40)
    out = poster.send_test(ist(21, 40))
    assert out == {"previewed": ["ca_post", "ca_quiz", "pyq_quiz"]}
    assert api.channel() == []
    assert "Test run" in api.admin()[0]["html"]
    assert api.admin()[-1]["buttons"][0][0]["callback_data"] == "A:test-2026-12-14"
    assert all(r["post_date"] == "2026-12-14" for r in store.posts.values())
    tap(poster, store, "A:test-2026-12-14", ist(21, 45))
    assert {r["status"] for r in store.posts.values()} == {"posted"}
    assert len([m for m in api.channel() if m["type"] == "poll"]) >= 5
    # Once only.
    assert poster.send_test(ist(21, 50)) == {"skipped": "today's posts already exist: approve or skip those"}


def test_send_test_needs_live_and_content():
    poster, store, api, _ = make(mode="dry_run")
    seed(store)
    assert "must be 'live'" in poster.send_test(ist(21, 40))["error"]
    poster, store, api, _ = make()
    assert "nothing to post" in poster.send_test(ist(21, 40))["error"]
    assert api.messages == []


@pytest.mark.parametrize("raw,expected", [
    ("ParikshaGPT", "@ParikshaGPT"),
    ("@ParikshaGPT", "@ParikshaGPT"),
    (" https://t.me/ParikshaGPT/ ", "@ParikshaGPT"),
    ("t.me/ParikshaGPT", "@ParikshaGPT"),
    ("-1001234567890", "-1001234567890"),
    ("", ""),
])
def test_channel_id_accepts_hand_typed_forms(raw, expected):
    from routers.telegram import normalize_channel_id
    assert normalize_channel_id(raw) == expected
