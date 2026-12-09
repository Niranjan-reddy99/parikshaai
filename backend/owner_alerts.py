"""Email the owner every new student report: feedback, wrong-question reports and
current-affairs error reports.

How it works
------------
* ``app_settings.owner_alerts_sent_until`` holds the time of the newest report already
  emailed. ``flush()`` gathers everything newer from ``feedback``, ``question_flags``
  and ``ca_reports`` and sends it as one email.
* ``flush()`` runs right after a student sends a report (so the email arrives within
  seconds) and again every hour from the existing ``/reminders/updates/run`` cron (so a
  failed send is retried without anyone noticing).
* Before sending, the run claims its batch by moving the mark forward only if nobody
  else moved it first. If the email then fails, the mark is moved back, so the next
  run tries again. Two servers can never send the same batch twice.
* The first run ever starts the mark at "now": older reports are not emailed.

Settings (environment)
----------------------
``OWNER_ALERT_EMAILS``  comma-separated recipients; defaults to ``ADMIN_EMAILS``.
``RESEND_API_KEY``      needed to send; without it nothing is claimed or lost.
``EMAIL_FROM``          sender address (default noreply@parikshagpt.in).
"""
from __future__ import annotations

import html
import os
import threading
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

import httpx

from config import supabase

SETTING = "owner_alerts_sent_until"
MAX_PER_KIND = 100
IST = timezone(timedelta(hours=5, minutes=30))
_APP_URL = os.getenv("APP_PUBLIC_URL", "https://parikshagpt.in").rstrip("/")
_lock = threading.Lock()

FLAG_LABELS = {
    "wrong_answer": "Wrong answer",
    "poor_quality": "Question has a problem",
    "outdated": "Outdated",
    "duplicate": "Duplicate",
}


def recipients() -> list[str]:
    raw = os.getenv("OWNER_ALERT_EMAILS", "") or os.getenv("ADMIN_EMAILS", "")
    out: list[str] = []
    for part in raw.split(","):
        email = part.strip().lower()
        if "@" in email and email not in out:
            out.append(email)
    return out


def _resend_key() -> str:
    return os.getenv("RESEND_API_KEY", "")


# ── the mark ─────────────────────────────────────────────────────────────────

def _read_mark() -> Optional[str]:
    rows = supabase.table("app_settings").select("value").eq("name", SETTING).limit(1).execute().data or []
    return str(rows[0]["value"]) if rows and rows[0].get("value") else None


def _claim(old: str, new: str) -> bool:
    """Move the mark from `old` to `new`; False when another run moved it first."""
    res = (
        supabase.table("app_settings")
        .update({"value": new, "updated_at": datetime.now(timezone.utc).isoformat()})
        .eq("name", SETTING).eq("value", old).execute()
    )
    return bool(res.data)


def _start_mark(now: datetime) -> None:
    supabase.table("app_settings").upsert(
        {"name": SETTING, "value": now.isoformat(), "updated_at": now.isoformat()},
        on_conflict="name", ignore_duplicates=True,
    ).execute()


# ── gathering the reports ────────────────────────────────────────────────────

def _newer(table: str, fields: str, since: str) -> list[dict]:
    return (
        supabase.table(table).select(fields).gt("created_at", since)
        .order("created_at").limit(MAX_PER_KIND).execute().data or []
    )


def _by_id(table: str, fields: str, key: str, ids: list[Any]) -> dict[str, dict]:
    ids = [i for i in dict.fromkeys(ids) if i]
    if not ids:
        return {}
    try:
        rows = supabase.table(table).select(fields).in_(key, ids).execute().data or []
    except Exception as exc:  # details are nice to have; the report itself still goes out
        print(f"WARN owner alerts: {table} lookup failed: {exc}")
        return {}
    return {str(r.get(key)): r for r in rows}


def gather(since: str) -> dict[str, list[dict]]:
    feedback = _newer("feedback", "id, message, user_email, user_uid, created_at", since)
    flags = _newer("question_flags", "id, question_id, user_id, flag_type, note, created_at", since)
    ca_reports = _newer("ca_reports", "id, item_id, reason, created_at", since)

    questions = _by_id(
        "questions",
        "id, question_text, exam_name, exam_year, question_number, correct_answer, flag_count, is_active",
        "id", [f.get("question_id") for f in flags],
    )
    people = _by_id("user_profiles", "firebase_uid, display_name, email", "firebase_uid",
                    [f.get("user_id") for f in flags])
    for f in flags:
        f["question"] = questions.get(str(f.get("question_id"))) or {}
        f["person"] = people.get(str(f.get("user_id"))) or {}

    items = _by_id("ca_items", "id, edition_date, en, report_count, hidden", "id",
                   [r.get("item_id") for r in ca_reports])
    for r in ca_reports:
        r["item"] = items.get(str(r.get("item_id"))) or {}

    return {"feedback": feedback, "flags": flags, "ca_reports": ca_reports}


def _dt(stamp: Any) -> datetime:
    return datetime.fromisoformat(str(stamp).replace("Z", "+00:00"))


def trim_to_full_window(batch: dict[str, list[dict]]) -> dict[str, list[dict]]:
    """When a kind hit MAX_PER_KIND, it may have more rows after its last one. Keep only
    reports up to that point (of every kind) so nothing is skipped; the rest goes in
    the next email."""
    capped = [_dt(rows[-1]["created_at"]) for rows in batch.values() if len(rows) >= MAX_PER_KIND]
    if not capped:
        return batch
    cut = min(capped)
    return {k: [r for r in rows if _dt(r["created_at"]) <= cut] for k, rows in batch.items()}


def _newest(batch: dict[str, list[dict]]) -> Optional[str]:
    stamps = [str(row["created_at"]) for rows in batch.values() for row in rows if row.get("created_at")]
    if not stamps:
        return None
    return max(stamps, key=_dt)


# ── the email ────────────────────────────────────────────────────────────────

def _when(stamp: Any) -> str:
    try:
        dt = datetime.fromisoformat(str(stamp).replace("Z", "+00:00")).astimezone(IST)
        return dt.strftime("%d %b, %I:%M %p IST").lstrip("0")
    except ValueError:
        return str(stamp or "")


def _short(text: Any, limit: int) -> str:
    value = " ".join(str(text or "").split())
    return value if len(value) <= limit else value[: limit - 1].rstrip() + "…"


def subject_for(batch: dict[str, list[dict]]) -> str:
    parts = []
    for key, one, many in (("feedback", "feedback message", "feedback messages"),
                           ("flags", "wrong-question report", "wrong-question reports"),
                           ("ca_reports", "current affairs report", "current affairs reports")):
        n = len(batch.get(key) or [])
        if n:
            parts.append(f"{n} {one if n == 1 else many}")
    return "ParikshaGPT: " + ", ".join(parts)


def build_email(batch: dict[str, list[dict]]) -> dict[str, str]:
    e = html.escape
    blocks_html: list[str] = []
    lines: list[str] = []

    def section(title: str, entries: list[tuple[str, list[str]]]) -> None:
        if not entries:
            return
        lines.append(f"== {title} ==")
        items = []
        for heading, details in entries:
            lines.append(f"- {heading}")
            lines.extend(f"    {d}" for d in details)
            items.append(
                f'<li style="margin:0 0 14px;"><div style="font-weight:bold;">{e(heading)}</div>'
                + "".join(f'<div style="color:#374151;margin-top:3px;">{e(d)}</div>' for d in details)
                + "</li>"
            )
        lines.append("")
        blocks_html.append(
            f'<h2 style="font-size:16px;margin:20px 0 8px;color:#0f766e;">{e(title)}</h2>'
            f'<ul style="padding-left:18px;margin:0;">{"".join(items)}</ul>'
        )

    section("Feedback", [
        (_short(f.get("message"), 1000),
         [f"From: {f.get('user_email') or 'not signed in'} · {_when(f.get('created_at'))}"])
        for f in batch.get("feedback") or []
    ])

    flag_entries = []
    for f in batch.get("flags") or []:
        q = f.get("question") or {}
        person = f.get("person") or {}
        where = " ".join(str(x) for x in (q.get("exam_name"), q.get("exam_year")) if x) or "Unknown paper"
        if q.get("question_number"):
            where += f", Q{q['question_number']}"
        details = [f"Question: {_short(q.get('question_text'), 300) or '(not found)'}"]
        if q.get("correct_answer"):
            details.append(f"Answer key: {q['correct_answer']}")
        if f.get("note"):
            details.append(f"Student's note: {_short(f['note'], 500)}")
        count = int(q.get("flag_count") or 0)
        status = f"Reports on this question: {count}" if count else ""
        if q and q.get("is_active") is False:
            status = (status + " · " if status else "") + "now hidden from students until reviewed"
        if status:
            details.append(status)
        details.append(f"From: {person.get('email') or person.get('display_name') or 'a student'} · "
                       f"{_when(f.get('created_at'))} · question id {f.get('question_id')}")
        flag_entries.append((f"{FLAG_LABELS.get(str(f.get('flag_type')), f.get('flag_type'))} — {where}", details))
    section("Wrong-question reports", flag_entries)

    ca_entries = []
    for r in batch.get("ca_reports") or []:
        item = r.get("item") or {}
        headline = (item.get("en") or {}).get("headline") or f"card {r.get('item_id')}"
        details = []
        if r.get("reason"):
            details.append(f"Reason: {_short(r['reason'], 300)}")
        count = int(item.get("report_count") or 0)
        status = f"Reports on this card: {count}" if count else ""
        if item.get("hidden"):
            status = (status + " · " if status else "") + "hidden from students"
        if status:
            details.append(status)
        day = item.get("edition_date") or ""
        details.append(f"{_when(r.get('created_at'))}"
                       + (f" · {_APP_URL}/current-affairs?date={day}" if day else ""))
        ca_entries.append((f"{headline} ({day})" if day else headline, details))
    section("Current affairs reports", ca_entries)

    footer = "Sent automatically by ParikshaGPT whenever a student sends feedback or reports a problem."
    html_body = (
        '<div style="font-family:Arial,Helvetica,sans-serif;color:#111827;max-width:640px;line-height:1.5;">'
        + "".join(blocks_html)
        + f'<p style="color:#6b7280;font-size:12px;margin-top:24px;">{e(footer)}</p></div>'
    )
    return {"subject": subject_for(batch), "html": html_body, "text": "\n".join(lines + [footer])}


def send(content: dict[str, str], to: list[str]) -> bool:
    try:
        resp = httpx.post(
            "https://api.resend.com/emails",
            headers={"Authorization": f"Bearer {_resend_key()}", "Content-Type": "application/json"},
            json={
                "from": f"ParikshaGPT Alerts <{os.getenv('EMAIL_FROM', 'noreply@parikshagpt.in')}>",
                "to": to,
                "subject": content["subject"],
                "html": content["html"],
                "text": content["text"],
            },
            timeout=6,
        )
        if resp.status_code >= 300:
            print(f"WARN owner alert email failed status={resp.status_code} body={resp.text[:200]}")
            return False
        return True
    except Exception as exc:
        print(f"WARN owner alert email exception: {exc}")
        return False


# ── the run ──────────────────────────────────────────────────────────────────

def flush(now: Optional[datetime] = None) -> dict:
    """Email every report newer than the mark. Never raises."""
    now = now or datetime.now(timezone.utc)
    to = recipients()
    if not to:
        return {"sent": False, "error": "no recipient (set OWNER_ALERT_EMAILS or ADMIN_EMAILS)"}
    if not _resend_key():
        return {"sent": False, "error": "RESEND_API_KEY not set"}
    with _lock:
        try:
            mark = _read_mark()
            if not mark:
                _start_mark(now)
                return {"sent": False, "started": True}
            batch = trim_to_full_window(gather(mark))
            newest = _newest(batch)
            if not newest:
                return {"sent": False, "new": 0}
            counts = {k: len(v) for k, v in batch.items()}
            if not _claim(mark, newest):
                return {"sent": False, "claimed_elsewhere": True}
            if send(build_email(batch), to):
                return {"sent": True, **counts}
            _claim(newest, mark)  # give the batch back so the next run retries it
            return {"sent": False, "error": "email failed; will retry", **counts}
        except Exception as exc:
            print(f"WARN owner alerts flush failed: {exc}")
            return {"sent": False, "error": str(exc)[:200]}
