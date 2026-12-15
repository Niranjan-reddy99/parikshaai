"""Telegram channel auto-poster, with the owner's approval before anything goes out.

Posts reuse what the app already has (telegram_channel.py builds the messages);
nothing here calls an AI model.

Daily (IST), once today's current affairs is published at 6 PM:
  ~6:10 PM  previews of the three posts below go to the owner's private chat,
            each with Approve / Skip buttons (quiz questions can be switched off
            one by one). Nothing goes to the channel unless the owner approves.
  6:30 PM   current affairs post: top 5 stories (ca_post)
  7:00 PM   current affairs quiz: the day's MCQs as quiz polls (ca_quiz)
  8:00 AM   next morning, 3 past exam questions on the news topics (pyq_quiz)
  7:30 PM   if nothing was published today, one "nothing to post" message instead
Sundays:
  4:00 PM   preview of the weekly round-up; 6:00 PM it posts (weekly)

An approval that comes after the post time posts straight away, up to 3 hours
late; after that the post is dropped. Every post is one row in telegram_posts
(unique per day and kind), claimed before sending and saved after every message,
so a rerun, a retry or a double tap never posts anything twice.

Settings (app_settings, changeable without a deploy):
  telegram_mode              'off' (default) | 'dry_run' (only logs) | 'live'
  telegram_lang              'both' (Telugu + English when there is Telugu) | 'en' | 'te'
  telegram_channel_username  public @name of the channel, for Share and Join links
Secrets (Cloud Run environment variables only, never in code or the database):
  TELEGRAM_BOT_TOKEN, TELEGRAM_CHANNEL_ID, TELEGRAM_ADMIN_CHAT_ID
  TELEGRAM_DRY_RUN=1 forces dry-run whatever the setting says.

Endpoints:
  POST /telegram/run       pg_cron every 10 minutes (X-Cron-Key), or the owner
  POST /telegram/test      the owner's test: today's previews now, each posting on Approve
  POST /telegram/webhook   Telegram: button presses and poll results. Checked with
                           a secret header made from the bot token.
  GET  /telegram/preview   owner only: what would be posted for a day, nothing sent
"""
from __future__ import annotations

import hashlib
import hmac
import logging
import os
import random
import time
from datetime import date, datetime, time as dtime, timedelta, timezone
from typing import Any, Callable, Optional

import httpx
from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request
from fastapi.concurrency import run_in_threadpool

import telegram_channel as tc
from auth import ADMIN_EMAILS, optional_user
from config import supabase
from routers import reminders as _rem

router = APIRouter()
logger = logging.getLogger(__name__)

IST = tc.IST

PREVIEW_AT = dtime(18, 5)
CA_POST_AT = dtime(18, 30)
CA_QUIZ_AT = dtime(19, 0)
PYQ_AT = dtime(8, 0)
NOTHING_AT = dtime(19, 30)
WEEKLY_PREVIEW_AT = dtime(16, 0)
WEEKLY_AT = dtime(18, 0)
LATE_LIMIT = timedelta(hours=3)
STEP_GAP_S = 3.0             # between channel messages, under Telegram's limits
ADMIN_GAP_S = 1.1            # between messages to the owner's chat
STALE_POSTING = timedelta(minutes=10)
MAX_ATTEMPTS = 3
PYQ_PER_DAY = 3
WEEKLY_QUESTIONS = 5
WEEKLY_MIN_VOTES = 3
WEEKLY_MIN_VOTED_POLLS = 3

QUIZ_KINDS = ("ca_quiz", "pyq_quiz")
OPEN_STATUSES = ["new", "previewed", "approved", "posting"]
_EXAM_TIERS = (("TSPSC", "TGPSC", "APPSC"), ("UPSC",))


def at(day: date, when: dtime) -> datetime:
    return datetime.combine(day, when, tzinfo=IST)


def utc_stamp(when: datetime) -> str:
    return when.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def parse_ts(value: Any) -> Optional[datetime]:
    if not value:
        return None
    try:
        parsed = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return None
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)


def webhook_secret(token: str) -> str:
    """The secret Telegram sends back with every webhook call, made from the bot token
    so there is no fourth secret to manage."""
    return hmac.new(token.encode(), b"parikshagpt-telegram-webhook", hashlib.sha256).hexdigest()


# ── Telegram Bot API ─────────────────────────────────────────────────────────

class TelegramError(Exception):
    def __init__(self, description: str, retry_after: Optional[float] = None):
        super().__init__(description)
        self.retry_after = retry_after


class TelegramAPI:
    """The few Bot API calls the poster needs. The token is only ever part of the
    request address and is never logged or put in an error message."""

    def __init__(self, token: str, *, http: Optional[httpx.Client] = None,
                 sleep: Callable[[float], None] = time.sleep):
        self._token = token
        self._http = http or httpx.Client(timeout=25.0)
        self._sleep = sleep

    def call(self, method: str, payload: dict) -> Any:
        for attempt in range(3):
            try:
                response = self._http.post(f"https://api.telegram.org/bot{self._token}/{method}", json=payload)
            except httpx.HTTPError as exc:
                if attempt == 2:
                    raise TelegramError(f"{method}: network error ({type(exc).__name__})") from None
                self._sleep(2.0 * (attempt + 1))
                continue
            try:
                data = response.json()
            except ValueError:
                data = {}
            if data.get("ok"):
                return data.get("result")
            retry_after = (data.get("parameters") or {}).get("retry_after")
            if retry_after and attempt < 2 and float(retry_after) <= 30:
                self._sleep(float(retry_after) + 0.5)
                continue
            if response.status_code >= 500 and attempt < 2:
                self._sleep(2.0 * (attempt + 1))
                continue
            raise TelegramError(f"{method}: {str(data.get('description') or f'HTTP {response.status_code}')[:200]}",
                                retry_after)
        raise TelegramError(f"{method}: gave up")

    @staticmethod
    def _markup(buttons: Optional[list[list[dict]]]) -> Optional[dict]:
        return {"inline_keyboard": buttons} if buttons else None

    def send_text(self, chat_id: str, html_text: str, buttons: Optional[list[list[dict]]] = None) -> int:
        payload: dict[str, Any] = {"chat_id": chat_id, "text": html_text, "parse_mode": "HTML",
                                   "link_preview_options": {"is_disabled": True}}
        if buttons:
            payload["reply_markup"] = self._markup(buttons)
        return int(self.call("sendMessage", payload)["message_id"])

    def send_poll(self, chat_id: str, step: dict) -> tuple[int, str]:
        payload: dict[str, Any] = {
            "chat_id": chat_id, "question": step["question"],
            "options": [{"text": o} for o in step["options"]],
            "type": "quiz", "is_anonymous": True, "correct_option_id": int(step["correct"]),
        }
        if step.get("explanation"):
            payload["explanation"] = step["explanation"]
        message = self.call("sendPoll", payload)
        return int(message["message_id"]), str((message.get("poll") or {}).get("id") or "")

    def edit_buttons(self, chat_id: str, message_id: int, buttons: Optional[list[list[dict]]]) -> None:
        self.call("editMessageReplyMarkup", {"chat_id": chat_id, "message_id": message_id,
                                             "reply_markup": self._markup(buttons) or {"inline_keyboard": []}})

    def answer_callback(self, callback_id: str, text: str) -> None:
        self.call("answerCallbackQuery", {"callback_query_id": callback_id, "text": text[:190]})

    def webhook_info(self) -> dict:
        return self.call("getWebhookInfo", {}) or {}

    def set_webhook(self, url: str, secret: str) -> None:
        self.call("setWebhook", {"url": url, "secret_token": secret,
                                 "allowed_updates": ["callback_query", "poll"], "drop_pending_updates": False})


# ── database ─────────────────────────────────────────────────────────────────

class Store:
    """Every read and write the poster makes, in one place."""

    def __init__(self, db=None):
        self.db = db or supabase

    # current affairs and the question bank (read only)
    def edition(self, day: date) -> Optional[dict]:
        rows = (self.db.table("ca_editions").select("edition_date, status")
                .eq("edition_date", day.isoformat()).limit(1).execute().data or [])
        return rows[0] if rows else None

    def items(self, day: date) -> list[dict]:
        return (self.db.table("ca_items").select("id, rank, category, tags, en, te, hidden")
                .eq("edition_date", day.isoformat()).order("rank").execute().data or [])

    def mcqs(self, day: date) -> list[dict]:
        return (self.db.table("ca_mcqs").select("id, rank, item_rank, answer, en, te")
                .eq("edition_date", day.isoformat()).order("rank").execute().data or [])

    def pyq_candidates(self, subject: str, topic: Optional[str]) -> list[dict]:
        query = (self.db.table("questions")
                 .select("id, question_text, option_a, option_b, option_c, option_d, correct_answer, "
                         "correct_answers, exam_name, exam_year, subject, topic, passage")
                 .eq("is_active", True).eq("practice_ready", True).eq("answer_status", "verified")
                 .eq("needs_review", False).or_("has_image.is.null,has_image.eq.false")
                 .in_("public_visibility", ["visible", "true"]).eq("subject", subject))
        if topic:
            query = query.eq("topic", topic)
        return query.limit(300).execute().data or []

    def explanations(self, ids: list[str]) -> dict[str, str]:
        if not ids:
            return {}
        rows = (self.db.table("explanations").select("question_id, explanation")
                .in_("question_id", ids).execute().data or [])
        return {str(r["question_id"]): str(r.get("explanation") or "") for r in rows if r.get("explanation")}

    # posts
    def get_post(self, post_date: date, kind: str) -> Optional[dict]:
        rows = (self.db.table("telegram_posts").select("*").eq("post_date", post_date.isoformat())
                .eq("kind", kind).limit(1).execute().data or [])
        return rows[0] if rows else None

    def post_by_id(self, post_id: int) -> Optional[dict]:
        rows = self.db.table("telegram_posts").select("*").eq("id", post_id).limit(1).execute().data or []
        return rows[0] if rows else None

    def insert_post(self, row: dict) -> Optional[dict]:
        """None when that day's post of that kind already exists."""
        try:
            return (self.db.table("telegram_posts").insert(row).execute().data or [None])[0]
        except Exception as exc:
            if "23505" in str(exc) or "duplicate key" in str(exc).lower():
                return None
            raise

    def update_post(self, post_id: int, fields: dict, statuses: Optional[list[str]] = None,
                    updated_before: Optional[datetime] = None) -> Optional[dict]:
        """Changes the row only while it is in one of `statuses`: the claim that keeps
        two runs, or two taps, from acting on the same post."""
        query = self.db.table("telegram_posts").update({**fields, "updated_at": utc_stamp(datetime.now(timezone.utc))}).eq("id", post_id)
        if statuses:
            query = query.in_("status", statuses)
        if updated_before:
            query = query.lt("updated_at", utc_stamp(updated_before))
        rows = query.execute().data or []
        return rows[0] if rows else None

    def posts_with_status(self, statuses: list[str]) -> list[dict]:
        return (self.db.table("telegram_posts").select("*").in_("status", statuses)
                .order("scheduled_at").limit(200).execute().data or [])

    def batch_posts(self, batch: str) -> list[dict]:
        return (self.db.table("telegram_posts").select("*").eq("batch", batch)
                .order("scheduled_at").execute().data or [])

    def used_pyq_refs(self) -> set[str]:
        rows = (self.db.table("telegram_posts").select("refs").eq("kind", "pyq_quiz")
                .in_("status", ["new", "previewed", "approved", "posting", "posted"]).execute().data or [])
        return {str(ref) for r in rows for ref in (r.get("refs") or [])}

    # polls
    def insert_poll(self, row: dict) -> None:
        self.db.table("telegram_polls").upsert(row, on_conflict="poll_id").execute()

    def update_poll(self, poll_id: str, total: int, votes: list[int]) -> None:
        (self.db.table("telegram_polls")
         .update({"total_voters": total, "option_votes": votes,
                  "updated_at": utc_stamp(datetime.now(timezone.utc))})
         .eq("poll_id", poll_id).execute())

    def polls_since(self, since: datetime) -> list[dict]:
        return (self.db.table("telegram_polls").select("*").gte("posted_at", utc_stamp(since))
                .order("posted_at", desc=True).execute().data or [])


# ── the poster ───────────────────────────────────────────────────────────────

class Poster:
    def __init__(self, store: Store, api: Optional[TelegramAPI], *, mode: str, lang: str = "both",
                 channel_id: str = "", admin_chat_id: str = "", channel_username: str = "",
                 site: str = tc.SITE, webhook_url: str = "", secret: str = "",
                 sleep: Callable[[float], None] = time.sleep, log: Callable[[str], None] = print):
        self.store, self.api = store, api
        self.mode, self.lang = mode, lang if lang in tc.LANGS else "both"
        self.channel_id, self.admin_chat_id = str(channel_id), str(admin_chat_id)
        self.channel_username = channel_username.strip().lstrip("@")
        self.site, self.webhook_url, self.secret = site, webhook_url, secret
        self.sleep, self.log = sleep, log

    @property
    def live(self) -> bool:
        return self.mode == "live" and self.api is not None

    # ── one scheduled call ──
    def run(self, now: datetime) -> dict:
        out: dict[str, Any] = {"mode": self.mode, "at": utc_stamp(now)}
        if self.mode == "off":
            return out
        if self.mode == "live" and self.api is None:
            out["error"] = "TELEGRAM_BOT_TOKEN, TELEGRAM_CHANNEL_ID or TELEGRAM_ADMIN_CHAT_ID is not set"
            return out
        if self.mode == "dry_run":
            out["dry_run"] = self.dry_run(now)
            return out
        for name, task in (("webhook", self.ensure_webhook), ("resend", lambda: self.resend_new(now)),
                           ("daily", lambda: self.prepare_daily(now)), ("weekly", lambda: self.prepare_weekly(now)),
                           ("posted", lambda: self.post_due(now)), ("expired", lambda: self.expire(now))):
            try:
                out[name] = task()
            except Exception as exc:  # one failing part must not stop the others
                logger.exception("telegram %s failed", name)
                out[name] = {"error": f"{type(exc).__name__}: {str(exc)[:300]}"}
        return out

    def ensure_webhook(self) -> dict:
        info = self.api.webhook_info()
        if info.get("url") == self.webhook_url:
            return {"ok": True}
        self.api.set_webhook(self.webhook_url, self.secret)
        return {"set": True}

    # ── building posts ──
    def daily_rows(self, day: date) -> tuple[Optional[dict], list[dict]]:
        """The rows for today's posts (not saved), or why there are none."""
        edition = self.store.edition(day)
        if not edition or edition.get("status") != "published":
            return edition, []
        items = [i for i in self.store.items(day) if not i.get("hidden")]
        mcqs = self.store.mcqs(day)
        visible_ranks = {int(i["rank"]) for i in items}
        mcqs = [m for m in mcqs if m.get("item_rank") is None or int(m["item_rank"]) in visible_ranks]
        batch = day.isoformat()
        rows = []
        top = items[:tc.CA_POST_STORIES]
        rows.append(self._row("ca_post", day, day, at(day, CA_POST_AT), batch,
                              [f"item:{i['id']}" for i in top],
                              {"lang": self.lang, "channel_username": self.channel_username,
                               "items": top, "total_cards": len(items)}))
        rows.append(self._row("ca_quiz", day, day, at(day, CA_QUIZ_AT), batch,
                              [f"mcq:{m['id']}" for m in mcqs], {"lang": self.lang, "mcqs": mcqs}))
        tomorrow = day + timedelta(days=1)
        pyqs = self.pick_pyqs(items, day)
        rows.append(self._row("pyq_quiz", tomorrow, day, at(tomorrow, PYQ_AT), batch,
                              [f"pyq:{q['id']}" for q in pyqs], {"questions": pyqs}))
        return edition, [r for r in rows if self.steps_for(r)]

    @staticmethod
    def _row(kind: str, post_date: date, edition_date: Optional[date], scheduled_at: datetime, batch: str,
             refs: list[str], payload: dict) -> dict:
        return {"kind": kind, "post_date": post_date.isoformat(),
                "edition_date": edition_date.isoformat() if edition_date else None,
                "scheduled_at": utc_stamp(scheduled_at), "batch": batch, "refs": refs,
                "payload": payload, "excluded": [], "status": "new"}

    def steps_for(self, row: dict, excluded: Optional[list[str]] = None,
                  hidden_refs: frozenset = frozenset()) -> list[dict]:
        """The messages for a post, from the content frozen in it when it was previewed."""
        payload = row.get("payload") or {}
        skip = list(excluded if excluded is not None else (row.get("excluded") or [])) + list(hidden_refs)
        post_date = date.fromisoformat(str(row["post_date"])[:10])
        kind = row["kind"]
        if kind == "ca_post":
            items = [i for i in payload.get("items") or [] if f"item:{i.get('id')}" not in skip]
            return tc.build_ca_post(post_date, items, lang=payload.get("lang", "both"),
                                    channel_username=payload.get("channel_username"), site=self.site,
                                    total_cards=payload.get("total_cards"))
        if kind == "ca_quiz":
            return tc.build_ca_quiz(post_date, payload.get("mcqs") or [], lang=payload.get("lang", "both"),
                                    site=self.site, excluded=skip)
        if kind == "pyq_quiz":
            return tc.build_pyq_quiz(post_date, payload.get("questions") or [], site=self.site, excluded=skip)
        if kind == "weekly":
            return tc.build_weekly(post_date, payload.get("polls") or [], site=self.site,
                                   by_votes=bool(payload.get("by_votes")))
        return []

    def pick_pyqs(self, items: list[dict], day: date) -> list[dict]:
        """Past exam questions on the topics in today's news: one per story topic,
        TGPSC/APPSC first, verified answers with explanations, never repeated."""
        used = self.store.used_pyq_refs()
        rng = random.Random(f"pyq:{day.isoformat()}")
        chosen: list[dict] = []
        done: set[tuple] = set()
        stories = sorted(items, key=lambda i: int(i.get("rank") or 0))
        for by_topic in (True, False):
            for item in stories:
                syllabus = (item.get("en") or {}).get("syllabus") or {}
                subject, topic = syllabus.get("subject"), syllabus.get("topic")
                if not subject or (by_topic and not topic):
                    continue
                key = (subject, topic if by_topic else None)
                if key in done:
                    continue
                done.add(key)
                taken = used | {f"pyq:{q['id']}" for q in chosen}
                pick = self._best_pyq(self.store.pyq_candidates(subject, topic if by_topic else None), taken, rng)
                if pick:
                    pick["news"] = tc.plain((item.get("en") or {}).get("headline"))
                    chosen.append(pick)
                if len(chosen) >= PYQ_PER_DAY:
                    return chosen
        return chosen

    def _best_pyq(self, rows: list[dict], taken: set[str], rng: random.Random) -> Optional[dict]:
        tiers: list[list[dict]] = [[] for _ in range(len(_EXAM_TIERS) + 1)]
        for row in rows:
            question = _pyq_from_row(row)
            if not question or f"pyq:{question['id']}" in taken:
                continue
            exam = str(row.get("exam_name") or "").upper()
            tier = next((i for i, names in enumerate(_EXAM_TIERS) if any(exam.startswith(n) for n in names)),
                        len(_EXAM_TIERS))
            tiers[tier].append(question)
        for tier in tiers:
            rng.shuffle(tier)
            for start in range(0, min(len(tier), 60), 20):
                chunk = tier[start:start + 20]
                explained = self.store.explanations([q["id"] for q in chunk])
                for question in chunk:
                    explanation = tc.short_explanation(explained.get(question["id"]))
                    if explanation:
                        return {**question, "explanation": explanation}
        return None

    # ── previews ──
    def prepare_daily(self, now: datetime) -> dict:
        day = now.astimezone(IST).date()
        if not at(day, PREVIEW_AT) <= now < at(day, CA_POST_AT) + LATE_LIMIT:
            return {"skipped": "not preview time"}
        if self.store.get_post(day, "ca_post") or self.store.get_post(day, "ca_quiz"):
            return {"skipped": "already prepared"}
        edition, rows = self.daily_rows(day)
        if not rows:
            if now >= at(day, NOTHING_AT):
                return self.notice_nothing(day, edition)
            return {"skipped": "today's current affairs is not published yet"}
        saved = [r for r in (self.store.insert_post(row) for row in rows) if r]
        if not saved:
            return {"skipped": "already prepared"}
        self._admin(f"🗓 <b>Telegram posts for {tc.esc(tc.day_label(day))}</b>\n"
                    "Check each preview below and tap <b>Approve</b>. Anything you don't approve is never posted.")
        sent = [self.send_preview(r, now) for r in saved]
        self._admin("That's everything for today. Approve or skip each post above, or all at once:",
                    [[{"text": "✅ Approve all", "callback_data": f"A:{day.isoformat()}"},
                      {"text": "⏭ Skip all", "callback_data": f"S:{day.isoformat()}"}]])
        return {"previewed": [r["kind"] for r, ok in zip(saved, sent) if ok]}

    def send_test(self, now: datetime) -> dict:
        """The owner's test: today's posts previewed straight away, each one posting the
        moment it is approved (to TELEGRAM_CHANNEL_ID, the test channel while testing).
        It uses today's rows, so it does nothing on a day whose posts already exist."""
        if not self.live:
            return {"error": "telegram_mode must be 'live' and the three TELEGRAM_ settings set"}
        self.ensure_webhook()
        day = now.astimezone(IST).date()
        edition, rows = self.daily_rows(day)
        if not rows:
            return {"error": f"nothing to post for {day.isoformat()} (edition: {(edition or {}).get('status')})"}
        batch = f"test-{day.isoformat()}"
        for row in rows:
            row.update({"post_date": day.isoformat(), "scheduled_at": utc_stamp(now), "batch": batch})
        saved = [r for r in (self.store.insert_post(row) for row in rows) if r]
        if not saved:
            return {"skipped": "today's posts already exist: approve or skip those"}
        self._admin(f"🧪 <b>Test run · {tc.esc(tc.day_label(day))}</b>\n"
                    "Each post below goes to the channel the moment you tap <b>Approve</b>.")
        sent = [self.send_preview(r, now) for r in saved]
        self._admin("Approve or skip each post above, or all at once:",
                    [[{"text": "✅ Approve all", "callback_data": f"A:{batch}"},
                      {"text": "⏭ Skip all", "callback_data": f"S:{batch}"}]])
        return {"previewed": [r["kind"] for r, ok in zip(saved, sent) if ok]}

    def prepare_weekly(self, now: datetime) -> dict:
        local = now.astimezone(IST)
        day = local.date()
        if local.weekday() != 6 or not at(day, WEEKLY_PREVIEW_AT) <= now < at(day, WEEKLY_AT) + LATE_LIMIT:
            return {"skipped": "not weekly preview time"}
        if self.store.get_post(day, "weekly"):
            return {"skipped": "already prepared"}
        row = self.weekly_row(day, now)
        if not row:
            return {"skipped": "no quiz polls this week"}
        saved = self.store.insert_post(row)
        if not saved:
            return {"skipped": "already prepared"}
        return {"previewed": ["weekly"] if self.send_preview(saved, now) else []}

    def weekly_row(self, day: date, now: datetime) -> Optional[dict]:
        polls = self.store.polls_since(now - timedelta(days=7))
        def summary(p: dict) -> dict:
            votes = list(p.get("option_votes") or [])
            correct = int(p.get("correct_option") or 0)
            return {"ref": p.get("ref"), "question": p.get("question"), "options": p.get("options") or [],
                    "correct": correct, "total_voters": int(p.get("total_voters") or 0),
                    "correct_votes": int(votes[correct]) if correct < len(votes) else 0}
        rows = [summary(p) for p in polls if len(p.get("options") or []) == 4]
        voted = [p for p in rows if p["total_voters"] >= WEEKLY_MIN_VOTES]
        if len(voted) >= WEEKLY_MIN_VOTED_POLLS:
            chosen = sorted(voted, key=lambda p: (p["correct_votes"] / p["total_voters"], -p["total_voters"]))[:WEEKLY_QUESTIONS]
            by_votes = True
        else:
            chosen, by_votes = rows[:WEEKLY_QUESTIONS], False
        if not chosen:
            return None
        return self._row("weekly", day, None, at(day, WEEKLY_AT), f"weekly-{day.isoformat()}",
                         [str(p["ref"]) for p in chosen], {"polls": chosen, "by_votes": by_votes})

    def send_preview(self, row: dict, now: datetime) -> bool:
        steps = self.steps_for(row, excluded=[])
        scheduled = parse_ts(row["scheduled_at"]) or now
        messages = tc.preview_messages(row["kind"], scheduled, steps, now)
        poll_refs = tc.poll_refs(steps)
        try:
            ids = []
            for i, message in enumerate(messages):
                last = i == len(messages) - 1
                ids.append(self.api.send_text(self.admin_chat_id, message,
                                              self.pending_buttons(row, poll_refs) if last else None))
                self.sleep(ADMIN_GAP_S)
        except TelegramError as exc:
            self.log(f"[telegram] preview of {row['kind']} {row['post_date']} failed: {exc}")
            return False
        payload = {**(row.get("payload") or {}), "poll_refs": poll_refs}
        self.store.update_post(row["id"], {"status": "previewed", "preview_message_ids": ids, "payload": payload},
                               statuses=["new"])
        return True

    def resend_new(self, now: datetime) -> dict:
        """Previews or notices that could not reach the owner earlier."""
        done = []
        for row in self.store.posts_with_status(["new"]):
            scheduled = parse_ts(row["scheduled_at"]) or now
            if now > scheduled + LATE_LIMIT:
                continue
            if row["kind"] == "notice":
                if self._admin((row.get("payload") or {}).get("text") or "Nothing to post today."):
                    self.store.update_post(row["id"], {"status": "posted", "posted_at": utc_stamp(now)}, statuses=["new"])
                    done.append("notice")
            elif self.send_preview(row, now):
                done.append(row["kind"])
        return {"resent": done}

    def notice_nothing(self, day: date, edition: Optional[dict]) -> dict:
        status = (edition or {}).get("status") or "not built"
        reason = ("today's edition has no stories or questions that can be posted"
                  if status == "published" else
                  f"today's current affairs was not published (it is <b>{tc.esc(status)}</b>)")
        text = (f"📭 <b>Nothing to post on Telegram today ({tc.esc(tc.day_label(day))})</b>\n"
                f"There is no post, quiz or past-question quiz to approve: {reason}.")
        row = self.store.insert_post(self._row("notice", day, day, at(day, NOTHING_AT), day.isoformat(), [],
                                               {"text": text}))
        if not row:
            return {"skipped": "already told the owner"}
        if self._admin(text):
            self.store.update_post(row["id"], {"status": "posted", "posted_at": utc_stamp(datetime.now(timezone.utc))},
                                   statuses=["new"])
        return {"notice": "nothing to post"}

    def _admin(self, html_text: str, buttons: Optional[list[list[dict]]] = None) -> bool:
        try:
            self.api.send_text(self.admin_chat_id, html_text, buttons)
            self.sleep(ADMIN_GAP_S)
            return True
        except TelegramError as exc:
            self.log(f"[telegram] message to owner failed: {exc}")
            return False

    # ── buttons in the owner's chat ──
    def pending_buttons(self, row: dict, poll_refs: Optional[list[str]] = None) -> list[list[dict]]:
        rows: list[list[dict]] = []
        refs = poll_refs if poll_refs is not None else list((row.get("payload") or {}).get("poll_refs") or [])
        if row["kind"] in QUIZ_KINDS and len(refs) > 1:
            excluded = set(row.get("excluded") or [])
            toggles = [{"text": f"{'❌' if ref in excluded else '✅'} Q{i + 1}", "callback_data": f"t:{row['id']}:{i}"}
                       for i, ref in enumerate(refs)]
            rows += [toggles[i:i + 5] for i in range(0, len(toggles), 5)]
        rows.append([{"text": "✅ Approve", "callback_data": f"a:{row['id']}"},
                     {"text": "⏭ Skip", "callback_data": f"s:{row['id']}"}])
        return rows

    def status_buttons(self, row: dict, now: datetime) -> list[list[dict]]:
        status = row.get("status")
        if status in ("new", "previewed"):
            return self.pending_buttons(row)
        scheduled = parse_ts(row.get("scheduled_at")) or now
        when = "now" if scheduled <= now else f"at {tc.time_label(scheduled)}"
        labels = {"approved": f"✅ Approved · posts {when}", "posting": "📤 Posting now…",
                  "posted": "📤 Posted to the channel", "skipped": "⏭ Skipped · won't be posted",
                  "expired": "⌛ Not approved in time · not posted", "failed": "⚠️ Could not be posted"}
        rows = [[{"text": labels.get(status, status), "callback_data": "n"}]]
        if status in ("approved", "skipped") and now <= scheduled + LATE_LIMIT:
            rows.append([{"text": "↩ Undo", "callback_data": f"u:{row['id']}"}])
        return rows

    def refresh_buttons(self, row: dict, now: datetime) -> None:
        ids = row.get("preview_message_ids") or []
        if not ids or not self.api:
            return
        try:
            self.api.edit_buttons(self.admin_chat_id, int(ids[-1]), self.status_buttons(row, now))
        except TelegramError as exc:
            if "not modified" not in str(exc):
                self.log(f"[telegram] could not update buttons: {exc}")

    # ── the owner's taps and poll results (webhook) ──
    def handle_update(self, update: dict, now: datetime) -> dict:
        if isinstance(update.get("callback_query"), dict):
            return self.on_button(update["callback_query"], now)
        poll = update.get("poll")
        if isinstance(poll, dict) and poll.get("id"):
            votes = [int(o.get("voter_count") or 0) for o in poll.get("options") or []]
            self.store.update_poll(str(poll["id"]), int(poll.get("total_voter_count") or 0), votes)
            return {"poll": "updated"}
        return {"ignored": True}

    def on_button(self, callback: dict, now: datetime) -> dict:
        callback_id = str(callback.get("id") or "")
        from_id = str((callback.get("from") or {}).get("id") or "")
        if not self.admin_chat_id or not hmac.compare_digest(from_id, self.admin_chat_id):
            self._answer(callback_id, "Only the channel owner can use these buttons.")
            return {"refused": "not the owner"}
        action, _, rest = str(callback.get("data") or "").partition(":")
        if action in ("A", "S"):
            return self._decide_batch(callback_id, rest, approve=action == "A", now=now)
        if action == "n":
            self._answer(callback_id, "Already done.")
            return {"noop": True}
        post_id, _, index = rest.partition(":")
        try:
            row = self.store.post_by_id(int(post_id))
        except ValueError:
            row = None
        if not row:
            self._answer(callback_id, "That post no longer exists.")
            return {"missing": post_id}
        if action == "t":
            return self._toggle(callback_id, row, index, now)
        if action == "a":
            return self._approve(callback_id, row, now)
        if action == "s":
            return self._skip(callback_id, row, now)
        if action == "u":
            return self._undo(callback_id, row, now)
        self._answer(callback_id, "Unknown button.")
        return {"unknown": action}

    def _answer(self, callback_id: str, text: str) -> None:
        if callback_id and self.api:
            try:
                self.api.answer_callback(callback_id, text)
            except TelegramError as exc:
                self.log(f"[telegram] answer to button failed: {exc}")

    def _approve(self, callback_id: str, row: dict, now: datetime, quiet: bool = False) -> dict:
        scheduled = parse_ts(row.get("scheduled_at")) or now
        if now > scheduled + LATE_LIMIT:
            expired = self.store.update_post(row["id"], {"status": "expired"}, statuses=["new", "previewed", "approved"])
            self.refresh_buttons(expired or row, now)
            if not quiet:
                self._answer(callback_id, "Too late: this post's time has passed, so it won't be posted.")
            return {"expired": row["id"]}
        if row["kind"] in QUIZ_KINDS and not tc.poll_refs(self.steps_for(row)):
            if not quiet:
                self._answer(callback_id, "Every question is switched off. Switch one on, or tap Skip.")
            return {"empty": row["id"]}
        updated = self.store.update_post(row["id"], {"status": "approved", "decided_at": utc_stamp(now)},
                                         statuses=["previewed"])
        if not updated:
            if not quiet:
                self._answer(callback_id, f"Already {row.get('status')}.")
            self.refresh_buttons(row, now)
            return {"unchanged": row.get("status")}
        if scheduled <= now and self.live:
            if not quiet:
                self._answer(callback_id, "Approved. Posting now.")
            result = self.post(updated, now)
            return {"approved": row["id"], "posted": result}
        if not quiet:
            self._answer(callback_id, f"Approved. It posts at {tc.time_label(scheduled)}.")
        self.refresh_buttons(updated, now)
        return {"approved": row["id"]}

    def _skip(self, callback_id: str, row: dict, now: datetime, quiet: bool = False) -> dict:
        updated = self.store.update_post(row["id"], {"status": "skipped", "decided_at": utc_stamp(now)},
                                         statuses=["new", "previewed", "approved"])
        if not quiet:
            self._answer(callback_id, "Skipped. It won't be posted." if updated else f"Already {row.get('status')}.")
        self.refresh_buttons(updated or row, now)
        return {"skipped": row["id"]} if updated else {"unchanged": row.get("status")}

    def _undo(self, callback_id: str, row: dict, now: datetime) -> dict:
        scheduled = parse_ts(row.get("scheduled_at")) or now
        updated = None
        if now <= scheduled + LATE_LIMIT:
            updated = self.store.update_post(row["id"], {"status": "previewed", "decided_at": None},
                                             statuses=["approved", "skipped"])
        self._answer(callback_id, "Back to waiting for your decision." if updated else "Too late to change this one.")
        self.refresh_buttons(updated or row, now)
        return {"undone": row["id"]} if updated else {"unchanged": row.get("status")}

    def _toggle(self, callback_id: str, row: dict, index: str, now: datetime) -> dict:
        refs = list((row.get("payload") or {}).get("poll_refs") or [])
        try:
            ref = refs[int(index)]
        except (ValueError, IndexError):
            self._answer(callback_id, "Unknown question.")
            return {"unknown": index}
        if row.get("status") != "previewed":
            self._answer(callback_id, "Tap Undo first to change the questions.")
            return {"unchanged": row.get("status")}
        excluded = list(row.get("excluded") or [])
        turned_off = ref not in excluded
        excluded = excluded + [ref] if turned_off else [r for r in excluded if r != ref]
        updated = self.store.update_post(row["id"], {"excluded": excluded}, statuses=["previewed"]) or row
        self._answer(callback_id, f"Q{int(index) + 1} {'switched off' if turned_off else 'switched on'}.")
        self.refresh_buttons(updated, now)
        return {"excluded": excluded}

    def _decide_batch(self, callback_id: str, batch: str, *, approve: bool, now: datetime) -> dict:
        rows = [r for r in self.store.batch_posts(batch) if r.get("status") in ("previewed", "approved")]
        results = []
        self._answer(callback_id, ("Approving" if approve else "Skipping") + f" {len(rows)} post(s).")
        for row in rows:
            if approve and row.get("status") == "previewed":
                results.append(self._approve("", row, now, quiet=True))
            elif not approve:
                results.append(self._skip("", row, now, quiet=True))
        return {"batch": batch, "results": results}

    # ── posting to the channel ──
    def post_due(self, now: datetime) -> list:
        results = []
        for row in self.store.posts_with_status(["approved", "posting"]):
            scheduled = parse_ts(row.get("scheduled_at"))
            if scheduled and scheduled <= now:
                results.append(self.post(row, now))
        return results

    def post(self, row: dict, now: datetime) -> dict:
        """Sends one approved post, picking up where an interrupted attempt stopped."""
        scheduled = parse_ts(row.get("scheduled_at")) or now
        if now > scheduled + LATE_LIMIT:
            expired = self.store.update_post(row["id"], {"status": "expired"}, statuses=["approved"])
            self.refresh_buttons(expired or row, now)
            return {"expired": row["id"]}
        fields = {"status": "posting", "attempts": int(row.get("attempts") or 0) + 1, "error": None}
        claimed = (self.store.update_post(row["id"], fields, statuses=["approved"])
                   or self.store.update_post(row["id"], fields, statuses=["posting"], updated_before=now - STALE_POSTING))
        if not claimed:
            return {"busy": row["id"]}
        steps = claimed.get("final_steps")
        if not steps:
            steps = self.steps_for(claimed, hidden_refs=self._hidden_refs(claimed))
            if not steps or (claimed["kind"] in QUIZ_KINDS and not tc.poll_refs(steps)):
                self.store.update_post(claimed["id"], {"status": "skipped", "error": "nothing left to post"},
                                       statuses=["posting"])
                self._admin(f"⏭ {tc.esc(tc.KIND_LABELS.get(claimed['kind'], claimed['kind']))} was not posted: "
                            "its stories were hidden after you approved it.")
                return {"skipped": claimed["id"]}
            claimed = self.store.update_post(claimed["id"], {"final_steps": steps}, statuses=["posting"]) or claimed
        sent = list(claimed.get("sent") or [])
        try:
            for index, step in enumerate(steps):
                if index < len(sent):
                    continue
                if sent:
                    self.sleep(STEP_GAP_S)
                if step.get("type") == "poll":
                    message_id, poll_id = self.api.send_poll(self.channel_id, step)
                    sent.append({"ref": step["ref"], "message_id": message_id, "poll_id": poll_id})
                    if poll_id:
                        snap = step.get("snapshot") or {}
                        self.store.insert_poll({
                            "poll_id": poll_id, "post_id": claimed["id"], "ref": step["ref"],
                            "message_id": message_id, "question": tc.plain(snap.get("question") or step["question"]),
                            "options": snap.get("options") or step["options"],
                            "correct_option": int(step["correct"]), "posted_at": utc_stamp(now),
                        })
                else:
                    message_id = self.api.send_text(self.channel_id, step["html"], step.get("buttons"))
                    sent.append({"ref": step["ref"], "message_id": message_id})
                self.store.update_post(claimed["id"], {"sent": sent}, statuses=["posting"])
        except TelegramError as exc:
            attempts = int(claimed.get("attempts") or 1)
            status = "failed" if attempts >= MAX_ATTEMPTS else "approved"
            updated = self.store.update_post(claimed["id"], {"status": status, "error": str(exc)[:300], "sent": sent},
                                             statuses=["posting"])
            if status == "failed":
                self._admin(f"⚠️ Could not post the {tc.esc(tc.KIND_LABELS.get(claimed['kind'], claimed['kind']))} "
                            f"after {attempts} tries: {tc.esc(str(exc)[:200])}")
                self.refresh_buttons(updated or claimed, now)
            return {"error": str(exc)[:300], "will_retry": status == "approved"}
        done = self.store.update_post(claimed["id"], {"status": "posted", "posted_at": utc_stamp(now), "sent": sent},
                                      statuses=["posting"])
        self.refresh_buttons(done or {**claimed, "status": "posted"}, now)
        return {"posted": claimed["id"], "messages": len(sent)}

    def _hidden_refs(self, row: dict) -> frozenset:
        """Stories hidden (e.g. reported by students) after the preview, and their MCQs."""
        if row["kind"] not in ("ca_post", "ca_quiz") or not row.get("edition_date"):
            return frozenset()
        day = date.fromisoformat(str(row["edition_date"])[:10])
        items = self.store.items(day)
        hidden_ranks = {int(i["rank"]) for i in items if i.get("hidden")}
        refs = {f"item:{i['id']}" for i in items if i.get("hidden")}
        for mcq in (row.get("payload") or {}).get("mcqs") or []:
            if mcq.get("item_rank") is not None and int(mcq["item_rank"]) in hidden_ranks:
                refs.add(f"mcq:{mcq['id']}")
        return frozenset(refs)

    def expire(self, now: datetime) -> list:
        expired = []
        for row in self.store.posts_with_status(["new", "previewed", "approved"]):
            scheduled = parse_ts(row.get("scheduled_at"))
            if row["kind"] == "notice" or not scheduled or now <= scheduled + LATE_LIMIT:
                continue
            updated = self.store.update_post(row["id"], {"status": "expired"}, statuses=["new", "previewed", "approved"])
            if updated:
                self.refresh_buttons(updated, now)
                expired.append(row["id"])
        return expired

    # ── dry run and the owner's preview page ──
    def plan(self, day: date, now: datetime) -> dict:
        """Everything that would be previewed for `day`, built but neither saved nor sent."""
        edition, rows = self.daily_rows(day)
        posts = []
        for row in rows:
            steps = self.steps_for(row, excluded=[])
            scheduled = parse_ts(row["scheduled_at"]) or now
            posts.append({"kind": row["kind"], "post_date": row["post_date"], "scheduled_at": row["scheduled_at"],
                          "refs": row["refs"], "steps": steps,
                          "preview": tc.preview_messages(row["kind"], scheduled, steps, now)})
        result: dict[str, Any] = {"date": day.isoformat(), "edition": (edition or {}).get("status"), "posts": posts}
        if day.weekday() == 6:
            weekly = self.weekly_row(day, now)
            if weekly:
                result["posts"].append({"kind": "weekly", "post_date": weekly["post_date"],
                                        "scheduled_at": weekly["scheduled_at"], "refs": weekly["refs"],
                                        "steps": self.steps_for(weekly, excluded=[])})
        return result

    def dry_run(self, now: datetime) -> dict:
        day = now.astimezone(IST).date()
        if not at(day, PREVIEW_AT) <= now < at(day, PREVIEW_AT) + timedelta(minutes=10):
            return {"skipped": "dry run logs once a day, at preview time"}
        result = self.plan(day, now)
        for post in result["posts"]:
            self.log(f"[telegram dry run] {post['kind']} for {post['post_date']} at {post['scheduled_at']}: "
                     f"{len(post['steps'])} message(s), {len(tc.poll_refs(post['steps']))} poll(s)")
            for step in post["steps"]:
                self.log(f"[telegram dry run]   {step['type']} {step['ref']}: "
                         f"{(step.get('question') or tc.plain(step.get('html')))[:160]!r}")
        if not result["posts"]:
            self.log(f"[telegram dry run] nothing to post for {day} (edition: {result['edition']})")
        return {"logged": len(result["posts"])}


def _pyq_from_row(row: dict) -> Optional[dict]:
    """A question-bank row as a quiz question, or None when it isn't a clean 4-option
    single-answer question that can be shown without a picture or passage."""
    if tc.plain(row.get("passage")):
        return None
    answers = row.get("correct_answers") or []
    if isinstance(answers, list) and len(answers) > 1:
        return None
    correct = tc.mcq_answer_index(row.get("correct_answer"))
    options = [tc.plain(row.get(f"option_{letter}")) for letter in "abcd"]
    question = tc.bank_question_text(row.get("question_text"))
    if correct is None or not question or not all(options):
        return None
    return {"id": str(row["id"]), "question": question, "options": options, "correct": correct,
            "exam_name": row.get("exam_name"), "exam_year": row.get("exam_year"),
            "subject": row.get("subject"), "topic": row.get("topic")}


# ── wiring ───────────────────────────────────────────────────────────────────

def _now() -> datetime:
    return datetime.now(timezone.utc)


def _is_admin(user: Optional[dict]) -> bool:
    email = str((user or {}).get("email") or "").strip().lower()
    return bool(email) and email in ADMIN_EMAILS


def _mode() -> str:
    mode = _rem._setting("telegram_mode", "off").strip().lower()
    if mode not in ("off", "dry_run", "live"):
        mode = "off"
    if mode == "live" and os.getenv("TELEGRAM_DRY_RUN", "").strip().lower() in ("1", "true", "yes"):
        mode = "dry_run"
    return mode


def normalize_channel_id(raw: str) -> str:
    """Telegram wants a channel as its number (-100...) or as @username. Accept the
    forms people paste by hand too: "ParikshaGPT", "t.me/ParikshaGPT", a full link."""
    value = (raw or "").strip()
    for prefix in ("https://", "http://"):
        if value.lower().startswith(prefix):
            value = value[len(prefix):]
    for prefix in ("t.me/", "telegram.me/"):
        if value.lower().startswith(prefix):
            value = value[len(prefix):]
    value = value.strip("/")
    if not value or value.startswith("@") or value.lstrip("-").isdigit():
        return value
    return f"@{value}"


def build_poster(store: Optional[Store] = None) -> Poster:
    token = os.getenv("TELEGRAM_BOT_TOKEN", "").strip()
    channel_id = normalize_channel_id(os.getenv("TELEGRAM_CHANNEL_ID", ""))
    admin_chat_id = os.getenv("TELEGRAM_ADMIN_CHAT_ID", "").strip()
    api = TelegramAPI(token) if token and channel_id and admin_chat_id else None
    return Poster(
        store or Store(), api, mode=_mode(),
        lang=_rem._setting("telegram_lang", "both").strip().lower(),
        channel_id=channel_id, admin_chat_id=admin_chat_id,
        channel_username=_rem._setting("telegram_channel_username", ""),
        site=_rem._APP_URL, webhook_url=f"{_rem._API_URL}/telegram/webhook",
        secret=webhook_secret(token) if token else "",
    )


@router.post("/telegram/run")
def telegram_run(x_cron_key: Optional[str] = Header(None), user: dict = Depends(optional_user)):
    if not _is_admin(user):
        _rem._check_cron_key(x_cron_key)
    return build_poster().run(_now())


@router.post("/telegram/test")
def telegram_test(x_cron_key: Optional[str] = Header(None), user: dict = Depends(optional_user)):
    """Previews today's posts to the owner now (live mode only); see Poster.send_test."""
    if not _is_admin(user):
        _rem._check_cron_key(x_cron_key)
    return build_poster().send_test(_now())


@router.post("/telegram/webhook")
async def telegram_webhook(request: Request,
                           x_telegram_bot_api_secret_token: Optional[str] = Header(None)):
    token = os.getenv("TELEGRAM_BOT_TOKEN", "").strip()
    given = x_telegram_bot_api_secret_token or ""
    if not token or not given or not hmac.compare_digest(given, webhook_secret(token)):
        raise HTTPException(403, "Forbidden")
    try:
        update = await request.json()
    except ValueError:
        return {"ok": True}
    if not isinstance(update, dict):
        return {"ok": True}
    try:
        await run_in_threadpool(build_poster().handle_update, update, _now())
    except Exception:
        # Answer 200 anyway: Telegram would otherwise resend the same update for hours.
        logger.exception("telegram webhook update failed")
    return {"ok": True}


@router.get("/telegram/preview")
def telegram_preview(day: Optional[str] = Query(None, alias="date"), user: dict = Depends(optional_user)):
    if not _is_admin(user):
        raise HTTPException(403, "Owner only.")
    now = _now()
    try:
        wanted = date.fromisoformat(day[:10]) if day else now.astimezone(IST).date()
    except ValueError:
        raise HTTPException(400, "date must be YYYY-MM-DD")
    return build_poster().plan(wanted, now)
