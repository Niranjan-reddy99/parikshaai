"""
Database-First Question Retriever for ParikshaGPT.
CRITICAL GUARANTEE:
When suitable existing questions exist in the Supabase question bank,
this service retrieves and formats them directly.
GEMINI MUST NOT BE CALLED when suitable DB questions exist.
"""
import re
import json
import logging
from typing import List, Dict, Any, Optional

logger = logging.getLogger("ai_engine.question_retriever")

QUESTION_COLS = (
    "id, question_text, option_a, option_b, option_c, option_d, correct_answer, "
    "subject, topic, concept, exam_name, exam_year, examiner_trap, why_asked, "
    "canonical_subject, canonical_topic_family, canonical_subtopic_family, "
    "difficulty, pattern_tag, trap_tag, skill_tag, question_type"
)


# Noise patterns in database that represent exam booklet instructions, not real syllabus questions
INSTRUCTION_BOILERPLATE_PATTERNS = [
    r"discrepancy\s+between\s+english\s+and",
    r"in\s+bilingual\s+paper",
    r"shall\s+be\s+treated\s+as\s+final",
    r"invigilator",
    r"hall\s*ticket",
    r"omr\s*(?:answer\s*)?sheet",
    r"strictly\s+prohibited",
    r"use\s+of\s+calculators",
    r"cell\s+phones?(\s+or\s+any\s+other)?\s+electronic",
    r"electronic\s+gadgets",
    r"mathematical\s+tables",
    r"log\s+books?",
    r"pagers?",
    r"nominal\s+rolls",
    r"space\s+for\s+rough\s+work",
    r"rough\s+work",
    r"do\s+not\s+open\s+(?:this|the)\s+booklet",
    r"question\s+booklet\s+series",
    r"number\s+of\s+printed\s+pages",
    r"read\s+the\s+following\s+instructions",
    r"before\s+answering\s+the\s+questions",
    r"verify\s+that\s+the\s+booklet\s+contains",
]


APTITUDE_SUBJECTS = {
    "aptitude", "mental ability", "quantitative aptitude", "mathematics",
    "maths", "arithmetic", "reasoning", "logical reasoning", "data interpretation"
}

ENGLISH_LANGUAGE_SUBJECTS = {
    "english", "general english", "english language", "verbal ability",
    "reading comprehension", "grammar", "vocabulary", "english comprehension",
    "para jumbles", "sentence rearrangement", "cloze test", "error spotting"
}

GENERIC_CATEGORY_WORDS = {
    "revolt", "revolts", "force", "forces", "administration", "system", "model",
    "policy", "policies", "rights", "act", "acts", "plan", "plans", "movement",
    "movements", "war", "wars", "battle", "battles", "commission", "committee",
    "report", "amendment", "amendments", "sites", "site", "rulers", "ruler",
    "kings", "king", "dynasty", "period", "article", "articles", "rule", "rules",
    "provisions", "features", "critique", "structure", "structures", "prelims", "mains",
    "question", "questions", "topic", "topics", "subject", "subjects", "concept", "concepts",
    "theme", "themes", "chapter", "chapters", "lesson", "lessons", "syllabus", "notes"
}

DOMAIN_STEM_ALIASES = {
    # ── Ancient History ──────────────────────────────────────────────────────────
    "indus": ["indus", "indus valley", "harappa", "harappan", "harappans", "mohenjo", "mohenjodaro", "lothal", "kalibangan", "dholavira", "banawali", "chanhudaro"],
    "valley": ["valley", "indus", "indus valley", "harappa", "harappan"],
    "indus valley": ["indus valley", "harappan", "harappa", "mohenjodaro", "mohenjo", "lothal", "kalibangan", "dholavira"],
    "harappan": ["harappa", "harappan", "indus valley", "indus", "mohenjo", "mohenjodaro", "lothal", "kalibangan", "dholavira"],
    "harappa": ["harappa", "harappan", "indus valley", "indus", "mohenjo", "mohenjodaro", "lothal", "kalibangan", "dholavira"],
    "mohenjo": ["mohenjo", "mohenjodaro", "harappan", "harappa", "indus valley"],
    "mohenjodaro": ["mohenjodaro", "mohenjo", "harappan", "harappa", "indus valley"],
    "lothal": ["lothal", "harappan", "harappa", "indus valley"],
    "kalibangan": ["kalibangan", "harappan", "harappa", "indus valley"],
    "dholavira": ["dholavira", "harappan", "harappa", "indus valley"],
    "vedic": ["vedic", "veda", "rigveda", "later vedic", "sabha", "samiti", "ashvamedha", "upanishad"],
    "buddhism": ["buddhism", "buddhist", "buddha", "gautama", "hinayana", "mahayana", "theravada", "tripitaka", "vinaya", "sutta", "abhidhamma"],
    "buddhist": ["buddhist", "buddhism", "buddha", "gautama", "hinayana", "mahayana", "theravada"],
    "buddha": ["buddha", "buddhism", "buddhist", "gautama"],
    "jainism": ["jainism", "jain", "tirthankara", "mahavira", "digambara", "svetambara"],
    "jain": ["jain", "jainism", "tirthankara", "mahavira", "digambara", "svetambara"],
    "tirthankara": ["tirthankara", "jainism", "mahavira"],
    "mahavira": ["mahavira", "jainism", "tirthankara"],
    "mauryan": ["maurya", "mauryan", "ashoka", "chandragupta", "arthashastra", "megasthenes", "kautilya"],
    "maurya": ["maurya", "mauryan", "ashoka", "chandragupta", "arthashastra", "kautilya"],
    "ashoka": ["ashoka", "maurya", "mauryan", "dhamma", "edicts"],
    "gupta": ["gupta", "guptas", "samudragupta", "chandragupta", "kumargupta", "skandagupta"],
    "guptas": ["gupta", "guptas", "samudragupta", "chandragupta"],
    "sangam": ["sangam", "tolkappiyam", "chola", "chera", "pandya", "silappadikaram"],

    # ── Medieval History ────────────────────────────────────────────────────────
    "sultanate": ["sultanate", "delhi sultanate", "ilbari", "mamluk", "khilji", "khalji", "tughlaq", "sayyid", "lodi", "alauddin", "balban", "iltutmish"],
    "delhi sultanate": ["delhi sultanate", "sultanate", "khilji", "tughlaq", "lodi", "mamluk"],
    "mughal": ["mughal", "mughals", "akbar", "babur", "humayun", "jahangir", "shah jahan", "aurangzeb", "mansabdari"],
    "mughals": ["mughal", "mughals", "akbar", "babur", "humayun", "aurangzeb"],
    "maratha": ["maratha", "marathas", "shivaji", "peshwa", "chhatrapati", "ashtapradhan"],
    "marathas": ["maratha", "marathas", "shivaji", "peshwa"],
    "vijayanagara": ["vijayanagar", "vijayanagara", "krishnadevaraya", "hampi", "sangama", "tuluva"],
    "vijayanagar": ["vijayanagar", "vijayanagara", "krishnadevaraya", "hampi", "sangama", "tuluva"],
    "bhakti": ["bhakti", "sufi", "kabir", "guru nanak", "mirabai", "ramananda", "chaitanya"],

    # ── Modern History & Freedom Movement ──────────────────────────────────────
    "1857": ["1857", "sepoy mutiny", "mutiny", "revolt of 1857"],
    "mutiny": ["1857", "sepoy mutiny", "mutiny", "1857"],
    "swadeshi": ["swadeshi", "boycott", "partition of bengal", "1905", "curzon"],
    "non-cooperation": ["non-cooperation", "khilafat", "chauri chaura", "1920"],
    "civil disobedience": ["civil disobedience", "dandi march", "salt satyagraha", "round table", "gandhi-irwin"],
    "quit india": ["quit india", "do or die", "august kranti", "1942", "aruna asaf ali"],
    "reform": ["brahmo samaj", "arya samaj", "raja ram mohan roy", "dayanand", "ishwar chandra", "jyotirao phule"],

    # ── Indian Polity & Constitution ──────────────────────────────────────────
    "fundamental rights": ["fundamental rights", "article 21", "article 19", "article 14", "article 32", "writ", "habeas corpus", "part iii"],
    "dpsp": ["directive principles", "dpsp", "part iv", "article 44", "uniform civil code", "article 40"],
    "preamble": ["preamble", "secular", "socialist", "sovereign", "objective resolution", "kesavananda"],
    "parliament": ["parliament", "lok sabha", "rajya sabha", "speaker", "money bill", "joint sitting", "ordinance"],
    "judiciary": ["supreme court", "high court", "judicial review", "basic structure", "collegium", "curative petition"],
    "panchayati raj": ["panchayati raj", "73rd amendment", "74th amendment", "balwant rai", "ashok mehta", "gram sabha"],
    "amendment": ["amendment", "42nd amendment", "44th amendment", "article 368", "73rd amendment"],

    # ── Indian Economy ────────────────────────────────────────────────────────
    "monetary policy": ["monetary policy", "repo rate", "reverse repo", "rbi", "crr", "slr", "open market operations", "mpc"],
    "fiscal policy": ["fiscal policy", "fiscal deficit", "revenue deficit", "frbm", "budget", "taxation", "gst"],
    "inflation": ["inflation", "cpi", "wpi", "deflation", "stagflation", "headline inflation", "core inflation"],
    "banking": ["banking", "npa", "insolvency", "ibc", "basel", "priority sector", "rbi"],
    "bop": ["balance of payments", "bop", "current account", "capital account", "forex"],

    # ── Physical & Indian Geography ───────────────────────────────────────────
    "plate tectonics": ["plate tectonics", "continental drift", "seafloor spreading", "convergent", "divergent", "pangaea"],
    "monsoon": ["monsoon", "el nino", "la nina", "western disturbances", "coriolis", "jet stream", "itcz"],
    "earthquake": ["earthquake", "volcano", "seismic", "epicenter", "focus", "tsunami", "ring of fire"],

    # ── Regional / State PSCs (Telangana & Andhra Pradesh) ──────────────────────
    "salar jung": ["salar jung", "salarjung", "hali sikka", "zilabandi", "sadar-ul-mihams", "hyderabad"],
    "salarjung": ["salar jung", "salarjung", "hali sikka", "zilabandi", "sadar-ul-mihams", "hyderabad"],
    "nizam": ["nizam", "asaf jahi", "hyderabad", "salar jung", "operation polo"],
    "asaf jahi": ["asaf jahi", "nizam", "hyderabad"],
    "kakatiya": ["kakatiya", "kakatiyas", "rudrama devi", "prataparudra", "warangal", "orugallu", "motupalli", "ramappa"],
    "kakatiyas": ["kakatiya", "kakatiyas", "rudrama devi", "prataparudra", "warangal", "orugallu"],
    "qutb shahi": ["qutb shahi", "qutub shahi", "golconda", "charminar", "ibrahim qutb shah", "muhammad quli"],
    "1969": ["1969", "telangana praja samithi", "tps", "chenna reddy", "mulki rules", "bhargava committee"],
    "gentlemen": ["gentlemen's agreement", "gentlemen agreement", "1956", "telangana regional committee"],
    "satavahana": ["satavahana", "satavahanas", "gautamiputra satakarni", "amaravati", "hala"],
    "satavahanas": ["satavahana", "satavahanas", "gautamiputra satakarni", "amaravati", "hala"],
}


MATCH_PAIR_OPTION_RE = re.compile(
    r"\b[a-zA-Z0-9]+[\s\-–—:]+[a-zA-Z0-9]+(?:\s*,\s*[a-zA-Z0-9]+[\s\-–—:]+[a-zA-Z0-9]+){2,}",
    re.IGNORECASE
)


def clean_bilingual_mojibake(raw_text: str) -> str:
    """
    Cleans raw question text by removing regional-language mojibake
    (corrupted non-Unicode Telugu/Hindi ASCII font artifacts like '$oa.;u;o*SoS:...', 'EBffi', '?[fJ+,t').
    """
    if not raw_text:
        return ""

    lines = raw_text.splitlines()
    clean_lines = []

    for line in lines:
        # Pre-clean minor inline OCR typos on English terms
        line = re.sub(r"Ryatr[\W_]+ari", "Ryotwari", line, flags=re.IGNORECASE)
        line = re.sub(r"settlernent", "settlement", line, flags=re.IGNORECASE)
        stripped = line.strip()
        if not stripped:
            if clean_lines and clean_lines[-1] != "":
                clean_lines.append("")
            continue

        # Always preserve valid Markdown tables and internal match blocks
        if stripped.startswith("|") or "__MATCH__:" in stripped or stripped.startswith('"col') or stripped in ["{", "}"]:
            clean_lines.append(line)
            continue

        # Always preserve valid LaTeX math formulas ($...$ or LaTeX notation)
        if re.search(r"\\(?:times|div|frac|left|right|sqrt|overline|approx|circ|pm|neq|le|ge|alpha|beta|theta|pi|sum|int|prod)\b", stripped) or (
            re.search(r"\$\s*[-+]?[a-zA-Z0-9]+[\s\w\+\-\*\/\=\(\)\^\._]*\$", stripped) and not re.search(r"[\$;:,][a-zA-Z]{2,}[\$;:,]", stripped)
        ):
            clean_lines.append(line)
            continue

        # Check if line is the beginning of the corrupted regional language translation block:
        # Note: ampersand (&) and semicolon (;) are valid English punctuation in civil services options
        mojibake_chars = sum(1 for c in stripped if c in "$*+~^`#\ufffd")
        is_symbol_heavy = len(stripped) >= 15 and (mojibake_chars / len(stripped)) >= 0.25
        has_embedded_mojibake = bool(re.search(r"[a-zA-Z0-9][\$*~^][a-zA-Z0-9]", stripped) or re.search(r"[\$*~^]{2,}", stripped))
        tokens = stripped.split()
        corrupt_tokens = sum(1 for t in tokens if any(c in "$*~^" for c in t) and len(t) > 2)
        has_corrupt_tokens = corrupt_tokens >= 1 or (len(tokens) > 0 and corrupt_tokens / len(tokens) >= 0.3)
        is_isolated_garbage = (
            (bool(re.match(r"^[\W_]*[a-zA-Z]{1,2}[\W_]*$", stripped)) and not bool(re.match(r"^[A-D]\.$", stripped)))
            or bool(re.match(r"^[?\[\]\(\)\{\}\$*+~^:!\-\s]{2,}$", stripped))
            or (bool(re.match(r"^[A-Z]{3,}[^\w\s]*$", stripped)) and not any(kw in stripped for kw in ["UPSC", "APPSC", "TSPSC", "CSAT", "GOI", "RBI"]))
        )

        if is_symbol_heavy or has_embedded_mojibake or has_corrupt_tokens or is_isolated_garbage:
            # If we already collected a solid English question (3+ lines), the regional translation has started.
            # Truncate here to omit the duplicate regional translation.
            if len(clean_lines) >= 3:
                break
            continue

        clean_lines.append(line)

    result = "\n".join(clean_lines).strip()
    return re.sub(r"\n{3,}", "\n\n", result)


def extract_anchor_entity(prompt: str) -> Optional[str]:
    """
    Identifies the non-negotiable primary entity in a search query.
    E.g.:
      '1857 revolt' -> '1857'
      'Coriolis force' -> 'coriolis'
      'Gupta administration' -> 'gupta'
      'Article 21' -> '21'
      'Indus valley sites' -> 'indus'
    """
    clean = extract_clean_topic(prompt).lower()
    words = [w for w in re.sub(r"[^a-zA-Z0-9\s]", " ", clean).split() if len(w) > 1]

    # 1. 4-digit historical year
    for w in words:
        if w.isdigit() and len(w) == 4:
            return w

    # 2. Constitutional article / amendment number
    for i, w in enumerate(words):
        if w in ["article", "amendment", "schedule"] and i + 1 < len(words) and words[i+1].isalnum():
            return words[i+1]

    # 3. Non-generic proper noun when accompanied by generic category words
    specific_words = [w for w in words if w not in GENERIC_CATEGORY_WORDS and w not in QUESTION_NOISE_WORDS and len(w) > 2]
    if specific_words:
        return specific_words[0]

    return None


def is_valid_exam_question(
    q_text: str,
    opt_a: str = "",
    opt_b: str = "",
    opt_c: str = "",
    opt_d: str = "",
    subject: str = "",
    topic: str = "",
    concept: str = "",
    required_term: str = "",
    anchor_entity: Optional[str] = None,
    is_math_query: bool = False,
    q_type: str = "",
    canonical_subject: str = "",
    is_english_query: bool = False
) -> bool:
    """Rejects exam booklet instructions, OCR collisions, substring-only number leaks, mismatched aptitude/English questions, and anchor mismatches."""
    # Guard: Reject rows explicitly tagged as instructions
    if q_type and str(q_type).strip().lower() in ["instruction", "instructions"]:
        return False

    cleaned_q = clean_bilingual_mojibake(q_text)
    if not cleaned_q or len(cleaned_q.strip()) < 25:
        return False
    lower = cleaned_q.lower()
    for pat in INSTRUCTION_BOILERPLATE_PATTERNS:
        if re.search(pat, lower):
            return False

    # Guard against OCR/Parsing option collisions:
    collisions = 0
    for opt in [opt_b, opt_c, opt_d]:
        if opt and len(opt.strip()) >= 15 and opt.strip().lower() in lower:
            collisions += 1
    if collisions >= 2:
        return False

    # Guard: If query is NOT asking for English/verbal ability, reject English Language questions
    if not is_english_query:
        sub_check = f"{subject} {canonical_subject} {topic}".lower().strip()
        if any(eng in sub_check for eng in ENGLISH_LANGUAGE_SUBJECTS):
            return False

    # Guard: If the query is NOT asking for maths/aptitude, reject aptitude questions
    if not is_math_query:
        sub_check = f"{subject} {canonical_subject} {topic}".lower().strip()
        if any(apt in sub_check for apt in APTITUDE_SUBJECTS):
            return False

    # Guard: Word-boundary check for terms (checking domain stem aliases if applicable)
    if required_term:
        term_clean = required_term.strip().lower()
        aliases = DOMAIN_STEM_ALIASES.get(term_clean, [term_clean])
        if not any(re.search(rf"\b{re.escape(al)}\b", cleaned_q, re.IGNORECASE) for al in aliases):
            return False

    # Guard: Anchor entity must be present as a whole word in either question_text, concept, or topic
    if anchor_entity:
        anchor_clean = anchor_entity.strip().lower()
        full_q_context = f"{cleaned_q} {topic} {concept}".lower()
        aliases = DOMAIN_STEM_ALIASES.get(anchor_clean, [anchor_clean])
        if not any(re.search(rf"\b{re.escape(al)}\b", full_q_context) for al in aliases):
            return False

    # Guard: Ensure standard MCQs with partial options are rejected (all 4 options must be non-empty)
    has_any_opt = bool(
        (opt_a and str(opt_a).strip()) or
        (opt_b and str(opt_b).strip()) or
        (opt_c and str(opt_c).strip()) or
        (opt_d and str(opt_d).strip())
    )
    if has_any_opt and "__MATCH__:" not in q_text:
        if not (opt_a and str(opt_a).strip() and
                opt_b and str(opt_b).strip() and
                opt_c and str(opt_c).strip() and
                opt_d and str(opt_d).strip()):
            return False

    # Guard: Reject match-the-following questions that are missing their Group/List items
    if opt_a and (MATCH_PAIR_OPTION_RE.search(str(opt_a)) or MATCH_PAIR_OPTION_RE.search(str(opt_b))):
        if "__MATCH__:" not in q_text:
            lines = [l.strip() for l in cleaned_q.splitlines() if l.strip()]
            has_letters = sum(1 for l in lines if re.match(r"^[A-Da-d]\b", l)) >= 2
            has_numbers = sum(1 for l in lines if re.match(r"^(?:[1-4]|[ivxIVX]+)\b", l)) >= 2
            if not (has_letters and has_numbers):
                return False

    return True


QUESTION_NOISE_WORDS = {
    "the", "and", "about", "with", "from", "that", "this", "what", "are", "some", "top",
    "question", "questions", "more", "much", "many", "give", "show", "tell", "want", "like",
    "please", "can", "you", "typed", "type", "next", "another", "extra", "five", "year",
    "years", "time", "first", "second", "third", "number", "level", "civil", "services",
    "exam", "test", "quiz", "prelims", "mcq", "mcqs", "pyq", "pyqs", "regarding", "related",
    "topic", "topics", "subject", "subjects", "concept", "concepts", "theme", "themes",
    "chapter", "chapters", "lesson", "lessons", "syllabus", "notes"
}


def extract_clean_topic(prompt: str) -> str:
    """Extracts a clean, human-readable topic name from a conversational practice prompt."""
    if not prompt:
        return "Civil Services Practice"
    cleaned = re.sub(
        r"\b(give\s+me\s+much\s+more|give\s+me\s+more|give\s+me|show\s+me|tell\s+me|can\s+you\s+give|i\s+want|much\s+more|some\s+more|few\s+more|more|another|additional|next|extra|few|some)\b",
        "",
        prompt,
        flags=re.IGNORECASE
    )
    cleaned = re.sub(
        r"\b(questions?|mcqs?|pyqs?|practice(\s+questions?)?|prelims|civil\s+services|exam|quiz|test|aspirant|upsc|appsc|tspsc)\b",
        "",
        cleaned,
        flags=re.IGNORECASE
    )
    # Strip meta phrases like "on the topic of", "on topic", "on subject", "about concept of", "topic", "subject", etc.
    cleaned = re.sub(
        r"\b((?:on|about|for|of|regarding|related\s+to|from)\s+(?:the\s+)?(?:topic|subject|concept|theme|chapter|lesson)\s*(?:of)?|(?:the\s+)?(?:topic|subject|concept|theme|chapter|lesson)\s*(?:of)?)\b",
        "",
        cleaned,
        flags=re.IGNORECASE
    )
    cleaned = re.sub(
        r"\b(on|about|for|of|regarding|related\s+to|from)\b",
        "",
        cleaned,
        flags=re.IGNORECASE
    )
    cleaned = re.sub(r"^\s*\b\d{1,2}\b[\s\-_:,\.]*", "", cleaned)  # strip leading small counts like "5 " or "10-", keep 4-digit years
    cleaned = cleaned.strip(" ?.,!-")
    if not cleaned or cleaned.lower() in QUESTION_NOISE_WORDS:
        return "Civil Services Practice"
    return cleaned.title()


def extract_search_terms(prompt: str) -> List[str]:
    """Extracts high-yield search terms and n-grams from user's practice query."""
    lower = prompt.lower()
    # Strip common command words, continuation queries, and query prefixes
    cleaned = re.sub(
        r"\b(give\s+me\s+much\s+more|give\s+me\s+more|give\s+me|show\s+me|tell\s+me|can\s+you\s+give|i\s+want|much\s+more|some\s+more|few\s+more|more|much|many|another|additional|next|extra|few|some|all)\b",
        "",
        lower
    )
    cleaned = re.sub(
        r"\b(questions?|practice(\s+questions?)?|show\s+me(\s+questions?)?|find|mcqs?|pyqs?|exam|test|quiz|prelims|aspirant|civil\s+services)\b",
        "",
        cleaned
    )
    # Strip meta phrases like "on the topic of", "on topic", "on subject", "about concept of", "topic", "subject", etc.
    cleaned = re.sub(
        r"\b((?:on|about|for|of|regarding|related\s+to|from)\s+(?:the\s+)?(?:topic|subject|concept|theme|chapter|lesson)\s*(?:of)?|(?:the\s+)?(?:topic|subject|concept|theme|chapter|lesson)\s*(?:of)?)\b",
        "",
        cleaned
    )
    cleaned = re.sub(
        r"\b(on|about|for|of|regarding|related\s+to|from|related)\b",
        "",
        cleaned
    )
    words = [w for w in re.sub(r"[^a-zA-Z0-9\s]", " ", cleaned).split() if len(w) > 2 or (w.isdigit() and len(w) >= 4)]
    words = [w for w in words if w not in QUESTION_NOISE_WORDS]

    terms = []
    # 1. Full tri-gram and singular variant
    if len(words) >= 3:
        tri = " ".join(words[:3])
        terms.append(tri)
        if tri.endswith("s"):
            terms.append(tri[:-1])

    # 2. Key bi-gram
    if len(words) >= 2:
        bi = f"{words[0]} {words[1]}"
        if len(words) > 2 and words[2] in ["plan", "plans"]:
            terms.append(f"{bi} plan")
            terms.append(f"{bi} plans")
        else:
            terms.append(bi)
        if bi in DOMAIN_STEM_ALIASES:
            for alias in DOMAIN_STEM_ALIASES[bi]:
                if alias not in terms:
                    terms.append(alias)

    # 3. Domain nouns (exclude generic numbers and noise words)
    for w in words:
        if w not in QUESTION_NOISE_WORDS:
            terms.append(w)
            if w in DOMAIN_STEM_ALIASES:
                for alias in DOMAIN_STEM_ALIASES[w]:
                    if alias not in terms:
                        terms.append(alias)

    return list(dict.fromkeys(terms))


def parse_match_payload(json_str: str) -> dict:
    """Safely extracts col1 and col2 from a JSON payload, resilient to raw newlines, trailing commas, or quotes."""
    json_str = json_str.strip()
    # 1. Direct loads with strict=False (allows raw newlines and tabs inside strings)
    try:
        data = json.loads(json_str, strict=False)
        if isinstance(data, dict) and ("col1" in data or "col2" in data):
            return data
    except Exception:
        pass

    # 2. Strip trailing commas e.g. ["a", "b", ]
    cleaned = re.sub(r",\s*([\]}])", r"\1", json_str)
    try:
        data = json.loads(cleaned, strict=False)
        if isinstance(data, dict) and ("col1" in data or "col2" in data):
            return data
    except Exception:
        pass

    # 3. Sanitize raw unescaped newlines and tabs inside string literals
    out = []
    in_string = False
    escaped = False
    for ch in json_str:
        if in_string:
            if escaped:
                escaped = False
                out.append(ch)
            elif ch == "\\":
                escaped = True
                out.append(ch)
            elif ch == "\"":
                in_string = False
                out.append(ch)
            elif ch in ("\n", "\r", "\t"):
                out.append(" ")
            else:
                out.append(ch)
        else:
            if ch == "\"":
                in_string = True
            out.append(ch)
    sanitized = re.sub(r",\s*([\]}])", r"\1", "".join(out))
    try:
        data = json.loads(sanitized, strict=False)
        if isinstance(data, dict) and ("col1" in data or "col2" in data):
            return data
    except Exception:
        pass

    # 4. Fallback regex item extractor
    res = {"col1": [], "col2": []}
    for col in ["col1", "col2"]:
        m = re.search(r"\"?" + col + r"\"?\s*:\s*\[(.*?)(?:\]\s*,\s*\"|\]\s*\}|\]|$)", json_str, re.DOTALL | re.IGNORECASE)
        if m:
            block = m.group(1)
            items = re.findall(r"\"(.*?)(?<!\\)\"", block, re.DOTALL)
            if not items:
                items = re.findall(r"'(.*?)(?<!\\)'", block, re.DOTALL)
            res[col] = [re.sub(r"\s+", " ", item.strip()) for item in items if item.strip()]
    return res


def format_match_question_markdown(raw_text: str) -> str:
    """Converts match questions containing __MATCH__:{col1, col2} into a clean Markdown table."""
    if not raw_text or "__MATCH__:" not in raw_text:
        return raw_text

    parts = raw_text.split("__MATCH__:", 1)
    intro_part = parts[0].strip()
    payload_part = parts[1].strip()

    # Track brace balance taking into account quotes and escapes
    depth = 0
    end_idx = -1
    in_str = False
    esc = False
    for i, ch in enumerate(payload_part):
        if in_str:
            if esc:
                esc = False
            elif ch == "\\":
                esc = True
            elif ch == "\"":
                in_str = False
        else:
            if ch == "\"":
                in_str = True
            elif ch == "{":
                depth += 1
            elif ch == "}":
                depth -= 1
                if depth == 0:
                    end_idx = i + 1
                    break

    if end_idx != -1:
        json_str = payload_part[:end_idx]
        trailing_text = payload_part[end_idx:].strip()
    else:
        json_str = payload_part
        trailing_text = ""

    try:
        data = parse_match_payload(json_str)
        col1 = data.get("col1") or []
        col2 = data.get("col2") or []
        if not col1 and not col2:
            return raw_text

        # Infer headers
        header1 = "List I"
        header2 = "List II"

        # Check inline pattern: Match List-I (Cases) with List-II (Articles...)
        header_match = re.search(
            r"((?:List|Column|Group|Table)\s*[-–:]?\s*(?:I|1|A)(?:\s*\([^)]+\))?)\s*(?:with|and|&|\/)\s*((?:List|Column|Group|Table)\s*[-–:]?\s*(?:II|2|B)(?:\s*\([^)]+\))?)",
            intro_part,
            re.IGNORECASE
        )
        if header_match:
            header1 = header_match.group(1).strip()
            header2 = header_match.group(2).strip()

        intro_lines = [l.strip() for l in intro_part.splitlines() if l.strip()]
        kept_lines = []

        for line in intro_lines:
            if not header_match and re.match(r"^(?:group|list|column|table)\s*[-–:]?\s*(?:i|1|a)\b", line, re.IGNORECASE):
                header1 = line
            elif not header_match and re.match(r"^(?:group|list|column|table)\s*[-–:]?\s*(?:ii|2|b)\b", line, re.IGNORECASE):
                header2 = line
            elif re.match(r"^(?:codes?|common codes?)[\s/:-]*$", line, re.IGNORECASE):
                continue
            else:
                kept_lines.append(line)

        max_rows = max(len(col1), len(col2))
        table_lines = [
            f"| {header1} | {header2} |",
            "| :--- | :--- |"
        ]
        for r in range(max_rows):
            c1 = str(col1[r]).strip() if r < len(col1) else ""
            c2 = str(col2[r]).strip() if r < len(col2) else ""
            # Flatten internal newlines so Markdown tables don't break across multiple lines
            c1 = re.sub(r"\s+", " ", c1).replace("|", "\\|")
            c2 = re.sub(r"\s+", " ", c2).replace("|", "\\|")
            table_lines.append(f"| {c1} | {c2} |")

        table_md = "\n".join(table_lines)
        clean_intro = "\n\n".join(kept_lines)

        res = ""
        if clean_intro:
            res += clean_intro + "\n\n"
        res += table_md
        if trailing_text:
            res += "\n\n" + trailing_text
        return res.strip()
    except Exception:
        return raw_text


class DatabaseQuestionRetriever:
    """
    Directly queries the Supabase question bank across canonical taxonomy,
    topics, concepts, and question text.
    """

    @staticmethod
    def get_supabase_client():
        try:
            from config import supabase
            return supabase
        except Exception as e:
            logger.warning(f"Could not import config.supabase: {e}")
            return None

    @classmethod
    def search_questions(
        cls,
        prompt: str,
        limit: int = 5,
        exclude_ids: Optional[List[str]] = None,
        client=None,
        commission: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        sb = client or cls.get_supabase_client()
        if not sb:
            return []

        search_terms = extract_search_terms(prompt)
        if not search_terms:
            return []

        results = []
        seen_ids = set(exclude_ids or [])
        seen_signatures = set()
        comm_filter = commission.strip().upper() if commission and commission.strip().upper() not in ["ALL", "COMMON"] else None
        is_math_query = bool(re.search(r"\b(math|maths|mathematics|aptitude|reasoning|arithmetic|calculation|number\s+series)\b", prompt, re.IGNORECASE))
        is_english_query = bool(re.search(r"\b(english|grammar|comprehension|verbal\s+ability|vocabulary|synonym|antonym|idiom|phrase|para\s*jumble)\b", prompt, re.IGNORECASE))
        anchor_entity = extract_anchor_entity(prompt)

        def _make_sig(row):
            t = re.sub(r"\W+", " ", (row.get("question_text") or "").split("__MATCH__:")[0]).strip().lower()
            oa = re.sub(r"\W+", " ", str(row.get("option_a") or "")).strip().lower()
            return f"{t[:140]}###{oa[:40]}"

        # Step 1: Single-shot batch query across all search terms using PostgREST .or_()
        valid_terms = [
            t for t in search_terms[:8]
            if t.lower() not in QUESTION_NOISE_WORDS and t.lower() not in GENERIC_CATEGORY_WORDS and len(t) >= 3
        ]
        if valid_terms:
            try:
                or_expr = ",".join([f"question_text.ilike.%{t}%" for t in valid_terms])
                base_q = sb.table("questions").select(QUESTION_COLS).or_(or_expr)
                if comm_filter:
                    base_q = base_q.ilike("exam_name", f"{comm_filter}%")
                fetch_count = min(100, (limit - len(results)) * 3 + len(seen_ids))
                resp = base_q.limit(fetch_count).execute()
                for r in (resp.data or []):
                    qid = r.get("id")
                    q_text = (r.get("question_text") or "").strip()
                    sub = r.get("subject") or ""
                    can_sub = r.get("canonical_subject") or ""
                    sig = _make_sig(r)
                    if qid and qid not in seen_ids and sig not in seen_signatures and is_valid_exam_question(
                        q_text, r.get("option_a", ""), r.get("option_b", ""), r.get("option_c", ""), r.get("option_d", ""),
                        subject=sub, topic=r.get("topic") or "", concept=r.get("concept") or "",
                        required_term=None, anchor_entity=anchor_entity, is_math_query=is_math_query,
                        q_type=r.get("question_type") or "", canonical_subject=can_sub, is_english_query=is_english_query
                    ):
                        seen_ids.add(qid)
                        seen_signatures.add(sig)
                        results.append(r)
                        if len(results) >= limit:
                            break
            except Exception as e:
                logger.debug(f"Batch OR search error: {e}")

        # Step 2: Search concept & canonical_topic_family if needed
        if len(results) < limit:
            for term in search_terms[:8]:
                if len(results) >= limit:
                    break
                if term.lower() in QUESTION_NOISE_WORDS or term.lower() in GENERIC_CATEGORY_WORDS:
                    continue
                try:
                    base_q = sb.table("questions").select(QUESTION_COLS).ilike("concept", f"%{term}%")
                    if comm_filter:
                        base_q = base_q.ilike("exam_name", f"{comm_filter}%")
                    fetch_count = min(100, (limit - len(results)) * 3 + len(seen_ids))
                    resp = base_q.limit(fetch_count).execute()
                    for r in (resp.data or []):
                        qid = r.get("id")
                        q_text = r.get("question_text", "")
                        sub = r.get("subject") or ""
                        can_sub = r.get("canonical_subject") or ""
                        sig = _make_sig(r)
                        if qid and qid not in seen_ids and sig not in seen_signatures and is_valid_exam_question(
                            q_text, r.get("option_a", ""), r.get("option_b", ""), r.get("option_c", ""), r.get("option_d", ""),
                            subject=sub, topic=r.get("topic") or "", concept=r.get("concept") or "",
                            required_term=term, anchor_entity=anchor_entity, is_math_query=is_math_query,
                            q_type=r.get("question_type") or "", canonical_subject=can_sub, is_english_query=is_english_query
                        ):
                            seen_ids.add(qid)
                            seen_signatures.add(sig)
                            results.append(r)
                            if len(results) >= limit:
                                break
                except Exception:
                    pass

        # Step 3: Search canonical_topic_family and topic
        if len(results) < limit:
            for term in search_terms[:5]:
                if len(results) >= limit:
                    break
                if term.lower() in QUESTION_NOISE_WORDS or term.lower() in GENERIC_CATEGORY_WORDS:
                    continue
                try:
                    base_q = sb.table("questions").select(QUESTION_COLS).ilike("topic", f"%{term}%")
                    if comm_filter:
                        base_q = base_q.ilike("exam_name", f"{comm_filter}%")
                    fetch_count = min(100, (limit - len(results)) * 3 + len(seen_ids))
                    resp = base_q.limit(fetch_count).execute()
                    for r in (resp.data or []):
                        qid = r.get("id")
                        q_text = r.get("question_text", "")
                        sub = r.get("subject") or ""
                        can_sub = r.get("canonical_subject") or ""
                        sig = _make_sig(r)
                        if qid and qid not in seen_ids and sig not in seen_signatures and is_valid_exam_question(
                            q_text, r.get("option_a", ""), r.get("option_b", ""), r.get("option_c", ""), r.get("option_d", ""),
                            subject=sub, topic=r.get("topic") or "", concept=r.get("concept") or "",
                            required_term=term, anchor_entity=anchor_entity, is_math_query=is_math_query,
                            q_type=r.get("question_type") or "", canonical_subject=can_sub, is_english_query=is_english_query
                        ):
                            seen_ids.add(qid)
                            seen_signatures.add(sig)
                            results.append(r)
                            if len(results) >= limit:
                                break
                except Exception:
                    pass

        # Step 4: Search individual keyword tokens in question_text (must be specific non-noise tokens)
        if len(results) < limit:
            for term in search_terms[1:]:
                if len(results) >= limit:
                    break
                # Guard: If an anchor entity exists and this term is a generic category word, NEVER search it in isolation!
                if anchor_entity and term.lower() in GENERIC_CATEGORY_WORDS:
                    continue
                # Guard: skip terms that are noise words or shorter than 4 characters
                if term.lower() in QUESTION_NOISE_WORDS or (len(term) < 4 and not term.isdigit()):
                    continue
                try:
                    base_q = sb.table("questions").select(QUESTION_COLS).ilike("question_text", f"%{term}%")
                    if comm_filter:
                        base_q = base_q.ilike("exam_name", f"{comm_filter}%")
                    fetch_count = min(100, (limit - len(results)) * 3 + len(seen_ids))
                    resp = base_q.limit(fetch_count).execute()
                    for r in (resp.data or []):
                        qid = r.get("id")
                        q_text = r.get("question_text", "")
                        sub = r.get("subject") or ""
                        can_sub = r.get("canonical_subject") or ""
                        sig = _make_sig(r)
                        if qid and qid not in seen_ids and sig not in seen_signatures and is_valid_exam_question(
                            q_text, r.get("option_a", ""), r.get("option_b", ""), r.get("option_c", ""), r.get("option_d", ""),
                            subject=sub, topic=r.get("topic") or "", concept=r.get("concept") or "",
                            required_term=term, anchor_entity=anchor_entity, is_math_query=is_math_query,
                            q_type=r.get("question_type") or "", canonical_subject=can_sub, is_english_query=is_english_query
                        ):
                            seen_ids.add(qid)
                            seen_signatures.add(sig)
                            results.append(r)
                            if len(results) >= limit:
                                break
                except Exception:
                    pass

        # Batch-fetch explanations from the dedicated `explanations` table
        if results and sb:
            q_ids = [r.get("id") for r in results if r.get("id")]
            if q_ids:
                try:
                    expl_res = sb.table("explanations").select("question_id, explanation").in_("question_id", q_ids).execute()
                    expl_map = {
                        row["question_id"]: row["explanation"]
                        for row in (expl_res.data or [])
                        if row.get("question_id") and row.get("explanation")
                    }
                    for r in results:
                        if r.get("id") in expl_map:
                            r["explanation"] = expl_map[r["id"]]
                except Exception as e:
                    logger.debug(f"Could not batch fetch explanations: {e}")

        return results

    @staticmethod
    def format_questions_markdown(prompt: str, questions: List[Dict[str, Any]], start_index: int = 1) -> str:
        """Formats verified civil services database questions into high-yield practice blocks."""
        if not questions:
            return ""

        clean_topic = extract_clean_topic(prompt)
        end_index = start_index + len(questions) - 1
        lines = [
            f"🎯 **Official Exam Questions: {clean_topic} (Questions {start_index}–{end_index})**\n",
            "Verified civil services questions retrieved from the official question bank:\n"
        ]

        for i, q in enumerate(questions, start_index):
            exam_name = q.get("exam_name") or "Civil Services Examination"
            exam_year = q.get("exam_year") or ""
            exam_tag = f"[{exam_name} {exam_year}]".strip()
            raw_text = (q.get("question_text") or q.get("question") or "").strip()
            clean_text = format_match_question_markdown(raw_text)
            clean_text = clean_bilingual_mojibake(clean_text)

            lines.append(f"### 🎯 Question {i}: {exam_tag}")
            lines.append(f"{clean_text}\n")

            opts = []
            for opt_key in ["a", "b", "c", "d"]:
                val = q.get(f"option_{opt_key}")
                if val and str(val).strip():
                    clean_opt = re.sub(r"\s+", " ", str(val).strip())
                    opts.append(f"* **({opt_key.upper()})** {clean_opt}")
            if not opts and "options" in q and isinstance(q["options"], list):
                for idx, opt_text in enumerate(q["options"]):
                    if opt_text and str(opt_text).strip():
                        opt_letter = chr(ord("A") + idx)
                        clean_opt = re.sub(r"\s+", " ", str(opt_text).strip())
                        opts.append(f"* **({opt_letter})** {clean_opt}")
            if opts:
                lines.append("\n".join(opts))
                lines.append("")

            ans = q.get("correct_answer")
            if ans:
                lines.append(f"✅ **Correct Answer:** Option {str(ans).strip()}\n")

            expl = q.get("explanation")
            if expl and str(expl).strip():
                clean_expl = str(expl).strip()
                lines.append(f"📖 **Detailed Explanation:**\n{clean_expl}\n")
            else:
                trap = q.get("examiner_trap") or q.get("why_asked") or q.get("concept")
                if trap and len(str(trap).strip()) > 5:
                    lines.append(f"💡 *Key Takeaway & Trap:* {str(trap).strip()[:260]}\n")

            lines.append("\n---\n")

        return "\n".join(lines).strip()
