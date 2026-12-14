"""Telegram channel posts built from content the app already has. No AI calls.

Four kinds of post, all written here as a list of "steps" (one Telegram message
or quiz poll each), so the same steps are shown to the owner as a preview and
later sent to the channel exactly as approved:

  ca_post   6:30 PM  today's top current-affairs stories (ca_items)
  ca_quiz   7:00 PM  today's current-affairs MCQs as quiz polls (ca_mcqs)
  pyq_quiz  8:00 AM  real past exam questions on the topics in the news (questions)
  weekly    Sun 6 PM the week's questions the channel found hardest (poll results)

Telegram's limits (https://core.telegram.org/bots/api): a message holds 4096
characters, a poll question 300, each option 100 and the explanation 200, counted
in UTF-16 units. A question that does not fit a poll is never cut: the whole
question goes in a text message first, then a short poll asks for the answer.

Everything that goes into a text message is HTML-escaped; polls are plain text.
This module only builds text; routers/telegram.py stores, previews and sends it.
"""
from __future__ import annotations

import html
import json
import re
from datetime import date, datetime, timedelta, timezone
from typing import Any, Iterable, Optional
from urllib.parse import quote, urlencode

IST = timezone(timedelta(hours=5, minutes=30))
SITE = "https://parikshagpt.in"

TEXT_LIMIT = 4096
TEXT_BUDGET = 3900          # leave room for Telegram's own counting quirks
POLL_QUESTION_LIMIT = 300
POLL_OPTION_LIMIT = 100
POLL_EXPLANATION_LIMIT = 200
LETTERS = ("A", "B", "C", "D")

CA_POST_STORIES = 5
LANGS = ("both", "en", "te")

# Exam tags in the order this audience cares about them.
_TAG_ORDER = ("TGPSC", "APPSC", "UPSC")

_BOLD_RE = re.compile(r"\*\*(.+?)\*\*", re.S)
_TAG_RE = re.compile(r"<[^>]+>")
_SPACE_RE = re.compile(r"[ \t\r\f\v]+")
_SENTENCE_END_RE = re.compile(r"(?<=[.!?।])\s+")


# ── text helpers ─────────────────────────────────────────────────────────────

def tg_len(text: str) -> int:
    """Length as Telegram counts it (UTF-16 code units)."""
    return len((text or "").encode("utf-16-le")) // 2


def plain(text: Any) -> str:
    """Text with the pipeline's **bold** markers removed and spaces tidied."""
    value = _BOLD_RE.sub(r"\1", str(text or ""))
    value = value.replace("**", "")
    lines = [_SPACE_RE.sub(" ", line).strip() for line in value.splitlines()]
    return "\n".join(line for line in lines if line)


def esc(text: Any) -> str:
    """Safe inside Telegram HTML text and inside a double-quoted attribute."""
    return html.escape(str(text or ""), quote=True)


def rich(text: Any) -> str:
    """Escaped HTML with the pipeline's **bold** markers turned into <b>."""
    value = esc(_SPACE_RE.sub(" ", str(text or "")).strip())
    value = _BOLD_RE.sub(r"<b>\1</b>", value)
    return value.replace("**", "")


def visible_len(html_text: str) -> int:
    """Characters a reader sees once Telegram has read the HTML tags."""
    return tg_len(html.unescape(_TAG_RE.sub("", html_text or "")))


def fit_explanation(text: Any, limit: int = POLL_EXPLANATION_LIMIT) -> str:
    """An explanation that fits a quiz poll: whole sentences where possible."""
    value = plain(text).replace("\n", " ")
    if tg_len(value) <= limit:
        return value
    kept = ""
    for sentence in _SENTENCE_END_RE.split(value):
        candidate = f"{kept} {sentence}".strip()
        if tg_len(candidate) > limit:
            break
        kept = candidate
    if kept:
        return kept
    cut = value
    while tg_len(cut) > limit - 1:
        cut = cut[: max(0, len(cut) - 10)]
    space = cut.rfind(" ")
    if space > limit // 2:
        cut = cut[:space]
    return cut.rstrip(" ,;:") + "…"


def site_link(path: str, campaign: str, site: str = SITE) -> str:
    query = urlencode({"utm_source": "telegram", "utm_medium": "social", "utm_campaign": campaign})
    return f"{site.rstrip('/')}{path}?{query}"


def share_link(channel_username: Optional[str]) -> Optional[str]:
    """Telegram's share sheet with the channel's address, for a "Share" button."""
    username = (channel_username or "").strip().lstrip("@")
    if not username:
        return None
    text = "Free daily current affairs + quiz for TGPSC, APPSC & UPSC, in Telugu and English"
    return f"https://t.me/share/url?url={quote(f'https://t.me/{username}', safe='')}&text={quote(text, safe='')}"


def day_label(day: date) -> str:
    return f"{day.day} {day.strftime('%b %Y')}"


def time_label(when: datetime) -> str:
    local = when.astimezone(IST)
    hour = local.hour % 12 or 12
    suffix = "AM" if local.hour < 12 else "PM"
    return f"{hour}:{local.minute:02d} {suffix}"


def langs_for(lang: str, has_te: bool) -> list[str]:
    lang = lang if lang in LANGS else "both"
    if lang == "en" or not has_te:
        return ["en"]
    if lang == "te":
        return ["te"]
    return ["en", "te"]


def hashtags(tags: Iterable[Any]) -> str:
    seen: list[str] = []
    for tag in tags or []:
        value = re.sub(r"[^A-Za-z0-9_]", "", str(tag or "").upper())
        if value and value not in seen:
            seen.append(value)
    seen.sort(key=lambda t: (_TAG_ORDER.index(t) if t in _TAG_ORDER else len(_TAG_ORDER), t))
    return " ".join(f"#{t}" for t in seen)


def text_step(ref: str, html_text: str, buttons: Optional[list[list[dict]]] = None) -> dict:
    step: dict[str, Any] = {"type": "text", "ref": ref, "html": html_text}
    if buttons:
        step["buttons"] = buttons
    return step


# ── current affairs post (6:30 PM) ──────────────────────────────────────────

def key_point(card: dict) -> str:
    """One line a student should remember: the card's key fact, else its first fact."""
    key = card.get("key_fact") or {}
    label, value = plain(key.get("label")), plain(key.get("value"))
    if label and value:
        return f"{label}: {value}"
    if value:
        return value
    facts = card.get("facts") or []
    if facts:
        return plain(facts[0])
    angle = plain(card.get("exam_angle"))
    return _SENTENCE_END_RE.split(angle)[0] if angle else ""


def _story_block(number: int, item: dict, langs: list[str], with_te_points: bool) -> str:
    en, te = item.get("en") or {}, item.get("te") or {}
    lines = [f"<b>{number}. {esc(plain(en.get('headline')) if langs[0] == 'en' else plain(te.get('headline') or en.get('headline')))}</b>"]
    if langs == ["en", "te"] and plain(te.get("headline")):
        lines.append(esc(plain(te["headline"])))
    first = en if langs[0] == "en" else (te or en)
    point = key_point(first)
    if point:
        lines.append(f"📌 {esc(point)}")
    if langs == ["en", "te"] and with_te_points:
        te_point = key_point(te)
        if te_point:
            lines.append(f"📌 {esc(te_point)}")
    tags = hashtags(item.get("tags") or [])
    if tags:
        lines.append(tags)
    return "\n".join(lines)


def build_ca_post(edition_date: date, items: list[dict], *, lang: str = "both",
                  channel_username: Optional[str] = None, site: str = SITE,
                  stories: int = CA_POST_STORIES, total_cards: Optional[int] = None) -> list[dict]:
    """The evening post: the top stories, each with a headline, one key point and its
    exam tags, then a link to all of the day's stories on the website."""
    visible = sorted((i for i in items if not i.get("hidden")), key=lambda i: int(i.get("rank") or 0))
    if not visible:
        return []
    has_te = any(plain((i.get("te") or {}).get("headline")) for i in visible)
    langs = langs_for(lang, has_te)
    total = total_cards or len(visible)
    link = site_link(f"/current-affairs/{edition_date.isoformat()}", "ca_post", site)

    header = [f"📰 <b>Current Affairs · {esc(day_label(edition_date))}</b>"]
    if "te" in langs:
        header.append("<b>కరెంట్ అఫైర్స్</b>")
    footer = [f"👉 <a href=\"{esc(link)}\">All {total} stories with facts and MCQs</a>",
              "🧠 Quiz on these stories at 7 PM, right here."]
    if "te" in langs:
        footer.append("🧠 ఈ వార్తలపై క్విజ్ సాయంత్రం 7 గంటలకు ఇక్కడే.")

    def render(count: int, te_points: bool, use_langs: list[str]) -> str:
        blocks = [_story_block(n, item, use_langs, te_points) for n, item in enumerate(visible[:count], start=1)]
        head = header if "te" in use_langs else header[:1]
        foot = footer if "te" in use_langs else footer[:2]
        return "\n".join(head) + "\n\n" + "\n\n".join(blocks) + "\n\n" + "\n".join(foot)

    # Shrink until it fits one message: Telugu key points first, then Telugu
    # headlines, then fewer stories. Never cut a line in half.
    count = min(stories, len(visible))
    attempts = [(count, True, langs), (count, False, langs), (count, False, langs[:1])]
    attempts += [(n, False, langs[:1]) for n in range(count - 1, 0, -1)]
    body = ""
    for n, te_points, use_langs in attempts:
        body = render(n, te_points, use_langs)
        if visible_len(body) <= TEXT_BUDGET:
            break

    buttons = [[{"text": "📖 Read all stories", "url": link}]]
    share = share_link(channel_username)
    if share:
        buttons.append([{"text": "📤 Share with friends", "url": share}])
    return [text_step("post", body, buttons)]


# ── quiz polls ───────────────────────────────────────────────────────────────

def _fits_poll(question: str, options: list[str]) -> bool:
    return (0 < tg_len(question) <= POLL_QUESTION_LIMIT
            and len(options) == 4
            and all(0 < tg_len(o) <= POLL_OPTION_LIMIT for o in options))


def quiz_steps(ref: str, number: int, *, questions: dict[str, str], options: dict[str, list[str]],
               correct: int, explanations: dict[str, str], langs: list[str],
               source_line: str = "") -> list[dict]:
    """One quiz question as Telegram steps: a single poll when it fits, otherwise the
    whole question as a text message followed by a short poll. Never cuts a question."""
    langs = [l for l in langs if plain(questions.get(l)) and len(options.get(l) or []) == 4] or ["en"]
    q_parts = [plain(questions.get(l)) for l in langs]
    opts = {l: [plain(o) for o in options[l]] for l in langs}
    explanation = fit_explanation(explanations.get(langs[0]) or explanations.get("en") or "")
    snapshot = {"question": plain(questions.get("en") or q_parts[0]),
                "options": [plain(o) for o in (options.get("en") or opts[langs[0]])],
                "correct": correct}

    def poll(question: str, poll_options: list[str]) -> dict:
        step = {"type": "poll", "ref": ref, "question": question, "options": poll_options,
                "correct": correct, "snapshot": snapshot}
        if explanation:
            step["explanation"] = explanation
        return step

    # 1. Everything (every language) in one poll.
    source = f"\n({source_line})" if source_line else ""
    question = f"Q{number}. " + "\n".join(q_parts) + source
    # "12.44% / 12.44%" reads badly: an option that is the same in both languages shows once.
    combined = [" / ".join(dict.fromkeys(opts[l][i] for l in langs)) for i in range(4)]
    if _fits_poll(question, combined):
        return [poll(question, combined)]
    # 2. Too long for a poll: the full question as text, then a short poll for the answer.
    blocks = [f"❓ <b>Q{number}.</b>" + (f" <i>{esc(source_line)}</i>" if source_line else "")]
    for lang in langs:
        lines = [rich(questions.get(lang)), ""]
        lines += [f"{LETTERS[i]}) {esc(opts[lang][i])}" for i in range(4)]
        blocks.append("\n".join(lines))
    text = "\n\n".join(blocks)
    if visible_len(text) > TEXT_BUDGET and len(blocks) > 2:
        text = "\n\n".join(blocks[:2])          # first language only
    if visible_len(text) > TEXT_BUDGET:
        return []                               # can't be shown whole, so not at all
    short = f"Q{number} ⬆️ Choose the correct answer"
    if "te" in langs:
        short += " / సరైన సమాధానం ఎంచుకోండి"
    for candidate in (combined, opts[langs[0]]):
        labelled = [f"{LETTERS[i]}) {candidate[i]}" for i in range(4)]
        if _fits_poll(short, labelled):
            return [text_step(f"{ref}:text", text), poll(short, labelled)]
    return [text_step(f"{ref}:text", text), poll(short, list(LETTERS))]


def mcq_answer_index(answer: Any) -> Optional[int]:
    value = str(answer or "").strip().upper()[:1]
    return LETTERS.index(value) if value in LETTERS else None


def _option_list(options: Any) -> list[str]:
    if isinstance(options, dict):
        values = [options.get(letter) for letter in LETTERS]
    elif isinstance(options, list):
        values = list(options[:4])
    else:
        values = []
    values = [plain(v) for v in values]
    return values if len(values) == 4 and all(values) else []


def mcq_parts(mcq: dict) -> Optional[dict]:
    """A ca_mcqs row as quiz_steps arguments, or None when it can't be a fair poll."""
    correct = mcq_answer_index(mcq.get("answer"))
    en, te = mcq.get("en") or {}, mcq.get("te") or {}
    en_opts = _option_list(en.get("options"))
    if correct is None or not plain(en.get("question")) or not en_opts:
        return None
    parts = {"questions": {"en": en.get("question")}, "options": {"en": en_opts},
             "explanations": {"en": en.get("explanation") or ""}, "correct": correct}
    te_opts = _option_list(te.get("options"))
    if plain(te.get("question")) and te_opts:
        parts["questions"]["te"] = te["question"]
        parts["options"]["te"] = te_opts
        parts["explanations"]["te"] = te.get("explanation") or ""
    return parts


def build_ca_quiz(edition_date: date, mcqs: list[dict], *, lang: str = "both", site: str = SITE,
                  excluded: Iterable[str] = ()) -> list[dict]:
    """The evening quiz: a short intro, one quiz poll per MCQ, then a practice link."""
    skip = set(excluded)
    usable = []
    for mcq in sorted(mcqs, key=lambda m: int(m.get("rank") or 0)):
        ref = f"mcq:{mcq.get('id')}"
        parts = mcq_parts(mcq)
        if parts and ref not in skip:
            usable.append((ref, parts))
    if not usable:
        return []
    has_te = any("te" in p["questions"] for _, p in usable)
    langs = langs_for(lang, has_te)
    body: list[dict] = []
    for ref, parts in usable:
        body += quiz_steps(ref, len(poll_refs(body)) + 1, langs=langs, **parts)
    count = len(poll_refs(body))
    if not count:
        return []
    intro = [f"🧠 <b>Current Affairs Quiz · {esc(day_label(edition_date))}</b>",
             f"{count} questions on today's news. Pick an answer, then tap 💡 for the explanation."]
    if "te" in langs:
        intro.append(f"ఈరోజు వార్తలపై {count} ప్రశ్నలు. సమాధానం ఎంచుకోండి.")
    steps = [text_step("intro", "\n".join(intro))] + body
    link = site_link(f"/current-affairs/{edition_date.isoformat()}", "ca_quiz", site)
    steps.append(text_step("outro", f"📖 Read the stories behind these questions: <a href=\"{esc(link)}\">ParikshaGPT current affairs</a>",
                           [[{"text": "📖 Today's stories", "url": link}]]))
    return steps


_MATCH_MARK = "__MATCH__:"
_LABELLED_RE = re.compile(r"^\(?([A-Za-z]|[0-9]{1,2}|[ivxIVX]{1,4})[.)]\s")
_FORMULA_RE = re.compile(r"\$[^$\n]+\$")


def _labelled(items: list[Any], labels: Iterable[str]) -> list[str]:
    lines = []
    for label, entry in zip(labels, items):
        text = plain(entry).replace("\n", " ")
        lines.append(text if _LABELLED_RE.match(text) else f"{label}. {text}")
    return lines


def bank_question_text(raw: Any) -> Optional[str]:
    """A question-bank question as plain text, with match-the-following columns
    written out as List I / List II. None when it can't be shown as text (a diagram,
    a formula, or a match table that doesn't parse)."""
    text = str(raw or "")
    if "__DIAGRAM__" in text or _FORMULA_RE.search(text):
        return None
    if _MATCH_MARK not in text:
        return plain(text) or None
    stem, _, rest = text.partition(_MATCH_MARK)
    try:
        data, _ = json.JSONDecoder().raw_decode(rest.strip())
    except ValueError:
        return None
    col1, col2 = (data or {}).get("col1"), (data or {}).get("col2")
    if not (isinstance(col1, list) and isinstance(col2, list) and col1 and col2
            and len(col1) <= 8 and len(col2) <= 8 and all(plain(c) for c in col1 + col2)):
        return None
    lines = [plain(stem), "List I:"] + _labelled(col1, "ABCDEFGH")
    lines += ["List II:"] + _labelled(col2, [str(n) for n in range(1, 9)])
    return "\n".join(line for line in lines if line)


def short_explanation(text: Any) -> str:
    """The "why it's correct" part of a question-bank explanation, fitted to a poll."""
    value = str(text or "")
    marker = value.find("Why Correct")
    if marker >= 0:
        value = value[marker + len("Why Correct"):].lstrip("*: \t").split("\n", 1)[0]
    return fit_explanation(value)


def pyq_source(question: dict) -> str:
    name = plain(question.get("exam_name"))
    year = str(question.get("exam_year") or "").strip()
    if name and year and year not in name:
        return f"{name}, {year}"
    return name or year


def build_pyq_quiz(post_date: date, questions: list[dict], *, site: str = SITE,
                   excluded: Iterable[str] = ()) -> list[dict]:
    """The morning quiz: real past exam questions on the topics in yesterday's news,
    in English as they were asked."""
    skip = set(excluded)
    usable = [q for q in questions if f"pyq:{q.get('id')}" not in skip]
    body: list[dict] = []
    for q in usable:
        body += quiz_steps(
            f"pyq:{q['id']}", len(poll_refs(body)) + 1,
            questions={"en": q.get("question")}, options={"en": list(q.get("options") or [])},
            correct=int(q["correct"]), explanations={"en": q.get("explanation") or ""},
            langs=["en"], source_line=pyq_source(q),
        )
    if not poll_refs(body):
        return []
    steps = [text_step("intro", "\n".join([
        f"📝 <b>Past Exam Questions · {esc(day_label(post_date))}</b>",
        "Real questions from past exams, on the topics in yesterday's news. Were you ready for these?",
    ]))] + body
    link = site_link("/", "pyq_quiz", site)
    steps.append(text_step("outro", f"📚 Practise thousands more real TGPSC, APPSC and UPSC questions, free: <a href=\"{esc(link)}\">parikshagpt.in</a>",
                           [[{"text": "📚 Practise free", "url": link}]]))
    return steps


# ── weekly round-up (Sunday 6 PM) ────────────────────────────────────────────

def build_weekly(week_end: date, polls: list[dict], *, site: str = SITE, by_votes: bool = True) -> list[dict]:
    """The week's questions the channel found hardest, answers hidden behind a spoiler.

    Each poll: {question, options, correct, total_voters, correct_votes}."""
    if not polls:
        return []
    title = "This week's toughest questions" if by_votes else "This week's questions to revise"
    intro = f"🔁 <b>{title}</b>\n" + ("Most of you missed these. Can you get them now? Tap the grey box to see the answer."
                                      if by_votes else "Five questions from this week's quizzes. Tap the grey box to see the answer.")
    blocks = []
    for number, poll in enumerate(polls, start=1):
        options = list(poll.get("options") or [])
        correct = int(poll.get("correct") or 0)
        lines = [f"<b>{number}. {esc(plain(poll.get('question')))}</b>", ""]
        lines += [f"{LETTERS[i]}) {esc(plain(o))}" for i, o in enumerate(options[:4])]
        answer = f"{LETTERS[correct]}) {plain(options[correct])}" if correct < len(options) else LETTERS[correct]
        lines.append("")
        line = f"Answer: <tg-spoiler>{esc(answer)}</tg-spoiler>"
        total = int(poll.get("total_voters") or 0)
        if by_votes and total:
            right = round(100 * int(poll.get("correct_votes") or 0) / total)
            line += f" · {right}% got it right"
        lines.append(line)
        blocks.append("\n".join(lines))
    link = site_link("/", "weekly", site)
    outro = f"👉 Practise more real exam questions, free: <a href=\"{esc(link)}\">parikshagpt.in</a>"
    buttons = [[{"text": "📚 Practise free", "url": link}]]
    # Pack the questions into as few messages as fit.
    messages: list[str] = []
    current = intro
    for block in blocks:
        candidate = f"{current}\n\n{block}"
        if visible_len(candidate) > TEXT_BUDGET and current:
            messages.append(current)
            current = block
        else:
            current = candidate
    last = f"{current}\n\n{outro}"
    if visible_len(last) > TEXT_BUDGET:
        messages.append(current)
        last = outro
    messages.append(last)
    steps = [text_step(f"part{i}", body) for i, body in enumerate(messages[:-1], start=1)]
    steps.append(text_step("outro", messages[-1], buttons))
    return steps


# ── what the owner sees before approving ────────────────────────────────────

KIND_LABELS = {
    "ca_post": "Current affairs post",
    "ca_quiz": "Current affairs quiz",
    "pyq_quiz": "Past exam questions quiz",
    "weekly": "Weekly toughest questions",
}


def step_preview(step: dict) -> str:
    if step.get("type") == "poll":
        lines = ["🗳 <b>Quiz poll</b>", f"<b>{esc(step.get('question'))}</b>", ""]
        for i, option in enumerate(step.get("options") or []):
            mark = " ✅" if i == step.get("correct") else ""
            lines.append(f"• {esc(option)}{mark}")
        if step.get("explanation"):
            lines += ["", f"💡 {esc(step['explanation'])}"]
        return "\n".join(lines)
    if str(step.get("ref") or "").endswith(":text"):
        return ("📄 <i>Full question, sent as a message first because it is longer than a Telegram "
                "poll allows. The answer poll with ✅ and 💡 comes right after it.</i>\n\n" + (step.get("html") or ""))
    return step.get("html") or ""


def poll_refs(steps: list[dict]) -> list[str]:
    return [s["ref"] for s in steps if s.get("type") == "poll"]


def preview_messages(kind: str, scheduled_at: datetime, steps: list[dict], now: datetime) -> list[str]:
    """The preview for one post, split into messages that fit Telegram."""
    when = "as soon as you approve" if scheduled_at <= now else (
        f"at {time_label(scheduled_at)}" + ("" if scheduled_at.astimezone(IST).date() == now.astimezone(IST).date()
                                            else f" on {day_label(scheduled_at.astimezone(IST).date())}"))
    header = (f"👀 <b>PREVIEW · {esc(KIND_LABELS.get(kind, kind))}</b>\n"
              f"Goes to the channel {esc(when)}, only if you tap Approve.")
    divider = "\n\n— — —\n\n"
    messages: list[str] = []
    current = header
    for step in steps:
        part = step_preview(step)
        candidate = current + divider + part
        if visible_len(candidate) > TEXT_BUDGET:
            messages.append(current)
            current = part
        else:
            current = candidate
    messages.append(current)
    return messages
