"""Daily current affairs: the steps that turn the day's news into at most 10
exam-relevant cards (English + Telugu) and 5 MCQs.

The router (routers/current_affairs.py) keeps each day's progress in
ca_editions.state and calls `advance()` from scheduled requests. Each request
runs as many steps as fit in its time budget, so no single request comes close
to Cloud Run's 5-minute limit:

  collect    news feeds (official releases first) + Gemini with Google Search,
             one search per syllabus area, for the last ~25 hours
  select     Gemini Flash-Lite scores every item 0-10 against the board's real
             past current-affairs questions and the include/exclude rules,
             groups duplicates and keeps the best 14; article text is fetched
             as evidence
  write      Gemini Flash writes at most 10 cards and 5 MCQs from that evidence
             only; a code check drops any line whose numbers are not in the
             evidence
  verify     a separate Gemini call with Google Search confirms every line of
             every card; unconfirmed lines and cards are dropped, and a card
             needs an official source or two different sources
  translate  Telugu edition with the same facts; numbers must match exactly,
             otherwise that card shows in English on the Telugu page

All the step functions are pure (state in, state out) and take the Gemini and
HTTP calls as arguments, so tests run without network access.
"""
from __future__ import annotations

import html
import json
import re
import time
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from datetime import date, datetime, time as dtime, timedelta
from email.utils import parsedate_to_datetime
from typing import Any, Callable, Optional
from urllib.parse import urlparse
from zoneinfo import ZoneInfo
import xml.etree.ElementTree as ET

IST = ZoneInfo("Asia/Kolkata")
MAX_CARDS = 10
MAX_MCQS = 5
MIN_CARDS_TO_PUBLISH = 3
PUBLISH_HOUR_IST = 18
SHORTLIST_SIZE = 14
MAX_CANDIDATES = 260
EVIDENCE_CHARS = 4000

STAGES = ("collect", "select", "write", "verify", "translate", "done")

TAG_ORDER = ("UPSC", "APPSC", "TGPSC", "Police")

# key -> (English label, Telugu label). The frontend has matching icons and colours.
CATEGORIES: dict[str, tuple[str, str]] = {
    "andhra-pradesh": ("Andhra Pradesh", "ఆంధ్రప్రదేశ్"),
    "telangana": ("Telangana", "తెలంగాణ"),
    "national": ("National", "జాతీయం"),
    "polity": ("Polity & Governance", "రాజ్యాంగం & పాలన"),
    "schemes": ("Schemes", "పథకాలు"),
    "economy": ("Economy & Banking", "ఆర్థిక వ్యవస్థ & బ్యాంకింగ్"),
    "international": ("International", "అంతర్జాతీయం"),
    "science": ("Science & Tech", "సైన్స్ & టెక్నాలజీ"),
    "environment": ("Environment", "పర్యావరణం"),
    "defence": ("Defence", "రక్షణ"),
    "awards": ("Awards & People", "అవార్డులు & వ్యక్తులు"),
    "sports": ("Sports", "క్రీడలు"),
    "reports": ("Reports & Indices", "నివేదికలు & సూచీలు"),
    "days": ("Important Days", "ముఖ్య దినోత్సవాలు"),
}

# (source name, URL, kind). "official" items count as confirmed by themselves;
# "news" items need a second source. A feed that fails is skipped for the day.
DEFAULT_FEEDS: list[tuple[str, str, str]] = [
    ("PIB", "https://www.pib.gov.in/RssMain.aspx?ModId=6&Lang=1&Regid=3", "official"),
    ("RBI", "https://www.rbi.org.in/pressreleases_rss.xml", "official"),
    ("The Hindu National", "https://www.thehindu.com/news/national/feeder/default.rss", "news"),
    ("The Hindu Andhra Pradesh", "https://www.thehindu.com/news/national/andhra-pradesh/feeder/default.rss", "news"),
    ("The Hindu Telangana", "https://www.thehindu.com/news/national/telangana/feeder/default.rss", "news"),
    ("The Hindu International", "https://www.thehindu.com/news/international/feeder/default.rss", "news"),
    ("The Hindu Business", "https://www.thehindu.com/business/feeder/default.rss", "news"),
    ("The Hindu Sci-Tech", "https://www.thehindu.com/sci-tech/feeder/default.rss", "news"),
    ("Indian Express India", "https://indianexpress.com/section/india/feed/", "news"),
    ("Google News AP", "https://news.google.com/rss/search?q=Andhra+Pradesh+government+when:1d&hl=en-IN&gl=IN&ceid=IN:en", "news"),
    ("Google News Telangana", "https://news.google.com/rss/search?q=Telangana+government+when:1d&hl=en-IN&gl=IN&ceid=IN:en", "news"),
    ("Google News Cabinet", "https://news.google.com/rss/search?q=Union+Cabinet+approves+when:1d&hl=en-IN&gl=IN&ceid=IN:en", "news"),
]

# One Google-Search-grounded question per syllabus area.
SEARCH_TOPICS: list[str] = [
    "Andhra Pradesh state government: new schemes, Cabinet decisions, projects, MoUs, budget, appointments, places in news",
    "Telangana state government: new schemes, Cabinet decisions, projects, MoUs, budget, appointments, places in news",
    "Government of India: Union Cabinet decisions, new schemes and missions, bills and acts, important Supreme Court judgments, constitutional bodies",
    "Indian economy and banking: RBI decisions, GDP, inflation, GST, trade data, budgets, financial inclusion, India's rank in global indices",
    "International relations involving India: summits, treaties, bilateral agreements, groupings such as BRICS, G20, QUAD, SCO, ASEAN",
    "Science, technology, defence and environment in India: ISRO and DRDO missions, tests, health, Ramsar or UNESCO sites, protected areas, species in news",
    "Awards, major appointments to national posts, national-level sports results, and important days with their themes, relevant to India",
]

OFFICIAL_SUFFIXES = (".gov.in", ".nic.in")
OFFICIAL_DOMAINS = {"pib.gov.in", "rbi.org.in", "isro.gov.in", "mea.gov.in", "sebi.gov.in", "prsindia.org", "un.org", "who.int"}

FORBIDDEN_PHRASES = ("http", "www.", "according to", "source:", "reported by", "sources said")

RULES = """WHAT THE EXAMS REWARD
- APPSC (Andhra Pradesh): AP schemes, AP economy and budget, AP projects/ports/places, AP culture; national items on the state syllabus.
- TGPSC (Telangana, formerly TSPSC): Telangana schemes, projects, rivers, Hyderabad, culture; national items on the state syllabus.
- UPSC: national policy, polity, economy, environment and species, science and tech, international relations, security.
- Police: basic national and state facts (schemes, appointments, awards, sports, important days).

INCLUDE: schemes, missions, policies, bills, acts, Cabinet decisions; constitutional and statutory bodies and appointments to them; judgments with policy impact; RBI decisions, GDP/inflation/GST/trade numbers, India's rank in indices (and who publishes them); summits, treaties, groupings, bilateral agreements with India; ISRO/DRDO missions, new technology, health; protected areas, Ramsar/UNESCO sites, species, climate agreements; awards, national appointments, national sports results, important days and themes; AP and Telangana schemes, projects, budgets, MoUs, firsts and records.
EXCLUDE: crime and accidents (unless they change a law or institution), political statements, party matters, opinions, speculation, celebrity gossip, market moves, routine weather, hyper-local civic news, anything not clearly verifiable.
Neutral tone: state who decided what, when, under which provision. No praise or blame.

TAGS: AP-only item -> ["APPSC"]; Telangana-only -> ["TGPSC"]; both states -> ["APPSC","TGPSC"]; add "UPSC" for national significance; national/international basics (schemes, RBI, treaties, awards, ISRO, Ramsar, days) -> ["UPSC","APPSC","TGPSC"], add "Police" for simple one-line facts (appointments, awards, sports, days, schemes). Deep analytical items stay ["UPSC"].
"""


# ── small helpers ────────────────────────────────────────────────────────────

def now_ist() -> datetime:
    return datetime.now(IST)


def edition_date_for(now: datetime) -> date:
    return now.astimezone(IST).date()


def publish_at_for(day: date) -> datetime:
    return datetime.combine(day, dtime(PUBLISH_HOUR_IST, 0), tzinfo=IST)


def news_window(day: date) -> tuple[datetime, datetime]:
    """Previous day 5 PM to this day 6 PM, IST: a little overlap so nothing falls between editions."""
    end = datetime.combine(day, dtime(18, 0), tzinfo=IST)
    return end - timedelta(hours=25), end


def domain_of(url_or_name: str) -> str:
    raw = (url_or_name or "").strip().lower()
    if not raw:
        return ""
    if "://" in raw:
        raw = urlparse(raw).netloc
    raw = raw.split("/")[0].split(":")[0]
    return raw[4:] if raw.startswith("www.") else raw


def is_official(domain: str) -> bool:
    d = domain_of(domain)
    return bool(d) and (d in OFFICIAL_DOMAINS or d.endswith(OFFICIAL_SUFFIXES))


def clean_text(value: Any, limit: int = 600) -> str:
    text = html.unescape(str(value or ""))
    text = re.sub(r"<[^>]+>", " ", text)
    text = re.sub(r"\s+", " ", text).strip()
    return text[:limit]


def norm_title(title: str) -> str:
    return re.sub(r"[^a-z0-9 ]", "", (title or "").lower()).strip()[:120]


def extract_json(text: str) -> Any:
    """Parse the first JSON object or array in a model reply (fenced or bare)."""
    if not text:
        raise ValueError("empty model reply")
    fenced = re.search(r"```(?:json)?\s*(.*?)```", text, re.S)
    body = fenced.group(1) if fenced else text
    body = body.strip()
    try:
        return json.loads(body)
    except json.JSONDecodeError:
        pass
    starts = [i for i in (body.find("{"), body.find("[")) if i >= 0]
    if not starts:
        raise ValueError("no JSON in model reply")
    start = min(starts)
    closer = "}" if body[start] == "{" else "]"
    end = body.rfind(closer)
    if end <= start:
        raise ValueError("unterminated JSON in model reply")
    return json.loads(body[start:end + 1])


_NUM_RE = re.compile(r"\d[\d,]*(?:\.\d+)?")


def numbers_in(text: str) -> set[str]:
    """Numbers worth checking: two or more digits, or a decimal. Commas removed."""
    found = set()
    for raw in _NUM_RE.findall(text or ""):
        value = raw.replace(",", "").rstrip(".")
        if not value:
            continue
        if "." in value or len(value) >= 2:
            found.add(value)
    return found


def unsupported_numbers(text: str, evidence: str) -> set[str]:
    have = numbers_in(evidence)
    return {n for n in numbers_in(text) if n not in have}


def has_forbidden(text: str) -> bool:
    low = (text or "").lower()
    return any(p in low for p in FORBIDDEN_PHRASES)


def strip_markup(text: str) -> str:
    return (text or "").replace("**", "")


def order_tags(tags: Any) -> list[str]:
    given = {str(t).strip() for t in (tags or []) if str(t).strip()}
    given = {"TGPSC" if t.upper() in ("TSPSC", "TGPSC") else t for t in given}
    cleaned = [t for t in TAG_ORDER if t in given or t.upper() in {g.upper() for g in given}]
    return cleaned


# ── model and network calls (injected) ───────────────────────────────────────

@dataclass
class LLMResult:
    text: str
    domains: list[str] = field(default_factory=list)


LLM = Callable[..., LLMResult]
HttpGet = Callable[[str, float], Optional[str]]


def gemini_call(prompt: str, *, model: str, grounded: bool = False, json_mode: bool = False,
                temperature: float = 0.2, max_tokens: int = 8192, thinking: Optional[int] = None) -> LLMResult:
    """One Gemini call on Vertex AI, with up to 3 tries."""
    from google.genai import types
    from ai_models import get_genai_client

    config: dict[str, Any] = {"temperature": temperature, "max_output_tokens": max_tokens}
    if grounded:
        config["tools"] = [types.Tool(google_search=types.GoogleSearch())]
    elif json_mode:
        config["response_mime_type"] = "application/json"
    if thinking is not None:
        config["thinking_config"] = types.ThinkingConfig(thinking_budget=thinking)

    last: Optional[Exception] = None
    for attempt in range(3):
        try:
            resp = get_genai_client().models.generate_content(
                model=model, contents=prompt, config=types.GenerateContentConfig(**config),
            )
            domains: list[str] = []
            for cand in getattr(resp, "candidates", None) or []:
                meta = getattr(cand, "grounding_metadata", None)
                for chunk in getattr(meta, "grounding_chunks", None) or []:
                    web = getattr(chunk, "web", None)
                    name = domain_of(getattr(web, "title", "") or getattr(web, "domain", "") or "")
                    if name and name not in domains:
                        domains.append(name)
            return LLMResult(text=resp.text or "", domains=domains)
        except Exception as exc:  # retry transient model errors
            last = exc
            time.sleep(2 + attempt * 3)
    raise RuntimeError(f"Gemini call failed: {last}")


def http_get(url: str, timeout: float = 10.0) -> Optional[str]:
    import httpx

    try:
        resp = httpx.get(
            url, timeout=timeout, follow_redirects=True,
            headers={"User-Agent": "Mozilla/5.0 (compatible; ParikshaGPT-CA/1.0)"},
        )
        if resp.status_code != 200:
            return None
        return resp.text
    except Exception:
        return None


# ── step 1: collect ──────────────────────────────────────────────────────────

def _parse_date(value: str) -> Optional[datetime]:
    value = (value or "").strip()
    if not value:
        return None
    try:
        parsed = parsedate_to_datetime(value)
    except (TypeError, ValueError):
        try:
            parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
        except ValueError:
            return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=IST)
    return parsed


def parse_feed(xml_text: str, source: str, kind: str) -> list[dict]:
    """Items from an RSS or Atom feed: title, summary, url, source, kind, published (ISO or '')."""
    try:
        root = ET.fromstring(xml_text.encode("utf-8") if isinstance(xml_text, str) else xml_text)
    except ET.ParseError:
        return []
    items = []
    for node in root.iter():
        tag = node.tag.rsplit("}", 1)[-1]
        if tag not in ("item", "entry"):
            continue
        fields: dict[str, str] = {}
        for child in node:
            name = child.tag.rsplit("}", 1)[-1]
            if name == "link" and child.get("href"):
                fields.setdefault("link", child.get("href") or "")
            elif child.text:
                fields.setdefault(name, child.text)
        title = clean_text(fields.get("title"), 220)
        if not title:
            continue
        published = _parse_date(fields.get("pubDate") or fields.get("published") or fields.get("updated") or "")
        items.append({
            "title": title,
            "summary": clean_text(fields.get("description") or fields.get("summary") or "", 600),
            "url": (fields.get("link") or "").strip(),
            "source": source,
            "kind": kind,
            "published": published.isoformat() if published else "",
        })
    return items


def collect_feed_items(feeds: list[tuple[str, str, str]], day: date, get: HttpGet) -> tuple[list[dict], dict]:
    start, end = news_window(day)
    report: dict[str, int] = {}

    def one(feed: tuple[str, str, str]) -> list[dict]:
        name, url, kind = feed
        body = get(url, 12.0)
        rows = parse_feed(body, name, kind) if body else []
        kept = []
        for row in rows:
            when = _parse_date(row["published"]) if row["published"] else None
            if when is not None and not (start <= when <= end):
                continue
            kept.append(row)
        report[name] = len(kept)
        return kept

    with ThreadPoolExecutor(max_workers=6) as pool:
        batches = list(pool.map(one, feeds))
    return [row for batch in batches for row in batch], report


def search_prompt(topic: str, day: date) -> str:
    start, end = news_window(day)
    return f"""You are collecting current affairs for Indian competitive exam aspirants (APPSC, TGPSC, UPSC).
Use Google Search. Find news from {start:%d %B %Y} evening to {end:%d %B %Y} (India time) about:
{topic}

{RULES}
Return ONLY a JSON object, no other text:
{{"items": [{{"headline": "...", "facts": ["one exact fact with names, numbers, dates", "..."], "sources": ["website domain", "..."], "date": "YYYY-MM-DD"}}]}}
Up to 6 items, only things that actually happened in that window, only facts stated in the search results. If nothing qualifies, return {{"items": []}}."""


def collect_search_items(day: date, llm: LLM, model: str) -> tuple[list[dict], dict]:
    report: dict[str, int] = {}

    def one(index_topic: tuple[int, str]) -> list[dict]:
        index, topic = index_topic
        try:
            res = llm(search_prompt(topic, day), model=model, grounded=True, temperature=0.1)
            data = extract_json(res.text)
        except Exception:
            report[f"search{index}"] = -1
            return []
        real = {domain_of(d) for d in res.domains}
        rows = []
        for item in (data.get("items") if isinstance(data, dict) else []) or []:
            if not isinstance(item, dict):
                continue
            title = clean_text(item.get("headline"), 220)
            facts = [clean_text(f, 300) for f in (item.get("facts") or []) if clean_text(f, 300)]
            if not title or not facts:
                continue
            claimed = [domain_of(s) for s in (item.get("sources") or []) if domain_of(str(s))]
            # Only count a source the search actually returned.
            confirmed = [d for d in claimed if d in real] if real else []
            rows.append({
                "title": title,
                "summary": " ".join(facts)[:900],
                "url": "",
                "source": ", ".join(confirmed) or "search",
                "domains": confirmed,
                "kind": "official" if any(is_official(d) for d in confirmed) else "search",
                "published": "",
            })
        report[f"search{index}"] = len(rows)
        return rows

    with ThreadPoolExecutor(max_workers=7) as pool:
        batches = list(pool.map(one, list(enumerate(SEARCH_TOPICS, 1))))
    return [row for batch in batches for row in batch], report


def merge_candidates(rows: list[dict]) -> list[dict]:
    """Drop exact duplicate titles, give every candidate an id, official items first."""
    seen: set[str] = set()
    merged = []
    for row in sorted(rows, key=lambda r: 0 if r.get("kind") == "official" else 1):
        key = norm_title(row["title"])
        if not key or key in seen:
            continue
        seen.add(key)
        domains = list(row.get("domains") or [])
        if row.get("url"):
            d = domain_of(row["url"])
            if d and d != "news.google.com" and d not in domains:
                domains.append(d)
        merged.append({**row, "domains": domains})
        if len(merged) >= MAX_CANDIDATES:
            break
    for i, row in enumerate(merged, 1):
        row["id"] = f"c{i}"
    return merged


def step_collect(state: dict, day: date, *, llm: LLM, get: HttpGet, feeds=None, search_model: str) -> dict:
    feed_rows, feed_report = collect_feed_items(feeds or DEFAULT_FEEDS, day, get)
    search_rows, search_report = collect_search_items(day, llm, search_model)
    candidates = merge_candidates(feed_rows + search_rows)
    if len(candidates) < 5:
        raise RuntimeError(f"only {len(candidates)} news items found")
    return {**state, "candidates": candidates, "collect_report": {**feed_report, **search_report}}


# ── step 2: select ───────────────────────────────────────────────────────────

def select_prompt(candidates: list[dict], profile: dict, recent_headlines: list[str]) -> str:
    lines = []
    for c in candidates:
        lines.append(json.dumps({
            "id": c["id"], "title": c["title"], "summary": c.get("summary", "")[:280], "source": c.get("source", ""),
        }, ensure_ascii=False))
    mix = ", ".join(f"{k}: {v}" for k, v in (profile.get("mix") or {}).items())
    examples = "\n".join(f"- {q}" for q in (profile.get("examples") or [])[:20])
    recent = "\n".join(f"- {h}" for h in recent_headlines[:60]) or "- (none)"
    cats = ", ".join(CATEGORIES)
    return f"""You choose today's current affairs for APPSC, TGPSC and UPSC aspirants. Be strict: only items likely to be asked.

{RULES}
How often each area appeared in real APPSC/TSPSC/Police current-affairs questions: {mix}
Real past questions (this is the level and type of fact that gets asked):
{examples}

Already covered in the last 7 days (skip unless there is a genuinely new development):
{recent}

Score every candidate 0-10 for exam likelihood: direct-question potential (scheme, appointment, treaty, index rank, first/record), link to a static syllabus topic, AP/Telangana relevance, new today. Group candidates that are the same story.
Return ONLY JSON:
{{"picks": [{{"ids": ["c3", "c17"], "score": 9, "category": one of [{cats}], "tags": ["UPSC","APPSC","TGPSC","Police"], "why": "short reason"}}]}}
At most {SHORTLIST_SIZE} picks, only score 6 or more, best first. Aim for a balanced day: AP and Telangana items when they exist, national, international, economy, science/environment, and one or two quick facts (awards, appointments, sports, days).

Candidates:
""" + "\n".join(lines)


def article_text(url: str, get: HttpGet) -> str:
    if not url or "news.google.com" in url:
        return ""
    body = get(url, 10.0)
    if not body:
        return ""
    try:
        from bs4 import BeautifulSoup

        soup = BeautifulSoup(body, "html.parser")
        paras = [p.get_text(" ", strip=True) for p in soup.find_all("p")]
    except Exception:
        paras = re.findall(r"<p[^>]*>(.*?)</p>", body, re.S)
    text = clean_text(" ".join(p for p in paras if len(p) > 40), EVIDENCE_CHARS)
    return text


def step_select(state: dict, *, llm: LLM, get: HttpGet, profile: dict, recent_headlines: list[str], model: str) -> dict:
    candidates = state.get("candidates") or []
    by_id = {c["id"]: c for c in candidates}
    res = llm(select_prompt(candidates, profile, recent_headlines), model=model, json_mode=True, temperature=0.1, thinking=0)
    data = extract_json(res.text)
    picks = []
    used: set[str] = set()
    for raw in (data.get("picks") if isinstance(data, dict) else []) or []:
        if not isinstance(raw, dict):
            continue
        ids = [i for i in (raw.get("ids") or []) if i in by_id and i not in used]
        try:
            score = float(raw.get("score") or 0)
        except (TypeError, ValueError):
            score = 0
        category = str(raw.get("category") or "").strip().lower()
        if not ids or score < 6 or category not in CATEGORIES:
            continue
        used.update(ids)
        members = [by_id[i] for i in ids]
        domains: list[str] = []
        for m in members:
            for d in m.get("domains") or []:
                if d and d not in domains:
                    domains.append(d)
        picks.append({
            "ids": ids,
            "score": score,
            "category": category,
            "tags": order_tags(raw.get("tags")) or ["UPSC"],
            "members": members,
            "domains": domains,
        })
        if len(picks) >= SHORTLIST_SIZE:
            break
    if len(picks) < MIN_CARDS_TO_PUBLISH:
        raise RuntimeError(f"only {len(picks)} exam-relevant items")

    def evidence_for(pick: dict) -> str:
        parts = [f"{m['title']}. {m.get('summary', '')}" for m in pick["members"]]
        fetched = 0
        for m in pick["members"]:
            if fetched >= 2:
                break
            text = article_text(m.get("url", ""), get)
            if text:
                parts.append(text)
                fetched += 1
        return clean_text(" \n".join(parts), EVIDENCE_CHARS * 2)

    with ThreadPoolExecutor(max_workers=6) as pool:
        evidences = list(pool.map(evidence_for, picks))
    shortlisted = []
    for i, (pick, evidence) in enumerate(zip(picks, evidences), 1):
        shortlisted.append({
            "pid": f"p{i}",
            "score": pick["score"],
            "category": pick["category"],
            "tags": pick["tags"],
            "title": pick["members"][0]["title"],
            "domains": pick["domains"],
            "official": any(m.get("kind") == "official" for m in pick["members"]) or any(is_official(d) for d in pick["domains"]),
            "urls": [m["url"] for m in pick["members"] if m.get("url")][:4],
            "evidence": evidence,
        })
    return {**state, "picks": shortlisted}


# ── step 3: write ────────────────────────────────────────────────────────────

def write_prompt(picks: list[dict]) -> str:
    blocks = []
    for p in picks:
        blocks.append(
            f"### {p['pid']} | category: {p['category']} | tags: {', '.join(p['tags'])}\n{p['evidence'][:EVIDENCE_CHARS]}"
        )
    cats = ", ".join(CATEGORIES)
    return f"""Write today's current affairs cards for APPSC, TGPSC and UPSC aspirants. Use ONLY facts in the evidence below. Never add a fact, number, name or date from memory.

Pick the best items (at most {MAX_CARDS}; fewer is fine on a slow day) and write one card each:
- headline: plain, factual, at most 90 characters
- summary: one sentence (at most 28 words) saying what happened
- facts: 2 to 4 bullets, one fact each, at most 25 words each. Wrap the 1-2 words to memorise in **double asterisks**.
- key_fact: the single number, date, rank or name to remember, as {{"label": "short label", "value": "short value"}}, e.g. {{"label": "Outlay", "value": "₹1,500 crore"}}. Omit it if there is none.
- exam_angle: one line (at most 25 words) on how it can be asked and what to remember. Name the syllabus hook. Never write "important for exams".
- static_link: optional, one line connecting it to a static syllabus fact (e.g. an Article, the body that publishes an index, where a place is). Must be a fact from the evidence or a basic, certain textbook fact.
- category: one of [{cats}]; tags: from the pick, adjust only if clearly wrong.
Copy every number exactly as written in the evidence (same digits and units). Write in your own words: no outlet names, no "according to", no links. Neutral tone.

Then write {MAX_MCQS} MCQs from the cards: four plausible options A-D, one correct answer, a one-line explanation, and the card's pid.

Return ONLY JSON:
{{"cards": [{{"pid": "p1", "category": "...", "tags": ["..."], "headline": "...", "summary": "...", "facts": ["..."], "key_fact": {{"label": "...", "value": "..."}}, "exam_angle": "...", "static_link": "..."}}],
 "mcqs": [{{"pid": "p1", "question": "...", "options": {{"A": "...", "B": "...", "C": "...", "D": "..."}}, "answer": "A", "explanation": "..."}}]}}

Evidence:
""" + "\n\n".join(blocks)


def _card_from_raw(raw: dict, pick: dict) -> Optional[dict]:
    evidence = pick["evidence"]
    headline = clean_text(raw.get("headline"), 110)
    summary = clean_text(raw.get("summary"), 260)
    if not headline or not summary:
        return None
    if unsupported_numbers(headline + " " + summary, evidence):
        return None
    facts = []
    for f in raw.get("facts") or []:
        text = clean_text(f, 260)
        if text and not unsupported_numbers(text, evidence) and not has_forbidden(text):
            facts.append(text)
    facts = facts[:4]
    if len(facts) < 2:
        return None
    key_fact = None
    kf = raw.get("key_fact")
    if isinstance(kf, dict):
        label, value = clean_text(kf.get("label"), 40), clean_text(kf.get("value"), 60)
        if label and value and not unsupported_numbers(value, evidence):
            key_fact = {"label": label, "value": value}
    exam_angle = clean_text(raw.get("exam_angle"), 220)
    static_link = clean_text(raw.get("static_link"), 220)
    if static_link and unsupported_numbers(static_link, evidence):
        static_link = ""
    for text in (headline, summary, exam_angle, static_link):
        if has_forbidden(text):
            return None
    category = str(raw.get("category") or pick["category"]).strip().lower()
    return {
        "pid": pick["pid"],
        "category": category if category in CATEGORIES else pick["category"],
        "tags": order_tags(raw.get("tags")) or pick["tags"],
        "headline": strip_markup(headline),
        "summary": summary,
        "facts": facts,
        "key_fact": key_fact,
        "exam_angle": strip_markup(exam_angle),
        "static_link": strip_markup(static_link),
    }


def _mcq_from_raw(raw: dict, card: dict, evidence: str) -> Optional[dict]:
    question = clean_text(raw.get("question"), 300)
    options = raw.get("options") or {}
    if not isinstance(options, dict):
        return None
    opts = {k: clean_text(options.get(k), 160) for k in "ABCD"}
    answer = str(raw.get("answer") or "").strip().upper()[:1]
    if not question or not all(opts.values()) or answer not in opts:
        return None
    if len({v.lower() for v in opts.values()}) < 4:
        return None
    if unsupported_numbers(question + " " + opts[answer], evidence):
        return None
    return {
        "pid": card["pid"],
        "question": strip_markup(question),
        "options": {k: strip_markup(v) for k, v in opts.items()},
        "answer": answer,
        "explanation": strip_markup(clean_text(raw.get("explanation"), 260)),
    }


def step_write(state: dict, *, llm: LLM, model: str) -> dict:
    picks = state.get("picks") or []
    by_pid = {p["pid"]: p for p in picks}
    res = llm(write_prompt(picks), model=model, json_mode=True, temperature=0.3, max_tokens=16384)
    data = extract_json(res.text)
    cards: list[dict] = []
    for raw in (data.get("cards") if isinstance(data, dict) else []) or []:
        pick = by_pid.get(str(raw.get("pid") or "")) if isinstance(raw, dict) else None
        if not pick or any(c["pid"] == pick["pid"] for c in cards):
            continue
        card = _card_from_raw(raw, pick)
        if card:
            cards.append(card)
        if len(cards) >= MAX_CARDS:
            break
    by_card = {c["pid"]: c for c in cards}
    mcqs: list[dict] = []
    for raw in (data.get("mcqs") if isinstance(data, dict) else []) or []:
        if not isinstance(raw, dict):
            continue
        card = by_card.get(str(raw.get("pid") or ""))
        if not card:
            continue
        mcq = _mcq_from_raw(raw, card, by_pid[card["pid"]]["evidence"])
        if mcq:
            mcqs.append(mcq)
        if len(mcqs) >= MAX_MCQS:
            break
    if len(cards) < MIN_CARDS_TO_PUBLISH:
        raise RuntimeError(f"only {len(cards)} cards passed the evidence check")
    return {**state, "cards": cards, "mcqs": mcqs, "written_count": len(cards)}


# ── step 4: verify ───────────────────────────────────────────────────────────

def verify_prompt(card: dict, day: date) -> str:
    lines = [f"H: {card['headline']}", f"S: {card['summary']}"]
    lines += [f"F{i}: {strip_markup(f)}" for i, f in enumerate(card["facts"], 1)]
    if card.get("key_fact"):
        lines.append(f"K: {card['key_fact']['label']}: {card['key_fact']['value']}")
    if card.get("static_link"):
        lines.append(f"L: {card['static_link']}")
    return f"""Fact-check these statements for an exam current-affairs page dated {day:%d %B %Y}. Use Google Search.
For each line say "confirmed" only if reliable search results state it exactly (names, numbers, dates, ranks, ministries). Say "wrong" if results contradict it, "unsure" otherwise. Also say whether the event is recent (within the last few days of that date).
{chr(10).join(lines)}
Return ONLY JSON: {{"recent": true, "verdicts": {{"H": "confirmed", "S": "confirmed", "F1": "confirmed", "K": "confirmed", "L": "confirmed"}}}}"""


def apply_verdicts(card: dict, verdict: dict, checker_domains: list[str], pick: dict) -> Optional[dict]:
    """Keep only confirmed lines; None when the card no longer stands."""
    v = verdict.get("verdicts") if isinstance(verdict, dict) else None
    if not isinstance(v, dict) or verdict.get("recent") is False:
        return None
    ok = lambda key: str(v.get(key, "")).strip().lower() == "confirmed"  # noqa: E731
    if not ok("H") or not ok("S"):
        return None
    facts = [f for i, f in enumerate(card["facts"], 1) if ok(f"F{i}")]
    if len(facts) < 2:
        return None
    sources = {domain_of(d) for d in (pick.get("domains") or []) + list(checker_domains or []) if domain_of(d)}
    if not (pick.get("official") or any(is_official(d) for d in sources) or len(sources) >= 2):
        return None
    return {
        **card,
        "facts": facts,
        "key_fact": card.get("key_fact") if card.get("key_fact") and ok("K") else None,
        "static_link": card.get("static_link") if card.get("static_link") and ok("L") else "",
        "sources": sorted(sources)[:8],
    }


def step_verify(state: dict, day: date, *, llm: LLM, model: str) -> dict:
    picks = {p["pid"]: p for p in state.get("picks") or []}
    cards = state.get("cards") or []

    def check(card: dict) -> Optional[dict]:
        try:
            res = llm(verify_prompt(card, day), model=model, grounded=True, temperature=0.0)
            return apply_verdicts(card, extract_json(res.text), res.domains, picks[card["pid"]])
        except Exception:
            return None

    with ThreadPoolExecutor(max_workers=5) as pool:
        checked = [c for c in pool.map(check, cards) if c]
    if len(checked) < MIN_CARDS_TO_PUBLISH:
        raise RuntimeError(f"only {len(checked)} cards confirmed by the fact check")
    for rank, card in enumerate(checked, 1):
        card["rank"] = rank
    rank_of = {c["pid"]: c["rank"] for c in checked}
    text_of = {
        c["pid"]: " ".join([c["headline"], c["summary"], *c["facts"], (c.get("key_fact") or {}).get("value", "")])
        for c in checked
    }
    mcqs = []
    for m in state.get("mcqs") or []:
        if m["pid"] not in rank_of:
            continue
        # The correct option must agree with a confirmed line of its card.
        if unsupported_numbers(m["options"][m["answer"]], text_of[m["pid"]] + " " + picks[m["pid"]]["evidence"]):
            continue
        mcqs.append({**m, "item_rank": rank_of[m["pid"]]})
    for rank, m in enumerate(mcqs[:MAX_MCQS], 1):
        m["rank"] = rank
    return {**state, "cards": checked, "mcqs": mcqs[:MAX_MCQS]}


# ── step 5: translate ────────────────────────────────────────────────────────

TELUGU_RULES = """Write natural Telugu the way a good Telugu exam-prep teacher explains it, not a word-for-word translation.
- Keep in English: exam tags, acronyms (RBI, ISRO, GST, GDP, MoU), Article numbers. Transliterate names of people, places and schemes into Telugu (keep an official English scheme name if that is how aspirants know it).
- Numbers: same Arabic digits exactly as in English. Units in Telugu words (కోట్లు, లక్షలు, కి.మీ.). Dates like "5 అక్టోబర్ 2026".
- Short sentences, same **bold** words as the English.
- Terms: repo rate = రెపో రేటు, inflation = ద్రవ్యోల్బణం, Union Cabinet = కేంద్ర కేబినెట్, Supreme Court = సుప్రీంకోర్టు, bill/act = బిల్లు/చట్టం, scheme = పథకం, ministry = మంత్రిత్వ శాఖ, report/index = నివేదిక/సూచీ, summit = సదస్సు, treaty = ఒప్పందం, satellite = ఉపగ్రహం."""


def translate_prompt(cards: list[dict], mcqs: list[dict]) -> str:
    payload = {
        "cards": [
            {k: c.get(k) for k in ("rank", "headline", "summary", "facts", "key_fact", "exam_angle", "static_link")}
            for c in cards
        ],
        "mcqs": [{k: m.get(k) for k in ("rank", "question", "options", "explanation")} for m in mcqs],
    }
    return f"""Translate this current-affairs page into Telugu.
{TELUGU_RULES}
Keep the same JSON shape and the same "rank" values. Return ONLY JSON.

{json.dumps(payload, ensure_ascii=False)}"""


def _same_numbers(en_text: str, te_text: str) -> bool:
    return numbers_in(en_text) == numbers_in(te_text)


def _card_text(card: dict) -> str:
    kf = card.get("key_fact") or {}
    return " ".join([
        card.get("headline", ""), card.get("summary", ""), *(card.get("facts") or []),
        kf.get("label", ""), kf.get("value", ""), card.get("exam_angle", ""), card.get("static_link", ""),
    ])


def _mcq_text(m: dict) -> str:
    return " ".join([m.get("question", ""), *(m.get("options") or {}).values(), m.get("explanation", "")])


def step_translate(state: dict, *, llm: LLM, model: str) -> dict:
    cards = state.get("cards") or []
    mcqs = state.get("mcqs") or []
    te_cards: dict[int, dict] = {}
    te_mcqs: dict[int, dict] = {}
    try:
        res = llm(translate_prompt(cards, mcqs), model=model, json_mode=True, temperature=0.2, max_tokens=16384, thinking=0)
        data = extract_json(res.text)
    except Exception:
        data = {}
    en_cards = {c["rank"]: c for c in cards}
    for raw in (data.get("cards") if isinstance(data, dict) else []) or []:
        if not isinstance(raw, dict) or raw.get("rank") not in en_cards:
            continue
        en = en_cards[raw["rank"]]
        kf = raw.get("key_fact") if en.get("key_fact") else None
        te = {
            "headline": clean_text(raw.get("headline"), 200),
            "summary": clean_text(raw.get("summary"), 400),
            "facts": [clean_text(f, 400) for f in (raw.get("facts") or [])][: len(en["facts"])],
            "key_fact": (
                {"label": clean_text(kf.get("label"), 60), "value": clean_text(kf.get("value"), 80)}
                if isinstance(kf, dict) and kf.get("label") and kf.get("value") else None
            ),
            "exam_angle": clean_text(raw.get("exam_angle"), 400),
            "static_link": clean_text(raw.get("static_link"), 400) if en.get("static_link") else "",
        }
        complete = te["headline"] and te["summary"] and len(te["facts"]) == len(en["facts"]) and te["exam_angle"]
        if complete and (te["key_fact"] is not None) == bool(en.get("key_fact")) and _same_numbers(_card_text(en), _card_text(te)):
            te_cards[raw["rank"]] = te
    en_mcqs = {m["rank"]: m for m in mcqs}
    for raw in (data.get("mcqs") if isinstance(data, dict) else []) or []:
        if not isinstance(raw, dict) or raw.get("rank") not in en_mcqs:
            continue
        en = en_mcqs[raw["rank"]]
        options = raw.get("options") or {}
        te = {
            "question": clean_text(raw.get("question"), 500),
            "options": {k: clean_text(options.get(k), 240) for k in "ABCD"} if isinstance(options, dict) else {},
            "explanation": clean_text(raw.get("explanation"), 400),
        }
        if te["question"] and all(te["options"].get(k) for k in "ABCD") and _same_numbers(_mcq_text(en), _mcq_text(te)):
            te_mcqs[raw["rank"]] = te
    return {
        **state,
        "te_cards": {str(k): v for k, v in te_cards.items()},
        "te_mcqs": {str(k): v for k, v in te_mcqs.items()},
    }


# ── runner ───────────────────────────────────────────────────────────────────

@dataclass
class Deps:
    llm: LLM
    get: HttpGet
    profile: dict
    recent_headlines: list[str]
    filter_model: str = "gemini-2.5-flash-lite"
    writer_model: str = "gemini-2.5-flash"
    search_model: str = "gemini-2.5-flash"
    feeds: Optional[list[tuple[str, str, str]]] = None


def run_stage(stage: str, state: dict, day: date, deps: Deps) -> dict:
    if stage == "collect":
        return step_collect(state, day, llm=deps.llm, get=deps.get, feeds=deps.feeds, search_model=deps.search_model)
    if stage == "select":
        return step_select(state, llm=deps.llm, get=deps.get, profile=deps.profile,
                           recent_headlines=deps.recent_headlines, model=deps.filter_model)
    if stage == "write":
        return step_write(state, llm=deps.llm, model=deps.writer_model)
    if stage == "verify":
        return step_verify(state, day, llm=deps.llm, model=deps.search_model)
    if stage == "translate":
        return step_translate(state, llm=deps.llm, model=deps.writer_model)
    raise ValueError(f"unknown stage {stage}")


def next_stage(stage: str) -> str:
    return STAGES[min(STAGES.index(stage) + 1, len(STAGES) - 1)]


def advance(stage: str, state: dict, day: date, deps: Deps, *, budget_s: float = 150.0,
            on_progress: Optional[Callable[[str, dict], None]] = None) -> tuple[str, dict]:
    """Run steps until done or the time budget is used. Saves progress after each step."""
    started = time.monotonic()
    while stage != "done":
        state = run_stage(stage, state, day, deps)
        stage = next_stage(stage)
        if on_progress:
            on_progress(stage, state)
        if time.monotonic() - started > budget_s:
            break
    return stage, state


def final_rows(state: dict, day: date) -> tuple[list[dict], list[dict]]:
    """ca_items and ca_mcqs rows from a finished state."""
    te_cards = state.get("te_cards") or {}
    te_mcqs = state.get("te_mcqs") or {}
    items = []
    for c in state.get("cards") or []:
        en = {k: c.get(k) for k in ("headline", "summary", "facts", "key_fact", "exam_angle", "static_link")}
        items.append({
            "edition_date": day.isoformat(),
            "rank": c["rank"],
            "category": c["category"],
            "tags": c["tags"],
            "en": en,
            "te": te_cards.get(str(c["rank"])),
            "sources": c.get("sources") or [],
        })
    mcqs = []
    for m in state.get("mcqs") or []:
        mcqs.append({
            "edition_date": day.isoformat(),
            "rank": m["rank"],
            "item_rank": m.get("item_rank"),
            "answer": m["answer"],
            "en": {"question": m["question"], "options": m["options"], "explanation": m.get("explanation", "")},
            "te": te_mcqs.get(str(m["rank"])),
        })
    return items, mcqs
