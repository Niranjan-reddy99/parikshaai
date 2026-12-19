"""Daily current affairs: the steps that turn the day's news into at most 10
exam-relevant cards (English + Telugu) and 5 MCQs.

The router (routers/current_affairs.py) keeps each day's progress in
ca_editions.state and calls `advance()` from scheduled requests. Each request
runs as many steps as fit in its time budget, so no single request comes close
to Cloud Run's 5-minute limit:

  collect    RSS feeds only (free): PIB and RBI releases, The Hindu, Indian
             Express, Telangana Today and Google News topic searches (one per
             syllabus area, including Parliament, courts, defence and foreign
             affairs), for the last ~25 hours
  select     Gemini Flash-Lite scores every item 0-10 against the board's real
             past current-affairs questions and the include/exclude rules,
             groups duplicates and keeps the best 16 national and 8 state
             stories; article text is fetched as evidence. The final cards
             always include constitutional/legal landmarks (shown first) and
             cover polity, international, environment and defence when the
             day has such a story (choose_final)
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
# Each edition: up to 12 cards, 7 national/international and 5 Andhra Pradesh /
# Telangana. Quality before quantity (owner, 18 Dec 2026: "even 12 stories, no
# problem ... it's all about quality"): a day with fewer strong stories publishes
# fewer, never weak ones to reach the number. When one side has too few cards that
# pass the fact check, strong spare cards of the other side (pick score FILL_MIN_SCORE
# or more) fill in up to 12. ca_items.rank is limited to 1-12 in the database
# (migrations/20261218_ca_items_rank_12.sql; ca_mcqs.rank to 1-5), so MAX_CARDS must
# never exceed 12: 11 cards made the save fail on 9 and 11 Dec 2026 under the old 1-10 limit.
NATIONAL_CARDS = 7
STATE_CARDS = 5
TARGET_CARDS = 12
MAX_CARDS = 12
assert NATIONAL_CARDS + STATE_CARDS <= MAX_CARDS
MAX_MCQS = 5
MIN_CARDS_TO_PUBLISH = 3
PUBLISH_HOUR_IST = 18
# The fact check drops some cards, so about twice as many are picked and written as
# are published. National and state stories are picked in separate calls so that a
# busy state news day can never crowd out national news (or the other way round).
SHORTLIST_NATIONAL = 16
SHORTLIST_STATE = 10
SHORTLIST_SIZE = SHORTLIST_NATIONAL + SHORTLIST_STATE
WRITE_MAX = SHORTLIST_SIZE
WRITE_BATCH = 8          # cards per writing call: smaller replies are more reliable
# Scores are exam likelihood 0-10 (see select_prompt). 6 is "clear syllabus hook";
# a card that only fills a gap left by the other region needs 7.
MIN_PICK_SCORE = 6
FILL_MIN_SCORE = 7
MAX_CANDIDATES = {"national": 220, "state": 120}
EVIDENCE_CHARS = 4000
# Cards that get Wikipedia background (one Flash call each): the likely final set
# plus a few spares, not every written card.
CONTEXT_SPARE = {"national": 3, "state": 2}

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
    ("The Hindu Economy", "https://www.thehindu.com/business/Economy/feeder/default.rss", "news"),
    ("The Hindu Science", "https://www.thehindu.com/sci-tech/science/feeder/default.rss", "news"),
    ("The Hindu Health", "https://www.thehindu.com/sci-tech/health/feeder/default.rss", "news"),
    ("The Hindu Sci-Tech", "https://www.thehindu.com/sci-tech/feeder/default.rss", "news"),
    ("The Hindu Environment", "https://www.thehindu.com/sci-tech/energy-and-environment/feeder/default.rss", "news"),
    ("The Hindu Sport", "https://www.thehindu.com/sport/feeder/default.rss", "news"),
    ("Indian Express India", "https://indianexpress.com/section/india/feed/", "news"),
    ("Indian Express Explained", "https://indianexpress.com/section/explained/feed/", "news"),
    ("Indian Express Economy", "https://indianexpress.com/section/business/economy/feed/", "news"),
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
        # Areas the first editions missed (13 Dec 2026: no polity, environment or
        # defence story although the day had a Constitution amendment).
        ("Parliament & Constitution",
         "%22Constitution%22+amendment+OR+%22President+assents%22+OR+%22Lok+Sabha%22+passes+OR+%22Rajya+Sabha%22+passes+OR+ordinance+India"),
        ("Courts", "%22Supreme+Court%22+verdict+OR+%22Supreme+Court%22+rules+OR+%22Constitution+Bench%22"),
        ("Defence", "%22Indian+Navy%22+OR+%22Indian+Army%22+OR+%22Indian+Air+Force%22+OR+%22Defence+Ministry%22+OR+%22military+exercise%22"),
        ("Foreign affairs", "%22External+Affairs%22+OR+MEA+OR+%22Prime+Minister+Modi%22+visit+OR+treaty+India"),
        ("Climate & pollution", "climate+OR+pollution+OR+%22Environment+Ministry%22+OR+%22forest+clearance%22+India"),
        # Headlines from PIB and Indian Express even on days their own feeds do not
        # answer the server. A PIB item counts as an official source.
        ("PIB releases", "site%3Apib.gov.in"),
        ("Indian Express", "site%3Aindianexpress.com+India"),
    ]
]

# Regional papers read only on thin state days (owner, 18 Dec 2026: Deccan Chronicle
# and Hans India "if you did not get any APPSC or TGPSC related news ... not
# mandatory every day"). When the main feeds give fewer than STATE_BACKUP_BELOW good
# state picks, step_select reads these and picks again from their stories alone.
# Deccan Chronicle has one feed for the whole paper, so only its AP and Telangana
# sections are kept (BACKUP_URL_PARTS). Feeds checked 18 Dec 2026: Deccan Chronicle
# ~600 items over two days (~240 AP/Telangana), Hans India ~60 per state.
BACKUP_STATE_FEEDS: list[tuple[str, str, str]] = [
    ("Deccan Chronicle", "https://www.deccanchronicle.com/rss_feed/", "news"),
    ("Hans India Telangana", "https://www.thehansindia.com/telangana/feed", "news"),
    ("Hans India Andhra Pradesh", "https://www.thehansindia.com/andhra-pradesh/feed", "news"),
]
BACKUP_URL_PARTS: dict[str, tuple[str, ...]] = {
    "Deccan Chronicle": ("/southern-states/telangana/", "/southern-states/andhra-pradesh/"),
}
STATE_BACKUP_BELOW = STATE_CARDS + 3

# Feeds whose items are Andhra Pradesh / Telangana news. Items from other feeds join
# the state list when their headline names an AP or Telangana place or institution.
STATE_FEEDS = frozenset({
    "The Hindu Andhra Pradesh", "The Hindu Telangana", "Google News: AP government", "Google News: Telangana government",
    *(name for name, _, _ in BACKUP_STATE_FEEDS),
})
STATE_WORDS = re.compile(
    r"\b(andhra|telangana|hyderabad|secunderabad|amaravati|visakhapatnam|vizag|vijayawada|tirupati|tirumala|"
    r"guntur|nellore|kurnool|kakinada|rajahmundry|rajamahendravaram|anantapur|srikakulam|warangal|karimnagar|"
    r"khammam|nizamabad|nalgonda|mahabubnagar|godavari|polavaram|kaleshwaram|srisailam|singareni|apsrtc|"
    r"tgsrtc|tsrtc|ghmc)\b",
    re.I,
)
STATE_CATEGORIES = ("andhra-pradesh", "telangana")
REGIONS = ("national", "state")

# Other addresses of the same feed, tried in order when the main one gives nothing.
FEED_FALLBACKS: dict[str, list[str]] = {
    "PIB": ["https://pib.gov.in/RssMain.aspx?ModId=6&Lang=1&Regid=3"],
}

# Every day's national cards should cover these areas when the day has a story
# that passed the checks (owner's request, 13 Dec 2026), and no area should take
# more than MAX_PER_CATEGORY of the national cards.
MUST_COVER = ("polity", "international", "environment", "defence")
MAX_PER_CATEGORY = 2
MAX_LANDMARKS = 3

# Constitutional and legal landmarks: always picked and shown first.
LANDMARK_RE = re.compile(
    r"\b(?:constitution(?:al)?\s*\(?\s*(?:\d+\s*(?:st|nd|rd|th)\s*)?amendment"
    r"|\d+\s*(?:st|nd|rd|th)\s+(?:constitution(?:al)?\s+)?amendment"
    r"|amendment\s+(?:act|bill)"
    r"|(?:president|governor)\s+(?:gives\s+)?assents?|assents?\s+to\s+(?:the\s+)?\w+\s+bill|receives?\s+(?:presidential\s+)?assent"
    r"|(?:lok\s+sabha|rajya\s+sabha|parliament)\s+(?:passes|clears|approves)|bill\s+(?:passed|cleared)\s+(?:by|in)"
    r"|(?:act|acts|law|laws|code|codes|sanhita)\s+(?:(?:is|are)\s+)?(?:notified|comes?\s+into\s+(?:force|effect))"
    r"|ordinance\s+(?:promulgated|issued)|promulgates?\s+ordinance"
    r"|constitution\s+bench"
    r"|supreme\s+court\s+(?:strikes\s+down|upholds|quashes|rules|holds|declares|directs|sets\s+aside)"
    r"|delimitation|women'?s\s+reservation"
    r"|(?:ratif(?:y|ies|ied|ication)|signs?|signed)\s+(?:the\s+)?[\w\s-]{0,40}?(?:treaty|convention))",
    re.I,
)


def is_landmark(text: str) -> bool:
    return bool(LANDMARK_RE.search(text or ""))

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
EXCLUDE: crime, arrests, raids and accidents (unless they change a law or institution), political statements, protests, party matters and leaders' visits, opinions, speculation, film and celebrity news, daily market, gold and fuel prices, routine weather, temple crowds and darshan times, hyper-local civic news (a local road, an MLA's foundation stone, a ward-level event), routine league matches (keep finals, medals, records and firsts), anything not clearly verifiable.
QUALITY OVER QUANTITY: every story must answer "which syllabus topic, and what fact could be asked?". If you cannot name both, leave it out. A short list of strong stories is better than a full list.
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


# Regional papers whose full article can stand alone for an AP / Telangana story
# only (the backup feeds above; owner's choice, 18 Dec 2026).
STATE_TRUSTED_SOLO_OUTLETS = ("deccanchronicle.com", "thehansindia.com")


def is_state_trusted_solo(domain: str) -> bool:
    d = domain_of(domain)
    return bool(d) and any(d == t or d.endswith("." + t) for t in STATE_TRUSTED_SOLO_OUTLETS)


def source_ok(pick: dict, sources: set[str]) -> bool:
    """An official release, two different outlets, one trusted national paper, or (for
    a state story) one trusted regional paper."""
    return bool(pick.get("official") or any(is_official(d) for d in sources)
                or len(sources) >= 2 or any(is_trusted_solo(d) for d in sources)
                or (pick.get("region") == "state" and any(is_state_trusted_solo(d) for d in sources)))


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
    model: str = ""        # the model name that answered
    in_tokens: int = 0
    out_tokens: int = 0    # includes thinking tokens (billed as output)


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
                meta = getattr(resp, "usage_metadata", None)
                return LLMResult(
                    text=resp.text or "",
                    model=name,
                    in_tokens=int(getattr(meta, "prompt_token_count", 0) or 0),
                    out_tokens=int(getattr(meta, "candidates_token_count", 0) or 0)
                    + int(getattr(meta, "thoughts_token_count", 0) or 0),
                )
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


# How the server asks for feeds and articles. Some news sites answer a request
# without Accept / Accept-Language headers with an error page.
FEED_HEADERS = {
    "User-Agent": "Mozilla/5.0 (compatible; ParikshaGPT-CA/1.0; +https://parikshagpt.in)",
    "Accept": "application/rss+xml, application/atom+xml, application/xml;q=0.9, text/xml;q=0.9, text/html;q=0.8, */*;q=0.5",
    "Accept-Language": "en-IN,en;q=0.9",
}
# Used for BROWSER_HOSTS, and by probe_feeds() to tell "this site refuses our
# client" apart from "this site cannot be reached from the server".
BROWSER_HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-IN,en;q=0.9",
}
# Sites that refuse FEED_HEADERS but serve the same public feed to a browser.
# Checked from the live server with /ca/feeds-check on 13 Dec 2026: pib.gov.in
# gave HTTP 403 to FEED_HEADERS and its 20 releases to BROWSER_HEADERS.
BROWSER_HOSTS = ("pib.gov.in",)
# Sites that refuse the Cloud Run server whatever it sends (Indian Express: HTTP 403
# with both header sets) but answer the database server. They are fetched through
# the database: migrations/20261214_ca_feed_relay_sync.sql, which allows only these
# hosts. The API stops any database call after 8 s, so a relay fetch gets 7 s.
RELAY_HOSTS = ("indianexpress.com",)
RELAY_TIMEOUT_S = 7.0

Rpc = Callable[[str, dict], Any]


def _host_in(url: str, hosts: tuple[str, ...]) -> bool:
    try:
        host = (urlparse(url).hostname or "").lower()
    except ValueError:
        return False
    return any(host == h or host.endswith("." + h) for h in hosts)


def headers_for(url: str) -> dict:
    """FEED_HEADERS, or BROWSER_HEADERS for a BROWSER_HOSTS site or one of its subdomains."""
    return BROWSER_HEADERS if _host_in(url, BROWSER_HOSTS) else FEED_HEADERS

_fetch_note = threading.local()


def http_fetch(url: str, timeout: float = 10.0, headers: Optional[dict] = None) -> tuple[Optional[str], str]:
    """(body, '') on HTTP 200, else (None, why): 'HTTP 403', 'timed out', 'could not connect: ...'."""
    import httpx

    try:
        resp = httpx.get(url, timeout=timeout, follow_redirects=True, headers=headers or headers_for(url))
    except httpx.TimeoutException:
        return None, "timed out"
    except httpx.ConnectError as exc:
        return None, f"could not connect: {str(exc)[:120] or type(exc).__name__}"
    except Exception as exc:
        return None, f"{type(exc).__name__}: {str(exc)[:120]}"
    if resp.status_code != 200:
        return None, f"HTTP {resp.status_code}"
    return resp.text, ""


def http_get(url: str, timeout: float = 10.0) -> Optional[str]:
    body, why = http_fetch(url, timeout)
    _fetch_note.error = why
    return body


def last_fetch_error() -> str:
    """Why the last http_get on this thread returned nothing ('' if it did not fail or is unknown)."""
    return getattr(_fetch_note, "error", "") or ""


def relay_fetch(url: str, rpc: Rpc, timeout: float = 10.0) -> tuple[Optional[str], str]:
    """Fetch url through the database relay: (body, '') on HTTP 200, else (None, why).
    rpc(name, params) calls a Supabase function and returns its data."""
    try:
        rows = rpc("ca_relay_fetch", {"p_url": url, "p_headers": BROWSER_HEADERS,
                                      "p_timeout_ms": int(min(timeout, RELAY_TIMEOUT_S) * 1000)})
    except Exception as exc:
        return None, f"relay: {type(exc).__name__}: {str(exc)[:100]}"
    row = rows[0] if isinstance(rows, list) and rows else rows if isinstance(rows, dict) else {}
    if row.get("error_msg"):
        return None, f"relay: {str(row['error_msg'])[:120]}"
    if row.get("status_code") != 200:
        return None, f"relay: HTTP {row.get('status_code')}"
    if not row.get("content"):
        return None, "relay: empty answer"
    return row["content"], ""


def make_get(rpc: Optional[Rpc] = None) -> HttpGet:
    """http_get, except that RELAY_HOSTS addresses go through the database relay when
    rpc is given. last_fetch_error() works for both."""
    if rpc is None:
        return http_get

    def get(url: str, timeout: float = 10.0) -> Optional[str]:
        if not _host_in(url, RELAY_HOSTS):
            return http_get(url, timeout)
        body, why = relay_fetch(url, rpc, timeout)
        _fetch_note.error = why
        return body

    return get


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


_ITEM_RE = re.compile(r"<(item|entry)\b[^>]*>(.*?)</\1\s*>", re.S | re.I)
_FIELD_RE = re.compile(r"<([A-Za-z][\w:.-]*)\b([^>]*?)(?:/>|>(.*?)</\1\s*>)", re.S)
_CDATA_RE = re.compile(r"^\s*<!\[CDATA\[(.*?)\]\]>\s*$", re.S)


def _attr(attrs: str, name: str) -> str:
    m = re.search(name + r"""\s*=\s*["']([^"']+)["']""", attrs or "")
    return html.unescape(m.group(1)) if m else ""


def _feed_fields_strict(xml_text: str) -> Optional[list[dict]]:
    """Fields of each item, or None when the feed is not well-formed XML."""
    try:
        root = ET.fromstring(xml_text.encode("utf-8") if isinstance(xml_text, str) else xml_text)
    except ET.ParseError:
        return None
    out = []
    for node in root.iter():
        if node.tag.rsplit("}", 1)[-1] not in ("item", "entry"):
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
        out.append(fields)
    return out


def _feed_fields_loose(xml_text: str) -> list[dict]:
    """Item fields read with patterns, for feeds that are not valid XML (a stray '&'
    or an unclosed tag would otherwise lose the whole feed)."""
    out = []
    for item in _ITEM_RE.finditer(xml_text or ""):
        fields: dict[str, str] = {}
        for f in _FIELD_RE.finditer(item.group(2)):
            name = f.group(1).rsplit(":", 1)[-1]
            attrs, body = f.group(2) or "", f.group(3) or ""
            cdata = _CDATA_RE.match(body)
            body = cdata.group(1) if cdata else body
            if name == "link" and _attr(attrs, "href"):
                fields.setdefault("link", _attr(attrs, "href"))
            elif name == "source" and _attr(attrs, "url"):
                fields.setdefault("outlet", _attr(attrs, "url"))
                fields.setdefault("outlet_name", html.unescape(body))
            elif body.strip():
                fields.setdefault(name, html.unescape(body).strip() if name == "link" else body)
        out.append(fields)
    return out


def parse_feed(xml_text: str, source: str, kind: str) -> list[dict]:
    """Items from an RSS or Atom feed: title, summary, url, source, kind, published (ISO or '')."""
    if not xml_text:
        return []
    all_fields = _feed_fields_strict(xml_text)
    if all_fields is None:
        all_fields = _feed_fields_loose(xml_text if isinstance(xml_text, str) else xml_text.decode("utf-8", "replace"))
    items = []
    for fields in all_fields:
        title = clean_text(fields.get("title"), 220)
        if not title:
            continue
        published = _parse_date(fields.get("pubDate") or fields.get("published") or fields.get("updated")
                                or fields.get("date") or "")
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


def collect_feed_items(feeds: list[tuple[str, str, str]], day: date,
                       get: HttpGet) -> tuple[list[dict], dict, dict]:
    """All items from the day's news window, a count per feed, and why a feed gave nothing."""
    start, end = news_window(day)
    report: dict[str, int] = {}
    errors: dict[str, str] = {}

    def one(feed: tuple[str, str, str]) -> list[dict]:
        name, url, kind = feed
        _fetch_note.error = ""
        body = get(url, 12.0)
        why = last_fetch_error()
        for alt in FEED_FALLBACKS.get(name, []) if not body else []:
            body = get(alt, 12.0)
            if body:
                break
        if not body:
            report[name] = 0
            errors[name] = f"no response ({why})" if why else "no response (site down, or it refused the server)"
            return []
        rows = parse_feed(body, name, kind)
        if not rows:
            errors[name] = f"no items could be read ({len(body)} characters received)"
        kept = []
        parts = BACKUP_URL_PARTS.get(name)
        for row in rows:
            when = _parse_date(row["published"]) if row["published"] else None
            if when is not None and not (start <= when <= end):
                continue
            if parts and not any(p in (row.get("url") or "") for p in parts):
                continue
            kept.append(row)
        report[name] = len(kept)
        return kept

    with ThreadPoolExecutor(max_workers=6) as pool:
        batches = list(pool.map(one, feeds))
    return [row for batch in batches for row in batch], report, errors


def region_of(row: dict) -> str:
    """'state' for Andhra Pradesh / Telangana news, else 'national'."""
    if row.get("source") in STATE_FEEDS or STATE_WORDS.search(row.get("title") or ""):
        return "state"
    return "national"


def merge_candidates(rows: list[dict]) -> list[dict]:
    """Drop duplicate titles, split national and state news, and take items from every
    feed in turn (official feeds first) so that one busy feed cannot fill the list."""
    seen: set[str] = set()
    queues: dict[tuple[str, str], list[dict]] = {}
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
        region = region_of(row)
        queues.setdefault((region, row.get("source") or ""), []).append({**row, "domains": domains, "region": region})
    merged: list[dict] = []
    for region in REGIONS:
        lists = [list(q) for (r, _), q in queues.items() if r == region]
        lists.sort(key=lambda q: 0 if q[0].get("kind") == "official" else 1)
        taken: list[dict] = []
        cap = MAX_CANDIDATES[region]
        while len(taken) < cap and any(lists):
            for q in lists:
                if q and len(taken) < cap:
                    taken.append(q.pop(0))
        merged.extend(taken)
    for i, row in enumerate(merged, 1):
        row["id"] = f"c{i}"
    return merged


def step_collect(state: dict, day: date, *, get: HttpGet, feeds=None) -> dict:
    feed_rows, feed_report, feed_errors = collect_feed_items(feeds or DEFAULT_FEEDS, day, get)
    candidates = merge_candidates(feed_rows)
    if len(candidates) < 5:
        raise RuntimeError(f"only {len(candidates)} news items found")
    for name, why in feed_errors.items():
        print(f"[ca] feed '{name}': {why}")
    return {**state, "candidates": candidates, "collect_report": feed_report, "feed_errors": feed_errors}


# Extra addresses tried by probe_feeds(), next to every direct feed, to find out how
# a failing site can be reached from the server.
PROBE_EXTRAS: list[tuple[str, str]] = [
    ("PIB without www", "https://pib.gov.in/RssMain.aspx?ModId=6&Lang=1&Regid=3"),
    ("PIB home page", "https://pib.gov.in/"),
    ("Indian Express main feed", "https://indianexpress.com/feed/"),
    ("Indian Express home page", "https://indianexpress.com/"),
    ("Google News PIB search", "https://news.google.com/rss/search?q=site%3Apib.gov.in+when:1d&hl=en-IN&gl=IN&ceid=IN:en"),
    # Possible extra official national sources (their stories already reach us
    # through Google News, headline only).
    ("DD News feed", "https://ddnews.gov.in/en/feed/"),
    ("All India Radio feed", "https://www.newsonair.gov.in/feed/"),
]


def probe_feeds(timeout: float = 12.0, rpc: Optional[Rpc] = None) -> list[dict]:
    """Fetch every direct feed (and PROBE_EXTRAS) from this server, once with the normal
    feed headers and once with a browser's, plus through the database relay for
    RELAY_HOSTS when rpc is given, and say what happened. Read-only; the addresses
    are fixed here, never taken from the request."""
    targets = [(name, url) for name, url, _ in DEFAULT_FEEDS + BACKUP_STATE_FEEDS if "news.google.com" not in url] + PROBE_EXTRAS
    jobs = [(name, url, variant, headers) for name, url in targets
            for variant, headers in (("feed", FEED_HEADERS), ("browser", BROWSER_HEADERS))]
    if rpc is not None:
        jobs += [(name, url, "relay", BROWSER_HEADERS) for name, url in targets if _host_in(url, RELAY_HOSTS)]

    def one(job: tuple[str, str, str, dict]) -> dict:
        name, url, variant, headers = job
        started = time.monotonic()
        if variant == "relay":
            body, why = relay_fetch(url, rpc, timeout)
        else:
            body, why = http_fetch(url, timeout, headers)
        out = {"feed": name, "url": url, "headers": variant, "result": why or "ok",
               "ms": int((time.monotonic() - started) * 1000), "chars": len(body or "")}
        if body and "<" in body[:200]:
            out["items"] = len(parse_feed(body, name, "news"))
        return out

    with ThreadPoolExecutor(max_workers=8) as pool:
        return list(pool.map(one, jobs))


# ── step 2: select ───────────────────────────────────────────────────────────

REGION_BRIEF = {
    "national": """Pick NATIONAL and INTERNATIONAL stories only (Andhra Pradesh and Telangana stories are picked separately, skip them here).
Return up to {want} different stories, best first, score 6 or more; never add a weak story to fill the list. Cover the whole day: Union Cabinet and ministries, schemes, polity, bills and judgments, economy, RBI and banking, international relations and summits, environment and species, science, health and space, defence, reports and indices, and two or three quick facts (awards, appointments, sports, important days).
COVERAGE: when the day has them, the list must include at least 2 Polity & Governance stories (constitutional amendments, bills, acts, ordinances, judgments, constitutional and statutory bodies), 2 International relations, 1-2 Environment, 1 Defence and security and 2 Economy. No single category should take more than 4 places.
LANDMARKS FIRST: a constitutional amendment, the President's assent to a bill, a bill passed by Parliament, an act or ordinance coming into force, a Supreme Court Constitution Bench or law-changing judgment, delimitation, or a treaty signed or ratified by India is always picked, with score 9 or 10. Candidates with "landmark": true probably are one; check the headline.""",
    "state": """Pick ANDHRA PRADESH and TELANGANA stories only (national stories are picked separately, skip them here).
Return up to {want} different stories, best first, score 6 or more, about half from each state when both have news; never add a weak story to fill the list: state schemes, Cabinet decisions, budgets and finances, projects, irrigation and infrastructure, MoUs and investments, institutions and appointments, culture, heritage, firsts and records.""",
}


def select_prompt(candidates: list[dict], profile: dict, recent_headlines: list[str],
                  region: str = "national", want: int = SHORTLIST_NATIONAL) -> str:
    lines = []
    for c in candidates:
        line = {"id": c["id"], "title": c["title"], "summary": c.get("summary", "")[:280], "source": c.get("source", ""),
                "full": has_full_text(c)}
        if is_landmark(c["title"]):
            line["landmark"] = True
        lines.append(json.dumps(line, ensure_ascii=False))
    mix = ", ".join(f"{k}: {v}" for k, v in (profile.get("mix") or {}).items())
    examples = "\n".join(f"- {q}" for q in (profile.get("examples") or [])[:20])
    recent = "\n".join(f"- {h}" for h in recent_headlines[:60]) or "- (none)"
    cats = ", ".join(CATEGORIES)
    brief = REGION_BRIEF[region].format(want=want)
    return f"""You choose today's current affairs for APPSC, TGPSC and UPSC aspirants. Be strict: only items likely to be asked.

{RULES}
How often each area appeared in real APPSC/TSPSC/Police current-affairs questions: {mix}
Real past questions (this is the level and type of fact that gets asked):
{examples}

Already covered in the last 7 days (skip unless there is a genuinely new development):
{recent}

{brief}

Score every candidate 0-10 for exam likelihood: direct-question potential (scheme, appointment, treaty, index rank, first/record), link to a static syllabus topic, AP/Telangana relevance, new today.
9-10: a fact very likely to be asked (landmark law or judgment, new scheme, treaty, index rank, first or record). 7-8: clear syllabus topic with a fact that can be asked. 6: useful but less likely. 5 or less: not exam material, leave it out. Put candidates that are the same story into one pick. A candidate with "full": false has only a headline: for the same story always add a "full": true candidate to the pick, and prefer stories that have one.
Return ONLY JSON:
{{"picks": [{{"ids": ["c3", "c17"], "score": 9, "category": one of [{cats}], "tags": ["UPSC","APPSC","TGPSC","Police"], "why": "syllabus topic: the fact that can be asked"}}]}}

Candidates:
""" + "\n".join(lines)


def has_full_text(candidate: dict) -> bool:
    """True when the article itself can be fetched (Google News links cannot)."""
    url = candidate.get("url") or ""
    return bool(url) and "news.google.com" not in url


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


def _select_region(region: str, candidates: list[dict], *, llm: LLM, profile: dict,
                   recent_headlines: list[str], model: str, want: int) -> list[dict]:
    pool = [c for c in candidates if c.get("region", "national") == region]
    if not pool:
        return []
    by_id = {c["id"]: c for c in pool}
    res = llm(select_prompt(pool, profile, recent_headlines, region, want), model=model, json_mode=True,
              temperature=0.1, max_tokens=8192, thinking=0)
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
        if not ids or score < MIN_PICK_SCORE or category not in CATEGORIES:
            continue
        used.update(ids)
        members = [by_id[i] for i in ids]
        # The article that can be fetched goes first: it becomes the evidence.
        members.sort(key=lambda m: 0 if has_full_text(m) else 1)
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
            "region": region,
        })
        if len(picks) >= want:
            break
    return picks


def backup_state_candidates(candidates: list[dict], day: date, get: HttpGet,
                            feeds: Optional[list[tuple[str, str, str]]] = None) -> tuple[list[dict], dict, dict]:
    """AP / Telangana stories from the backup regional feeds that are not already
    candidates (same title), numbered on from the existing candidates."""
    rows, report, errors = collect_feed_items(feeds or BACKUP_STATE_FEEDS, day, get)
    seen = {norm_title(c.get("title") or "") for c in candidates}
    out: list[dict] = []
    for row in merge_candidates(rows):
        key = norm_title(row["title"])
        if not key or key in seen:
            continue
        seen.add(key)
        out.append({**row, "region": "state"})
    out = out[: MAX_CANDIDATES["state"]]
    for i, row in enumerate(out, len(candidates) + 1):
        row["id"] = f"c{i}"
    return out, report, errors


def step_select(state: dict, *, llm: LLM, get: HttpGet, profile: dict, recent_headlines: list[str], model: str,
                day: Optional[date] = None, backup_feeds: Optional[list[tuple[str, str, str]]] = None) -> dict:
    candidates = state.get("candidates") or []
    wants = {"national": SHORTLIST_NATIONAL, "state": SHORTLIST_STATE}
    errors: dict[str, str] = {}

    def run(region: str) -> list[dict]:
        try:
            return _select_region(region, candidates, llm=llm, profile=profile, recent_headlines=recent_headlines,
                                  model=model, want=wants[region])
        except Exception as exc:  # one side failing still leaves the other
            errors[region] = str(exc)[:200]
            return []

    with ThreadPoolExecutor(max_workers=2) as pool:
        national, state_picks = pool.map(run, REGIONS)
    backup: dict[str, Any] = {}
    if day is not None and "state" not in errors and len(state_picks) < STATE_BACKUP_BELOW:
        # A thin state day: read Deccan Chronicle and Hans India and pick again from
        # their stories alone, skipping what is already picked.
        extra, report, feed_errs = backup_state_candidates(candidates, day, get, backup_feeds)
        backup = {"used": True, "candidates": len(extra), "feeds": report}
        if feed_errs:
            backup["feed_errors"] = feed_errs
        if extra:
            taken = [p["members"][0]["title"] for p in state_picks]
            try:
                more = _select_region("state", extra, llm=llm, profile=profile,
                                      recent_headlines=taken + list(recent_headlines), model=model,
                                      want=SHORTLIST_STATE - len(state_picks))
            except Exception as exc:
                errors["state_backup"] = str(exc)[:200]
                more = []
            state_picks = state_picks + more
            backup["picks"] = len(more)
            candidates = candidates + extra
    # Best first; on equal scores a state story goes first (students' home syllabus).
    picks = sorted(national + state_picks, key=lambda p: (-p["score"], 0 if p["region"] == "state" else 1))
    if len(picks) < MIN_CARDS_TO_PUBLISH:
        why = f" ({'; '.join(f'{k}: {v}' for k, v in errors.items())})" if errors else ""
        raise RuntimeError(f"only {len(picks)} exam-relevant items{why}")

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
            "region": pick["region"],
            "tags": pick["tags"],
            "title": pick["members"][0]["title"],
            "domains": pick["domains"],
            "official": any(m.get("kind") == "official" for m in pick["members"]) or any(is_official(d) for d in pick["domains"]),
            "landmark": any(is_landmark(m["title"]) for m in pick["members"]),
            "urls": [m["url"] for m in pick["members"] if m.get("url")][:4],
            "evidence": evidence,
        })
    out = {**state, "picks": shortlisted}
    if backup:
        out["candidates"] = candidates
        out["state_backup"] = backup
    if errors:
        out["select_errors"] = errors
    return out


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

Write one card for every item below that has enough clear facts (skip an item only if its evidence is thin). Keep the order: best first.
- headline: plain, factual, at most 90 characters
- summary: one sentence (at most 28 words) saying what happened
- facts: 2 to 4 bullets, one fact each, at most 25 words each. Wrap the 1-2 words to memorise in **double asterisks**.
- key_fact: the single number, date, rank or name to remember, as {{"label": "short label", "value": "short value"}}, e.g. {{"label": "Outlay", "value": "₹1,500 crore"}}. It must add something the headline does not say: never the headline's own scheme, body or event name. Pick the figure, date, body, place or term most likely to be asked. Omit it if there is none.
- exam_angle: one line (at most 20 words) on how it can be asked and what to remember. Name the syllabus hook. Never write "important for exams".
- static_link: optional background line connecting it to a static fact (e.g. an Article, the body that publishes an index, where a place is). Only if the evidence states it; otherwise leave it empty.
- syllabus: the one static syllabus area this news connects to, as {{"subject": "...", "topic": "..."}}, chosen ONLY from this list (subject: topics): {syllabus}. Omit it if none fits well.
- mains_question: only when the news suits a descriptive answer (policy, governance, economy, environment, international relations, AP or Telangana development): one Group 1 / UPSC Mains-style question, at most 30 words, starting with Discuss, Examine, Analyse, Explain or Critically evaluate. Otherwise "". Skip it for appointments, awards, sports and days.
- context_topics: 1 to 3 English Wikipedia article titles for the concepts a student must understand to make sense of this news: the idea, scheme, body or term behind it, not the news event itself. E.g. a repo rate decision: ["Repurchase agreement", "Cash reserve ratio", "Statutory liquidity ratio"]; a green hydrogen hub: ["Green hydrogen", "National Green Hydrogen Mission"].
- category: one of [{cats}]; tags: from the pick, adjust only if clearly wrong.
Copy every number exactly as written in the evidence (same digits and units). Write in your own words: no outlet names, no "according to", no links. Neutral tone.

Then write one MCQ for each card (a later check keeps the best {MAX_MCQS}): four plausible options A-D, one correct answer, a one-line explanation, and the card's pid.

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


def _write_batch(picks: list[dict], llm: LLM, model: str) -> tuple[list[dict], list[dict]]:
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
    by_card = {c["pid"]: c for c in cards}
    mcqs: list[dict] = []
    for raw in (data.get("mcqs") if isinstance(data, dict) else []) or []:
        if not isinstance(raw, dict):
            continue
        card = by_card.get(str(raw.get("pid") or ""))
        if not card or any(m["pid"] == card["pid"] for m in mcqs):
            continue
        mcq = _mcq_from_raw(raw, card, by_pid[card["pid"]]["evidence"])
        if mcq:
            mcqs.append(mcq)
    return cards, mcqs


def step_write(state: dict, *, llm: LLM, model: str) -> dict:
    """Cards in batches of WRITE_BATCH picks. A batch whose call fails or whose reply has
    no usable card is tried once more (12 Dec 2026 lost two of three batches); a batch
    that still fails does not sink the day, and why it failed is kept in the stats."""
    picks = (state.get("picks") or [])[:WRITE_MAX]
    batches = [picks[i:i + WRITE_BATCH] for i in range(0, len(picks), WRITE_BATCH)]
    errors: list[str] = []

    def run(batch: list[dict]) -> tuple[list[dict], list[dict]]:
        problem = ""
        for _ in range(2):
            try:
                cards, mcqs = _write_batch(batch, llm, model)
            except Exception as exc:
                problem = str(exc)[:200]
                continue
            if cards:
                return cards, mcqs
            problem = "reply had no usable cards"
        errors.append(problem)
        return [], []

    with ThreadPoolExecutor(max_workers=3) as pool:
        results = list(pool.map(run, batches))
    cards = [c for batch_cards, _ in results for c in batch_cards]
    mcqs = [m for _, batch_mcqs in results for m in batch_mcqs]
    if len(cards) < MIN_CARDS_TO_PUBLISH:
        why = f" ({'; '.join(errors)})" if errors else ""
        raise RuntimeError(f"only {len(cards)} cards passed the evidence check{why}")
    return {**state, "cards": cards, "mcqs": mcqs, "written_count": len(cards), "write_errors": errors}


# ── choosing the day's mix ───────────────────────────────────────────────────

def card_region(card: dict, pick: Optional[dict]) -> str:
    if card.get("category") in STATE_CATEGORIES:
        return "state"
    if (pick or {}).get("region") == "state" and "UPSC" not in (card.get("tags") or []):
        return "state"
    return "national"


def card_is_landmark(card: dict, pick: Optional[dict]) -> bool:
    return bool((pick or {}).get("landmark")) or is_landmark(card.get("headline") or "")


def _balanced(ranked: list[dict], picks: dict[str, dict], limit: int) -> list[dict]:
    """Up to `limit` cards from one region, best first, but: constitutional and legal
    landmarks always (at most MAX_LANDMARKS), then the best card of each MUST_COVER
    area that has one, then the best card of every other area, then the rest with at
    most MAX_PER_CATEGORY per area. Only when that leaves the list short are more
    cards of a crowded area taken."""
    chosen: list[dict] = []

    def take(card: dict) -> None:
        if len(chosen) < limit and card not in chosen:
            chosen.append(card)

    for card in [c for c in ranked if card_is_landmark(c, picks.get(c["pid"]))][:MAX_LANDMARKS]:
        take(card)
    for area in MUST_COVER:
        if not any(c.get("category") == area for c in chosen):
            best = next((c for c in ranked if c.get("category") == area and c not in chosen), None)
            if best is not None:
                take(best)
    for card in ranked:                     # one of every other area first ...
        if not any(c.get("category") == card.get("category") for c in chosen):
            take(card)
    for card in ranked:                     # ... then seconds
        if sum(c.get("category") == card.get("category") for c in chosen) < MAX_PER_CATEGORY:
            take(card)
    for card in ranked:
        take(card)
    return chosen


def choose_final(cards: list[dict], picks: dict[str, dict]) -> list[dict]:
    """Up to NATIONAL_CARDS national and STATE_CARDS state cards (see _balanced). When
    one side is short, the best spare cards of the other side with a pick score of
    FILL_MIN_SCORE or more fill in up to TARGET_CARDS. Landmarks are shown first, then the rest in pick order."""
    order = {pid: i for i, pid in enumerate(picks)}
    ranked = sorted(cards, key=lambda c: order.get(c["pid"], len(order)))
    national = [c for c in ranked if card_region(c, picks.get(c["pid"])) == "national"]
    state = [c for c in ranked if card_region(c, picks.get(c["pid"])) == "state"]
    chosen = _balanced(national, picks, NATIONAL_CARDS) + _balanced(state, picks, STATE_CARDS)
    for card in [c for c in ranked if c not in chosen]:
        if len(chosen) >= TARGET_CARDS:
            break
        # Only a strong story fills a gap; a thin day publishes fewer cards.
        if float((picks.get(card["pid"]) or {}).get("score") or 0) >= FILL_MIN_SCORE:
            chosen.append(card)
    chosen.sort(key=lambda c: (0 if card_is_landmark(c, picks.get(c["pid"])) else 1, order.get(c["pid"], len(order))))
    return chosen[:MAX_CARDS]


def _context_candidates(cards: list[dict], picks: dict[str, dict]) -> set[str]:
    """pids of the cards likely to be published (choose_final), plus a few spares per
    region in pick order, that get background."""
    order = {pid: i for i, pid in enumerate(picks)}
    out = {c["pid"] for c in choose_final(cards, picks)}
    spare = dict(CONTEXT_SPARE)
    for card in sorted(cards, key=lambda c: order.get(c["pid"], len(order))):
        region = card_region(card, picks.get(card["pid"]))
        if card["pid"] not in out and spare[region] > 0:
            spare[region] -= 1
            out.add(card["pid"])
    return out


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

    wanted = _context_candidates(cards, picks)

    def build(card: dict) -> tuple[Optional[dict], str]:
        if card["pid"] not in wanted:
            return None, ""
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

    with ThreadPoolExecutor(max_workers=6) as pool:
        passed = [c for c in pool.map(check, cards) if c]
    checked = choose_final(passed, picks)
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
    mix = Counter(card_region(c, picks.get(c["pid"])) for c in checked)
    # The Wikipedia text has done its job; keep the saved progress small.
    return {
        **{k: v for k, v in state.items() if k != "refs"},
        "cards": checked,
        "mcqs": mcqs[:MAX_MCQS],
        "mix": {"national": mix.get("national", 0), "state": mix.get("state", 0),
                "passed_check": len(passed)},
        "dropped": dict(Counter(reasons)),
    }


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
    backup_feeds: Optional[list[tuple[str, str, str]]] = None   # thin state days (BACKUP_STATE_FEEDS)


# US$ per million tokens (input, output), by model-name prefix; the longest matching
# prefix wins. Vertex AI list prices at the time of writing; override with
# CA_PRICE_<PREFIX>="in,out" if Google changes them. Used only for the cost estimate
# saved with each edition.
MODEL_PRICES_USD: dict[str, tuple[float, float]] = {
    "gemini-2.0-flash-lite": (0.075, 0.30),
    "gemini-2.0-flash": (0.10, 0.40),
    "gemini-2.5-flash-lite": (0.10, 0.40),
    "gemini-2.5-flash": (0.30, 2.50),
    "gemini-3": (0.50, 3.00),
    "gemini-3-flash-lite": (0.25, 1.50),
    "gemini-3.1-flash-lite": (0.25, 1.50),
    "gemini-3.5-flash-lite": (0.25, 1.50),
}


def _price_for(model: str) -> tuple[float, float]:
    name = (model or "").lower()
    best = ""
    for prefix in MODEL_PRICES_USD:
        if name.startswith(prefix) and len(prefix) > len(best):
            best = prefix
    if best:
        override = os.getenv("CA_PRICE_" + re.sub(r"[^A-Z0-9]", "_", best.upper()), "")
        try:
            a, b = (float(x) for x in override.split(","))
            return a, b
        except ValueError:
            return MODEL_PRICES_USD[best]
    return (0.25, 1.50) if "lite" in name else (0.50, 3.00)  # unknown name: assume the newer price


def usage_cost_inr(usage: dict) -> float:
    """Estimated Gemini cost of a build in rupees, from its token counts."""
    try:
        rate = float(os.getenv("CA_USD_INR", "88") or 88)
    except ValueError:
        rate = 88.0
    usd = 0.0
    for model, u in (usage or {}).items():
        p_in, p_out = _price_for(model)
        usd += (int(u.get("in") or 0) * p_in + int(u.get("out") or 0) * p_out) / 1_000_000
    return round(usd * rate, 2)


def _metered(llm: LLM, usage: dict, lock: threading.Lock) -> LLM:
    """The same model call, also adding its token counts to `usage` (per model name)."""
    def call(prompt: str, **kw: Any) -> LLMResult:
        res = llm(prompt, **kw)
        name = getattr(res, "model", "") or str(kw.get("model") or "unknown")
        with lock:
            row = usage.setdefault(name, {"calls": 0, "in": 0, "out": 0})
            row["calls"] += 1
            row["in"] += int(getattr(res, "in_tokens", 0) or 0)
            row["out"] += int(getattr(res, "out_tokens", 0) or 0)
        return res
    return call


def run_stage(stage: str, state: dict, day: date, deps: Deps) -> dict:
    usage = {k: dict(v) for k, v in (state.get("usage") or {}).items()}
    llm = _metered(deps.llm, usage, threading.Lock())
    if stage == "collect":
        out = step_collect(state, day, get=deps.get, feeds=deps.feeds)
    elif stage == "select":
        out = step_select(state, llm=llm, get=deps.get, profile=deps.profile,
                          recent_headlines=deps.recent_headlines, model=deps.filter_model, day=day,
                          backup_feeds=deps.backup_feeds)
    elif stage == "write":
        out = step_write(state, llm=llm, model=deps.writer_model)
    elif stage == "context":
        out = step_context(state, llm=llm, get=deps.get, model=deps.writer_model)
    elif stage == "verify":
        out = step_verify(state, llm=llm, model=deps.filter_model)
    elif stage == "translate":
        out = step_translate(state, llm=llm, model=deps.writer_model)
    else:
        raise ValueError(f"unknown stage {stage}")
    return {**out, "usage": usage}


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
    """ca_items and ca_mcqs rows from a finished state.

    Only ranks the database accepts (cards 1-MAX_CARDS, quiz 1-MAX_MCQS) are kept, so
    one extra card can never make the whole day fail to save."""
    te_cards = state.get("te_cards") or {}
    te_mcqs = state.get("te_mcqs") or {}
    cards = [c for c in state.get("cards") or [] if 1 <= int(c.get("rank") or 0) <= MAX_CARDS]
    kept_ranks = {int(c["rank"]) for c in cards}
    items = []
    for c in cards:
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
        if not 1 <= int(m.get("rank") or 0) <= MAX_MCQS:
            continue
        if m.get("item_rank") is not None and int(m["item_rank"]) not in kept_ranks:
            continue
        mcqs.append({
            "edition_date": day.isoformat(),
            "rank": m["rank"],
            "item_rank": m.get("item_rank"),
            "answer": m["answer"],
            "en": {"question": m["question"], "options": m["options"], "explanation": m.get("explanation", "")},
            "te": te_mcqs.get(str(m["rank"])),
        })
    return items, mcqs
