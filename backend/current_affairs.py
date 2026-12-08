"""Daily current affairs: the steps that turn the day's news into at most 10
exam-relevant cards (English + Telugu) and 5 MCQs.

The router (routers/current_affairs.py) keeps each day's progress in
ca_editions.state and calls `advance()` from scheduled requests. Each request
runs as many steps as fit in its time budget, so no single request comes close
to Cloud Run's 5-minute limit:

  collect    RSS feeds only (free): PIB and RBI releases, The Hindu, Indian
             Express, Telangana Today and Google News topic searches, for the
             last ~25 hours
  select     Gemini Flash-Lite scores every item 0-10 against the board's real
             past current-affairs questions and the include/exclude rules,
             groups duplicates and keeps the best 14; article text is fetched
             as evidence
  write      Gemini Flash writes at most 10 cards and 5 MCQs from that evidence
             only; a code check drops any line whose numbers are not in the
             evidence
  context    background so students understand the news, not only memorise
             it: "what is it", "why it matters" and 2-4 linked terms (e.g.
             reverse repo, CRR and SLR next to a repo rate story). Written by
             Flash only from the article and the intro of the relevant English
             Wikipedia articles (free API), never from memory
  verify     a separate Flash-Lite call checks every line of every card
             against the fetched article text (background lines also against
             the Wikipedia text); unsupported lines and cards are dropped, and
             a card needs an official source, two different outlets, or one
             national paper of record (TRUSTED_SOLO_OUTLETS)
  translate  Telugu edition with the same facts; numbers must match exactly,
             otherwise that card shows in English on the Telugu page

No Google Search grounding is used anywhere: it is billed per call and would
cost ~50x more than everything else together. A day costs roughly ₹3-6.

All the step functions are pure (state in, state out) and take the Gemini and
HTTP calls as arguments, so tests run without network access.
"""
from __future__ import annotations

import html
from collections import Counter
import json
import os
import re
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from datetime import date, datetime, time as dtime, timedelta
from email.utils import parsedate_to_datetime
from typing import Any, Callable, Optional
from urllib.parse import urlencode, urlparse
from zoneinfo import ZoneInfo
import xml.etree.ElementTree as ET

IST = ZoneInfo("Asia/Kolkata")
MAX_CARDS = 10
MAX_MCQS = 5
MIN_CARDS_TO_PUBLISH = 3
PUBLISH_HOUR_IST = 18
# The fact check drops some cards, so more are picked and written than are
# published; the best MAX_CARDS that pass are kept.
SHORTLIST_SIZE = 22
WRITE_MAX = 16
MAX_CANDIDATES = 260
EVIDENCE_CHARS = 4000

STAGES = ("collect", "select", "write", "context", "verify", "translate", "done")
WIKI_API = "https://en.wikipedia.org/w/api.php"
MAX_CONTEXT_TOPICS = 3
REFERENCE_CHARS = 1600   # intro text kept per Wikipedia article
MAX_RELATED = 4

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
    ("The Hindu Environment", "https://www.thehindu.com/sci-tech/energy-and-environment/feeder/default.rss", "news"),
    ("The Hindu Sport", "https://www.thehindu.com/sport/feeder/default.rss", "news"),
    ("Indian Express India", "https://indianexpress.com/section/india/feed/", "news"),
    ("Indian Express Explained", "https://indianexpress.com/section/explained/feed/", "news"),
    ("Telangana Today", "https://telanganatoday.com/feed", "news"),
] + [
    # Google News topic searches: free RSS, one per syllabus area. Each item names
    # the outlet that published it, which counts towards the two-source rule.
    (f"Google News: {name}", "https://news.google.com/rss/search?q=" + query + "+when:1d&hl=en-IN&gl=IN&ceid=IN:en", "news")
    for name, query in [
        ("AP government", "Andhra+Pradesh+government+OR+%22AP+Cabinet%22"),
        ("Telangana government", "Telangana+government+OR+%22Telangana+Cabinet%22"),
        ("Union Cabinet", "%22Union+Cabinet%22+approves"),
        ("Schemes", "scheme+launched+ministry+India"),
        ("Economy", "RBI+OR+GDP+OR+inflation+OR+GST+India"),
        ("Science & Defence", "ISRO+OR+DRDO+OR+%22successfully+test%22"),
        ("Environment", "Ramsar+OR+%22tiger+reserve%22+OR+%22wildlife+sanctuary%22+OR+species+India"),
        ("Appointments & Awards", "appointed+OR+award+conferred+India"),
        ("International", "India+signs+MoU+OR+summit+OR+bilateral"),
        ("Reports & Indices", "India+ranks+index+report"),
    ]
]

# Static syllabus areas a card can point to. They are the subject/topic names of
# the question bank, so "Practise PYQs" opens real past questions on that topic.
SYLLABUS: dict[str, list[str]] = {
    "Polity": [
        "Constitutional Framework & Preamble", "Constitutional & Statutory Bodies", "Fundamental Rights & Duties",
        "Constitutional Development & Acts", "Parliament & State Legislature", "Union & State Executive",
        "Local Government & Panchayati Raj", "Judiciary", "Criminal Laws & Justice System",
        "State Reorganisation & Special Provisions", "Elections & Political Dynamics",
        "Directive Principles of State Policy", "Telangana Polity & Governance", "Andhra Pradesh Polity & Governance",
    ],
    "Economy": [
        "Telangana Economy", "Andhra Pradesh Economy", "National Income & Growth", "Planning & Economic Development",
        "Money, Banking & Financial System", "Poverty, Unemployment & Human Development", "Agriculture & Rural Economy",
        "Budget & Fiscal Policy", "Industries & Industrial Policy", "External Sector & International Trade",
    ],
    "Environment": [
        "Biodiversity & Protected Areas", "Ecology & Sustainable Development", "Environmental Pollution & Degradation",
        "Disaster Management", "Environmental Laws, Treaties & Institutions", "Climate Change & Global Warming",
    ],
    "Geography": [
        "Physical Geography of India", "Natural Resources, Soils & Minerals", "Drainage System & Water Bodies",
        "Telangana Geography", "Andhra Pradesh Geography", "Population, Urbanization & Demography",
        "Climate, Monsoon & Rainfall", "Economic & Human Geography",
    ],
    "History": [
        "Telangana History", "Telangana Movement", "Andhra Pradesh History", "Art, Culture & Heritage",
        "Telangana Culture", "Andhra Pradesh Culture", "Modern History", "Indian National Movement",
    ],
    "Science & Technology": [
        "Health & Medicine", "Information & Communication Technology", "Space Technology",
        "Defence & Nuclear Technology", "Biotechnology & Emerging Tech",
    ],
    "Social Issues": [
        "Welfare Schemes & Policies", "Education", "Women & Child Welfare", "SC/ST & Social Justice",
        "Health & Nutrition", "Rural Development",
    ],
}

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


# National papers whose full article can stand alone (owner's choice, Dec 2026). Other
# outlets still need a second outlet or an official source.
TRUSTED_SOLO_OUTLETS = ("thehindu.com", "indianexpress.com")


def is_trusted_solo(domain: str) -> bool:
    d = domain_of(domain)
    return bool(d) and any(d == t or d.endswith("." + t) for t in TRUSTED_SOLO_OUTLETS)


def source_ok(pick: dict, sources: set[str]) -> bool:
    """An official release, two different outlets, or one trusted national paper."""
    return bool(pick.get("official") or any(is_official(d) for d in sources)
                or len(sources) >= 2 or any(is_trusted_solo(d) for d in sources))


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


# A state's own news is asked in that state's exam (and its Police exam), not in
# the other state's exam or in UPSC. The model tends to tag everything with all
# three exams, which made the exam filter show the same stories everywhere.
STATE_TAG = {"andhra-pradesh": "APPSC", "telangana": "TGPSC"}


def tags_for(category: str, tags: Any) -> list[str]:
    cleaned = order_tags(tags)
    own = STATE_TAG.get(category)
    if own:
        keep = {own} | ({"Police"} if "Police" in cleaned else set())
        return [t for t in TAG_ORDER if t in keep]
    return cleaned or ["UPSC", "APPSC", "TGPSC"]


# ── model and network calls (injected) ───────────────────────────────────────

@dataclass
class LLMResult:
    text: str


LLM = Callable[..., LLMResult]
HttpGet = Callable[[str, float], Optional[str]]


# Google retires Gemini model names over time, and a project may not have every model
# in every region. Each step asks for a model *kind*; the first name that answers is
# used and remembered for the rest of this server's life. Override the lists with
# CA_LITE_MODELS / CA_FLASH_MODELS (comma-separated) without a code change.
MODEL_CHAINS: dict[str, list[str]] = {
    "lite": ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-2.5-flash-lite", "gemini-2.0-flash-lite-001"],
    "flash": ["gemini-3.5-flash", "gemini-3-flash", "gemini-2.5-flash", "gemini-2.0-flash-001"],
}
_working_model: dict[str, tuple[str, str]] = {}
_model_lock = threading.Lock()


def _model_candidates(model: str) -> list[str]:
    override = os.getenv(f"CA_{model.upper()}_MODELS", "") if model in MODEL_CHAINS else ""
    names = [m.strip() for m in override.split(",") if m.strip()] or MODEL_CHAINS.get(model) or [model]
    return names


def _locations() -> list[str]:
    first = os.getenv("GOOGLE_CLOUD_LOCATION", "us-central1") or "us-central1"
    return [first] + (["global"] if first != "global" else [])


def _is_missing_model(exc: Exception) -> bool:
    text = str(exc).lower()
    return ("404" in text or "not_found" in text or "not found" in text or "no longer available" in text) \
        and "model" in text


def _client_for(location: str):
    from ai_models import get_genai_client

    if location == (os.getenv("GOOGLE_CLOUD_LOCATION", "us-central1") or "us-central1"):
        return get_genai_client()
    from google import genai
    from ai_models import configure_google_adc_from_env

    configure_google_adc_from_env()
    return genai.Client(vertexai=True, project=os.getenv("GOOGLE_CLOUD_PROJECT"), location=location)


def gemini_call(prompt: str, *, model: str, json_mode: bool = False,
                temperature: float = 0.2, max_tokens: int = 8192, thinking: Optional[int] = None) -> LLMResult:
    """One plain Gemini call on Vertex AI (no Google Search).

    `model` is a kind ("lite" or "flash") or an exact name. A "model not found" answer
    moves straight on to the next name (and the global region); other errors are
    retried up to 3 times."""
    from google.genai import types

    config: dict[str, Any] = {"temperature": temperature, "max_output_tokens": max_tokens}
    if json_mode:
        config["response_mime_type"] = "application/json"

    with _model_lock:
        known = _working_model.get(model)
    pairs = [known] if known else []
    pairs += [(name, loc) for name in _model_candidates(model) for loc in _locations() if (name, loc) != known]

    missing: list[str] = []
    last: Optional[Exception] = None
    for name, loc in pairs:
        cfg = dict(config)
        # Flash-Lite 2.0 and older have no thinking setting; newer models accept it.
        if thinking is not None and not name.startswith("gemini-2.0"):
            cfg["thinking_config"] = types.ThinkingConfig(thinking_budget=thinking)
        for attempt in range(3):
            try:
                resp = _client_for(loc).models.generate_content(
                    model=name, contents=prompt, config=types.GenerateContentConfig(**cfg),
                )
                if known != (name, loc):
                    with _model_lock:
                        _working_model[model] = (name, loc)
                    print(f"[ca] using {name} in {loc} for '{model}'")
                return LLMResult(text=resp.text or "")
            except Exception as exc:
                last = exc
                if _is_missing_model(exc):
                    missing.append(f"{name}@{loc}")
                    if known == (name, loc):
                        with _model_lock:
                            _working_model.pop(model, None)
                    break
                time.sleep(2 + attempt * 3)
        else:
            break  # a real (non-404) error 3 times: stop, it is not a naming problem
    if missing and len(missing) == len(pairs):
        raise RuntimeError(f"Gemini call failed: no model available for '{model}' (tried {', '.join(missing)})")
    raise RuntimeError(f"Gemini call failed: {last}")


def http_get(url: str, timeout: float = 10.0) -> Optional[str]:
    import httpx

    try:
        resp = httpx.get(
            url, timeout=timeout, follow_redirects=True,
            headers={"User-Agent": "Mozilla/5.0 (compatible; ParikshaGPT-CA/1.0; +https://parikshagpt.in)"},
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
            elif name == "source" and child.get("url"):
                fields.setdefault("outlet", child.get("url") or "")
                fields.setdefault("outlet_name", child.text or "")
            elif child.text:
                fields.setdefault(name, child.text)
        title = clean_text(fields.get("title"), 220)
        if not title:
            continue
        published = _parse_date(fields.get("pubDate") or fields.get("published") or fields.get("updated") or "")
        outlet = domain_of(fields.get("outlet", ""))
        suffix = " - " + clean_text(fields.get("outlet_name"), 80)
        if outlet and len(suffix) > 3 and title.endswith(suffix):
            title = title[: -len(suffix)].strip()
        items.append({
            "title": title,
            "summary": clean_text(fields.get("description") or fields.get("summary") or "", 600),
            "url": (fields.get("link") or "").strip(),
            "source": source,
            "kind": "official" if is_official(outlet) else kind,
            "domains": [outlet] if outlet else [],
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


def step_collect(state: dict, day: date, *, get: HttpGet, feeds=None) -> dict:
    feed_rows, feed_report = collect_feed_items(feeds or DEFAULT_FEEDS, day, get)
    candidates = merge_candidates(feed_rows)
    if len(candidates) < 5:
        raise RuntimeError(f"only {len(candidates)} news items found")
    return {**state, "candidates": candidates, "collect_report": feed_report}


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
Aim for 15 to {SHORTLIST_SIZE} picks (never more), only score 6 or more, best first; a later fact check drops some, so a full list matters. Aim for a balanced day: 3 to 5 Andhra Pradesh items and 3 to 5 Telangana items when they exist, then national, international, economy, science/environment, and one or two quick facts (awards, appointments, sports, days).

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
    syllabus = "; ".join(f"{subject}: {', '.join(topics)}" for subject, topics in SYLLABUS.items())
    return f"""Write today's current affairs cards for APPSC, TGPSC and UPSC aspirants. Use ONLY facts in the evidence below. Never add a fact, number, name or date from memory.

Write one card for every item below that has enough clear facts (at most {WRITE_MAX}; skip an item only if its evidence is thin). Keep the order: best first.
- headline: plain, factual, at most 90 characters
- summary: one sentence (at most 28 words) saying what happened
- facts: 2 to 4 bullets, one fact each, at most 25 words each. Wrap the 1-2 words to memorise in **double asterisks**.
- key_fact: the single number, date, rank or name to remember, as {{"label": "short label", "value": "short value"}}, e.g. {{"label": "Outlay", "value": "₹1,500 crore"}}. Omit it if there is none.
- exam_angle: one line (at most 25 words) on how it can be asked and what to remember. Name the syllabus hook. Never write "important for exams".
- static_link: optional background line connecting it to a static fact (e.g. an Article, the body that publishes an index, where a place is). Only if the evidence states it; otherwise leave it empty.
- syllabus: the one static syllabus area this news connects to, as {{"subject": "...", "topic": "..."}}, chosen ONLY from this list (subject: topics): {syllabus}. Omit it if none fits well.
- mains_question: only when the news suits a descriptive answer (policy, governance, economy, environment, international relations, AP or Telangana development): one Group 1 / UPSC Mains-style question, at most 30 words, starting with Discuss, Examine, Analyse, Explain or Critically evaluate. Otherwise "". Skip it for appointments, awards, sports and days.
- context_topics: 1 to 3 English Wikipedia article titles for the concepts a student must understand to make sense of this news: the idea, scheme, body or term behind it, not the news event itself. E.g. a repo rate decision: ["Repurchase agreement", "Cash reserve ratio", "Statutory liquidity ratio"]; a green hydrogen hub: ["Green hydrogen", "National Green Hydrogen Mission"].
- category: one of [{cats}]; tags: from the pick, adjust only if clearly wrong.
Copy every number exactly as written in the evidence (same digits and units). Write in your own words: no outlet names, no "according to", no links. Neutral tone.

Then write one MCQ for each of the first {WRITE_MAX} cards (a later check keeps the best {MAX_MCQS}): four plausible options A-D, one correct answer, a one-line explanation, and the card's pid.

Return ONLY JSON:
{{"cards": [{{"pid": "p1", "category": "...", "tags": ["..."], "headline": "...", "summary": "...", "facts": ["..."], "key_fact": {{"label": "...", "value": "..."}}, "exam_angle": "...", "static_link": "...", "syllabus": {{"subject": "...", "topic": "..."}}, "mains_question": "...", "context_topics": ["..."]}}],
 "mcqs": [{{"pid": "p1", "question": "...", "options": {{"A": "...", "B": "...", "C": "...", "D": "..."}}, "answer": "A", "explanation": "..."}}]}}

Evidence:
""" + "\n\n".join(blocks)


_MAINS_START = ("discuss", "examine", "analyse", "analyze", "explain", "critically", "evaluate", "comment", "assess")


def _extras_from_raw(raw: dict, evidence: str) -> dict:
    """Optional syllabus link and Mains question; invalid ones are dropped, never the card."""
    extras: dict[str, Any] = {"syllabus": None, "mains_question": ""}
    syl = raw.get("syllabus")
    if isinstance(syl, dict):
        subject, topic = clean_text(syl.get("subject"), 60), clean_text(syl.get("topic"), 80)
        if topic in SYLLABUS.get(subject, []):
            extras["syllabus"] = {"subject": subject, "topic": topic}
    question = strip_markup(clean_text(raw.get("mains_question"), 600))
    if (
        question and len(question.split()) <= 35 and len(question) <= 260 and question.lower().startswith(_MAINS_START)
        and not has_forbidden(question) and not unsupported_numbers(question, evidence)
    ):
        extras["mains_question"] = question
    topics: list[str] = []
    raw_topics = raw.get("context_topics")
    for t in raw_topics if isinstance(raw_topics, list) else []:
        title = clean_text(t, 80)
        if title and title.lower() not in {x.lower() for x in topics}:
            topics.append(title)
    extras["context_topics"] = topics[:MAX_CONTEXT_TOPICS]
    return extras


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
        **_extras_from_raw(raw, evidence),
        "pid": pick["pid"],
        "category": category if category in CATEGORIES else pick["category"],
        "tags": tags_for(category if category in CATEGORIES else pick["category"], order_tags(raw.get("tags")) or pick["tags"]),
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
    res = llm(write_prompt(picks), model=model, json_mode=True, temperature=0.3, max_tokens=16384, thinking=1024)
    data = extract_json(res.text)
    cards: list[dict] = []
    for raw in (data.get("cards") if isinstance(data, dict) else []) or []:
        pick = by_pid.get(str(raw.get("pid") or "")) if isinstance(raw, dict) else None
        if not pick or any(c["pid"] == pick["pid"] for c in cards):
            continue
        card = _card_from_raw(raw, pick)
        if card:
            cards.append(card)
        if len(cards) >= WRITE_MAX:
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
        if len(mcqs) >= WRITE_MAX:
            break
    if len(cards) < MIN_CARDS_TO_PUBLISH:
        raise RuntimeError(f"only {len(cards)} cards passed the evidence check")
    return {**state, "cards": cards, "mcqs": mcqs, "written_count": len(cards)}


# ── step 4: context (background from Wikipedia, free) ────────────────────────

def _wiki_query(params: dict, get: HttpGet) -> list[dict]:
    url = WIKI_API + "?" + urlencode({
        "action": "query", "format": "json", "formatversion": "2", "redirects": "1",
        "prop": "extracts", "exintro": "1", "explaintext": "1", **params,
    })
    body = get(url, 10.0)
    try:
        data = json.loads(body) if body else {}
    except ValueError:
        return []
    pages = (data.get("query") or {}).get("pages") if isinstance(data, dict) else None
    return pages if isinstance(pages, list) else []


def wiki_extracts(topics: list[str], get: HttpGet) -> list[tuple[str, str]]:
    """Intro text of the English Wikipedia articles for these topics.
    One request for the exact titles, then one search per title that is missing."""
    titles = [t for t in topics if t][:MAX_CONTEXT_TOPICS]
    if not titles:
        return []
    found: list[tuple[str, str]] = []
    missing: list[str] = []

    def keep(page: dict) -> None:
        text = re.sub(r"\s+", " ", str(page.get("extract") or "")).strip()
        title = str(page.get("title") or "").strip()
        # Disambiguation pages say nothing useful.
        if len(text) < 80 or "may refer to" in text[:200].lower():
            return
        if title and all(title != f[0] for f in found):
            found.append((title, text[:REFERENCE_CHARS]))

    for page in _wiki_query({"titles": "|".join(titles)}, get):
        if page.get("missing") or page.get("invalid"):
            missing.append(str(page.get("title") or ""))
        else:
            keep(page)
    for title in [m for m in missing if m]:
        for page in _wiki_query({"generator": "search", "gsrsearch": title, "gsrlimit": "1"}, get):
            keep(page)
    return found[:MAX_CONTEXT_TOPICS]


def reference_text(extracts: list[tuple[str, str]]) -> str:
    return "\n\n".join(f"### {title}\n{text}" for title, text in extracts)


def context_prompt(card: dict, evidence: str, reference: str) -> str:
    return f"""You add background to one exam current-affairs card, so a student understands the news and does not only memorise it.
CARD: {card['headline']} — {card['summary']}

Use ONLY the NEWS TEXT and REFERENCE TEXT below. Never add a fact, number, name or date from memory.
- what: 1-2 sentences, at most 40 words: what the main concept behind the news is (e.g. what green hydrogen is, what the repo rate is).
- why: 1-2 sentences, at most 40 words: why this news matters and what changes because of it (e.g. the effect on loans and inflation, on energy imports, on the state's economy).
- related: 2 to 4 linked terms an examiner can ask alongside this news, each with a meaning of at most 20 words. E.g. for a repo rate story: reverse repo rate, cash reserve ratio, statutory liquidity ratio; for a green hydrogen story: the national mission and its target.
- Never give the current value of something that changes over time (policy rates, CRR, SLR, inflation, ranks) unless the NEWS TEXT states it. Targets, launch years, Articles and Acts are fine when the text states them.
- Plain English, no markdown, no links, no "according to". Leave a field empty rather than guess.

Return ONLY JSON: {{"what": "...", "why": "...", "related": [{{"term": "...", "meaning": "..."}}]}}

NEWS TEXT:
{evidence[:EVIDENCE_CHARS]}

REFERENCE TEXT:
{reference}"""


def _short(text: str, max_words: int, max_chars: int, source: str) -> str:
    """A background line that is short, clean and has no number missing from the source."""
    text = strip_markup(clean_text(text, max_chars * 2))
    if not text or len(text) > max_chars or len(text.split()) > max_words:
        return ""
    if has_forbidden(text) or unsupported_numbers(text, source):
        return ""
    return text


def context_from_raw(raw: Any, source: str) -> Optional[dict]:
    if not isinstance(raw, dict):
        return None
    what = _short(raw.get("what"), 48, 340, source)
    why = _short(raw.get("why"), 48, 340, source)
    related: list[dict] = []
    raw_related = raw.get("related")
    for r in raw_related if isinstance(raw_related, list) else []:
        if not isinstance(r, dict):
            continue
        term = _short(r.get("term"), 8, 60, source)
        meaning = _short(r.get("meaning"), 24, 180, source)
        if term and meaning and term.lower() not in {x["term"].lower() for x in related}:
            related.append({"term": term, "meaning": meaning})
    related = related[:MAX_RELATED]
    if not (what or why or related):
        return None
    return {"what": what, "why": why, "related": related}


def step_context(state: dict, *, llm: LLM, get: HttpGet, model: str) -> dict:
    """Optional background per card. A card without it is still published."""
    picks = {p["pid"]: p for p in state.get("picks") or []}
    cards = state.get("cards") or []

    def build(card: dict) -> tuple[Optional[dict], str]:
        try:
            reference = reference_text(wiki_extracts(card.get("context_topics") or [], get))
            if not reference:
                return None, ""
            evidence = picks[card["pid"]]["evidence"]
            res = llm(context_prompt(card, evidence, reference), model=model, json_mode=True,
                      temperature=0.2, max_tokens=2048, thinking=0)
            return context_from_raw(extract_json(res.text), evidence + "\n" + reference), reference
        except Exception:
            return None, ""

    with ThreadPoolExecutor(max_workers=5) as pool:
        built = list(pool.map(build, cards))
    refs: dict[str, str] = {}
    out = []
    for card, (context, reference) in zip(cards, built):
        out.append({**card, "context": context})
        if context:
            refs[card["pid"]] = reference
    return {**state, "cards": out, "refs": refs}


# ── step 5: verify ───────────────────────────────────────────────────────────

def _context_lines(context: Optional[dict]) -> list[str]:
    if not context:
        return []
    lines = []
    if context.get("what"):
        lines.append(f"C1: {context['what']}")
    if context.get("why"):
        lines.append(f"C2: {context['why']}")
    for i, r in enumerate(context.get("related") or [], 1):
        lines.append(f"R{i}: {r['term']} — {r['meaning']}")
    return lines


def verify_prompt(card: dict, evidence: str, mcqs: list[dict], reference: str = "") -> str:
    lines = [f"H: {card['headline']}", f"S: {card['summary']}"]
    lines += [f"F{i}: {strip_markup(f)}" for i, f in enumerate(card["facts"], 1)]
    if card.get("key_fact"):
        lines.append(f"K: {card['key_fact']['label']}: {card['key_fact']['value']}")
    if card.get("static_link"):
        lines.append(f"L: {card['static_link']}")
    if card.get("mains_question"):
        lines.append(f"M: {card['mains_question']}")
    for i, m in enumerate(mcqs, 1):
        lines.append(f"Q{i}: {m['question']} Answer: {m['options'][m['answer']]}")
    context_lines = _context_lines(card.get("context")) if reference else []
    lines += context_lines
    keys = ", ".join(f'"{line.split(":", 1)[0]}": "supported"' for line in lines)
    context_rules = """
C and R lines are background: for them the REFERENCE TEXT counts as a source too. C2 (why it matters) is also "supported" when it is a standard textbook cause-and-effect with no number, date, name or rank that the texts do not state.
Any C or R line that gives the current value of something that changes over time (a policy rate, CRR, SLR, inflation, a rank) is "supported" only if the SOURCE TEXT states that value.""" if context_lines else ""
    reference_block = f"\n\nREFERENCE TEXT (Wikipedia):\n{reference}" if context_lines else ""
    return f"""You check an exam current-affairs card against its source articles. Be strict.
For each line answer "supported" only if the SOURCE TEXT below states it (same names, numbers, dates, ranks, places, ministries; a fair paraphrase is fine).
Answer "unsupported" if the source does not say it, says something different, or you are unsure. Do not use your own knowledge.
For Q lines: "supported" only if the source text makes that answer correct.
For the M line (a practice question): "supported" if every fact it takes for granted is in the source text.{context_rules}

LINES:
{chr(10).join(lines)}

SOURCE TEXT:
{evidence[:EVIDENCE_CHARS * 2]}{reference_block}

Return ONLY JSON: {{"verdicts": {{{keys}}}}}"""


def apply_verdicts(card: dict, verdict: dict, pick: dict, *, with_context: bool = False) -> Optional[dict]:
    """Keep only supported lines; None when the card no longer stands."""
    v = verdict.get("verdicts") if isinstance(verdict, dict) else None
    if not isinstance(v, dict):
        return None
    ok = lambda key: str(v.get(key, "")).strip().lower() == "supported"  # noqa: E731
    if not ok("H") or not ok("S"):
        return None
    facts = [f for i, f in enumerate(card["facts"], 1) if ok(f"F{i}")]
    if len(facts) < 2:
        return None
    sources = {domain_of(d) for d in (pick.get("domains") or []) if domain_of(d)}
    if not source_ok(pick, sources):
        return None
    context = card.get("context") if with_context else None
    if context:
        context = {
            "what": context.get("what") if ok("C1") else "",
            "why": context.get("why") if ok("C2") else "",
            "related": [r for i, r in enumerate(context.get("related") or [], 1) if ok(f"R{i}")],
        }
        if not (context["what"] or context["why"] or context["related"]):
            context = None
    return {
        **card,
        "context": context,
        "facts": facts,
        "key_fact": card.get("key_fact") if card.get("key_fact") and ok("K") else None,
        "static_link": card.get("static_link") if card.get("static_link") and ok("L") else "",
        "mains_question": card.get("mains_question") if card.get("mains_question") and ok("M") else "",
        "sources": sorted(sources)[:8],
        "mcq_ok": [i for i in range(1, 10) if ok(f"Q{i}")],
    }


def verdict_problem(card: dict, verdict: Any, pick: dict) -> str:
    """Why apply_verdicts dropped a card, in a few words (for the edition's error line)."""
    v = verdict.get("verdicts") if isinstance(verdict, dict) else None
    if not isinstance(v, dict):
        return "reply had no verdicts"
    ok = lambda key: str(v.get(key, "")).strip().lower() == "supported"  # noqa: E731
    if not ok("H"):
        return "headline not supported"
    if not ok("S"):
        return "summary not supported"
    if sum(1 for i in range(1, len(card.get("facts") or []) + 1) if ok(f"F{i}")) < 2:
        return "fewer than 2 facts supported"
    return "needs an official source, two outlets or The Hindu/Indian Express"


def step_verify(state: dict, *, llm: LLM, model: str) -> dict:
    picks = {p["pid"]: p for p in state.get("picks") or []}
    cards = state.get("cards") or []
    mcqs_by_pid: dict[str, list[dict]] = {}
    for m in state.get("mcqs") or []:
        mcqs_by_pid.setdefault(m["pid"], []).append(m)

    refs = state.get("refs") or {}

    reasons: list[str] = []

    def check(card: dict) -> Optional[dict]:
        pick = picks[card["pid"]]
        reference = refs.get(card["pid"], "") if card.get("context") else ""
        try:
            res = llm(verify_prompt(card, pick["evidence"], mcqs_by_pid.get(card["pid"], []), reference),
                      model=model, json_mode=True, temperature=0.0, thinking=0)
            verdict = extract_json(res.text)
        except Exception as exc:
            reasons.append(f"call failed: {str(exc)[:160]}")
            return None
        kept = apply_verdicts(card, verdict, pick, with_context=bool(reference))
        if kept is None:
            reasons.append(verdict_problem(card, verdict, pick))
        return kept

    with ThreadPoolExecutor(max_workers=3) as pool:
        checked = [c for c in pool.map(check, cards) if c][:MAX_CARDS]
    if len(checked) < MIN_CARDS_TO_PUBLISH:
        why = "; ".join(f"{n}x {r}" for r, n in sorted(Counter(reasons).items(), key=lambda kv: -kv[1]))
        raise RuntimeError(f"only {len(checked)} of {len(cards)} cards passed the source check ({why})")
    for rank, card in enumerate(checked, 1):
        card["rank"] = rank
    mcqs = []
    for card in checked:
        for i, m in enumerate(mcqs_by_pid.get(card["pid"], []), 1):
            if i in card["mcq_ok"]:
                mcqs.append({**m, "item_rank": card["rank"]})
    for card in checked:
        card.pop("mcq_ok", None)
    for rank, m in enumerate(mcqs[:MAX_MCQS], 1):
        m["rank"] = rank
    # The Wikipedia text has done its job; keep the saved progress small.
    return {**{k: v for k, v in state.items() if k != "refs"}, "cards": checked, "mcqs": mcqs[:MAX_MCQS]}


# ── step 6: translate ────────────────────────────────────────────────────────

TELUGU_RULES = """Write natural Telugu the way a good Telugu exam-prep teacher explains it, not a word-for-word translation.
- Keep in English: exam tags, acronyms (RBI, ISRO, GST, GDP, MoU), Article numbers. Transliterate names of people, places and schemes into Telugu (keep an official English scheme name if that is how aspirants know it).
- Numbers: same Arabic digits exactly as in English. Units in Telugu words (కోట్లు, లక్షలు, కి.మీ.). Dates like "5 అక్టోబర్ 2026".
- Short sentences, same **bold** words as the English.
- Terms: repo rate = రెపో రేటు, inflation = ద్రవ్యోల్బణం, Union Cabinet = కేంద్ర కేబినెట్, Supreme Court = సుప్రీంకోర్టు, bill/act = బిల్లు/చట్టం, scheme = పథకం, ministry = మంత్రిత్వ శాఖ, report/index = నివేదిక/సూచీ, summit = సదస్సు, treaty = ఒప్పందం, satellite = ఉపగ్రహం."""


def translate_prompt(cards: list[dict], mcqs: list[dict]) -> str:
    payload = {
        "cards": [
            {k: c.get(k) for k in ("rank", "headline", "summary", "facts", "key_fact", "exam_angle", "static_link",
                                   "mains_question", "context")}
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


def _context_text(context: Optional[dict]) -> str:
    if not context:
        return ""
    return " ".join([
        context.get("what", ""), context.get("why", ""),
        *(f"{r.get('term', '')} {r.get('meaning', '')}" for r in context.get("related") or []),
    ])


def _card_text(card: dict) -> str:
    kf = card.get("key_fact") or {}
    return " ".join([
        card.get("headline", ""), card.get("summary", ""), *(card.get("facts") or []),
        kf.get("label", ""), kf.get("value", ""), card.get("exam_angle", ""), card.get("static_link", ""),
        card.get("mains_question", ""), _context_text(card.get("context")),
    ])


def _te_context(raw: Any, en: Optional[dict]) -> Optional[dict]:
    """The Telugu background must have the same parts as the English one."""
    if not en:
        return None
    if not isinstance(raw, dict):
        return {}
    related_raw = raw.get("related") if isinstance(raw.get("related"), list) else []
    te = {
        "what": clean_text(raw.get("what"), 500) if en.get("what") else "",
        "why": clean_text(raw.get("why"), 500) if en.get("why") else "",
        "related": [
            {"term": clean_text(r.get("term"), 120), "meaning": clean_text(r.get("meaning"), 300)}
            for r in related_raw[: len(en.get("related") or [])] if isinstance(r, dict)
        ],
    }
    complete = (
        bool(te["what"]) == bool(en.get("what")) and bool(te["why"]) == bool(en.get("why"))
        and len(te["related"]) == len(en.get("related") or [])
        and all(r["term"] and r["meaning"] for r in te["related"])
    )
    return te if complete else {}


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
            "mains_question": clean_text(raw.get("mains_question"), 400) if en.get("mains_question") else "",
            "context": _te_context(raw.get("context"), en.get("context")),
        }
        complete = (
            te["headline"] and te["summary"] and len(te["facts"]) == len(en["facts"]) and te["exam_angle"]
            and bool(te["mains_question"]) == bool(en.get("mains_question"))
            and te["context"] != {}  # {} = the English has background the Telugu lost
        )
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
    filter_model: str = "lite"    # pick + check: cheap (see MODEL_CHAINS)
    writer_model: str = "flash"   # cards + Telugu: quality matters
    feeds: Optional[list[tuple[str, str, str]]] = None


def run_stage(stage: str, state: dict, day: date, deps: Deps) -> dict:
    if stage == "collect":
        return step_collect(state, day, get=deps.get, feeds=deps.feeds)
    if stage == "select":
        return step_select(state, llm=deps.llm, get=deps.get, profile=deps.profile,
                           recent_headlines=deps.recent_headlines, model=deps.filter_model)
    if stage == "write":
        return step_write(state, llm=deps.llm, model=deps.writer_model)
    if stage == "context":
        return step_context(state, llm=deps.llm, get=deps.get, model=deps.writer_model)
    if stage == "verify":
        return step_verify(state, llm=deps.llm, model=deps.filter_model)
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
        en = {k: c.get(k) for k in ("headline", "summary", "facts", "key_fact", "exam_angle", "static_link",
                                     "mains_question", "syllabus", "context")}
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
