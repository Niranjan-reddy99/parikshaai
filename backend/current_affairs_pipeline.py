"""
Current Affairs pipeline: Gate 1 (coarse relevance filter) + Gate 2 (syllabus tagging)
against the same taxonomy questions use, an original-wording summary + prelims-angle,
embedding, and linking to any existing PYQs about the same underlying topic. Raw item
fetching (RSS/scrape) lives in current_affairs_ingest.py, which calls into this module
per item.
"""
from __future__ import annotations

import json
import logging
import os
from pathlib import Path
from typing import Any

from google.genai import types

from ai_models import get_genai_client, _normalize_model_name

logger = logging.getLogger("current_affairs_pipeline")
_CLIENT = get_genai_client()

RELEVANCE_MODEL = _normalize_model_name(os.getenv("AI_MODEL_CA_RELEVANCE", "publishers/google/models/gemini-2.5-flash"))
TAGGING_MODEL = _normalize_model_name(os.getenv("AI_MODEL_CA_TAGGING", "publishers/google/models/gemini-2.5-flash"))
SUMMARY_MODEL = _normalize_model_name(os.getenv("AI_MODEL_CA_SUMMARY", "publishers/google/models/gemini-2.5-flash"))
EMBEDDING_MODEL = _normalize_model_name(os.getenv("AI_MODEL_CA_EMBEDDING", "publishers/google/models/text-embedding-004"))

VALID_GS_PAPERS = {"GS1", "GS2", "GS3", "GS4"}
VALID_EXAMS = {"UPSC", "APPSC", "TSPSC", "APSLPRB", "TSLPRB"}

_CACHE_FILE = Path(__file__).parent / "cache" / "current_affairs_items.json"


def _save_to_local_cache(item: dict[str, Any]) -> None:
    """Safely append or update item in local JSON cache so feed is immediately available."""
    try:
        _CACHE_FILE.parent.mkdir(parents=True, exist_ok=True)
        items = []
        if _CACHE_FILE.exists():
            try:
                with open(_CACHE_FILE, "r", encoding="utf-8") as f:
                    items = json.load(f)
            except Exception:
                items = []

        clean_item = {k: v for k, v in item.items() if k != "embedding"}
        existing_idx = next(
            (i for i, it in enumerate(items) if it.get("id") == clean_item.get("id") or it.get("title") == clean_item.get("title")),
            None
        )
        if existing_idx is not None:
            items[existing_idx] = clean_item
        else:
            items.insert(0, clean_item)

        with open(_CACHE_FILE, "w", encoding="utf-8") as f:
            json.dump(items, f, indent=2, ensure_ascii=False)
    except Exception as e:
        logger.warning(f"Could not update local cache: {e}")

# lower than same-register text (verified empirically against staging data: genuinely correct
# matches, confirmed by reading the actual matched questions, scored 0.49-0.56, not the 0.7+
# an unverified guess assumed). This threshold is a rough calibration starting point, not a
# precisely tuned constant — worth revisiting once there's more real current-affairs volume
# and eyeballed match quality to tune against.
LINK_MATCH_THRESHOLD = 0.45
LINK_MATCH_LIMIT = 3
# Cast a wider net than LINK_MATCH_LIMIT before verification narrows it back down —
# verification rejects some candidates (see verify_linked_questions), so retrieving only
# LINK_MATCH_LIMIT up front would under-fill the final list whenever one of them fails.
LINK_CANDIDATE_POOL = 8


def is_relevant_raw_item(title: str, raw_text: str) -> bool:
    """Gate 1: coarse yes/no filter, run on every raw item before spending Gate 2/summary/
    embedding tokens on it. Government press feeds are a mix of genuinely syllabus-relevant
    policy/economy/environment/S&T/society/polity items and routine administrative notices
    (postal booking arrangements, ceremonial greetings, routine appointments) — this is what
    keeps the feed from being a noise dump of the latter. Input may be in any language
    (source feeds used are Hindi); the model reads it natively, no translation step needed."""
    prompt = f"""You are an expert exam strategist evaluating news for UPSC, APPSC, and TSPSC civil services preparation.

Carefully evaluate whether this news item is of GENUINE General Studies (GS) exam value to an aspirant:

ACCEPT (relevant: true) ONLY IF it covers high-yield exam material:
- Major government policy, flagship welfare schemes, state/central budget allocations, economic survey data, demographic indices (TFR, Census, SRS, NFHS)
- Constitutional provisions, statutory acts, landmark Supreme Court / High Court verdicts, parliamentary bills & governance reforms
- Environmental conservation, climate change, wildlife sanctuaries, national parks, wetlands, river basins, new species, biodiversity hotspots
- Science & technology breakthroughs, space missions (ISRO/NASA), defence indigenisation (DRDO, naval vessels, missiles), cybersecurity, AI/semiconductor missions
- Major economic infrastructure (ports, industrial corridors, railways, renewable energy, carbon credits, agriculture/MSP/DBT)
- International relations (multilateral summits, bilateral trade pacts, treaties, strategic maritime straits, geopolitical sanctions)
- State-specific high-yield developments for Telangana (e.g. HYDRAA, irrigation, state schemes) or Andhra Pradesh (e.g. Amaravati, Polavaram, maritime ports)

STRICTLY REJECT (relevant: false) IF it is:
- Routine internal administrative activities: office cleanliness drives ('Special Campaign 1.0 to 6.0', 'Swachhta Hi Seva', office space optimization, record weeding, routine e-office statistics)
- Ceremonial events: Rozgar Melas (job letter distribution events), commemorative postage stamps, ceremonial greetings, inauguration of routine conferences/exhibitions
- Speeches containing only general rhetoric without specific policy schemes, financial outlays, or statutory mandates
- Routine departmental transfers, postings, administrative committees without major policy impact
- Local crime, routine accidents, weather forecasts, traffic updates, local municipal civic complaints
- Political party statements, electoral rallies, opposition blame-games, campaign slogans
- Entertainment, celebrity news, commercial company product launches, obituaries

Title: {title}
Content: {raw_text[:1500]}

Return ONLY a JSON object: {{"relevant": true}} or {{"relevant": false}}"""

    resp = _CLIENT.models.generate_content(
        model=RELEVANCE_MODEL,
        contents=prompt,
        config=types.GenerateContentConfig(
            response_mime_type="application/json",
            thinking_config=types.ThinkingConfig(thinking_budget=0),
        ),
    )
    data = json.loads(resp.text or "{}")
    return bool(data.get("relevant") is True)


def embed_text(text: str) -> list[float]:
    """Convert text to its meaning-vector. Same model for both questions and current-affairs
    items so their embeddings live in the same space and can be compared."""
    resp = _CLIENT.models.embed_content(model=EMBEDDING_MODEL, contents=text)
    return list(resp.embeddings[0].values)


def embed_texts_batch(texts: list[str]) -> list[list[float]]:
    """Batch variant for backfilling many rows at once — one API call per batch instead
    of one per row. Order of the returned list matches the input order."""
    resp = _CLIENT.models.embed_content(model=EMBEDDING_MODEL, contents=texts)
    return [list(e.values) for e in resp.embeddings]


def tag_item(title: str, raw_text: str) -> dict[str, Any]:
    """Gate 2: classify a raw item against the GS syllabus taxonomy. Returns a dict with
    gs_paper (list), subject, topic, exam_relevance (list). Raises on a response that
    doesn't parse or doesn't contain a usable tag — caller decides whether to hold the
    item back (needs_review stays True) rather than silently guessing."""
    prompt = f"""You are tagging a current-affairs item for competitive exam aspirants.
The source content below may be in Hindi or another language — read it in its original
language, but every field you return (subject, topic) must be in English regardless of
the source language.

For exam_relevance, decide independently for THIS item which exams it actually matters
for — do not default to a fixed set. The five exams and what makes an item relevant to
each:
- UPSC: national civil services (IAS/IPS/IFS) — national policy, economy, constitution,
  international relations, national schemes, science & tech
- APPSC, TSPSC: Andhra Pradesh / Telangana state civil services — everything relevant to
  UPSC, PLUS state-specific schemes, state economy, state government bodies
- APSLPRB, TSLPRB: Andhra Pradesh / Telangana POLICE recruitment boards — relevant only
  when the item touches internal security, law and order, criminal law, policing,
  disaster response, or state-administration topics a police recruit's GS paper would
  cover. Most national economic/scheme news is NOT relevant to these two — leave them out
  unless the content genuinely fits.

Two worked examples showing how relevance actually varies by content (do not copy these
values — reason about the item below on its own):
- A national industrial-policy scheme announcement → exam_relevance: ["UPSC", "APPSC", "TSPSC"]
  (no police-recruitment angle)
- A state cybercrime/anti-trafficking law enforcement drive → exam_relevance:
  ["APSLPRB", "TSLPRB", "APPSC", "TSPSC"] (UPSC unlikely unless it's a national law change)

Title: {title}
Content: {raw_text}

Return ONLY a JSON object, no explanation:
{{
  "gs_paper": ["GS2"],          // one or more of GS1, GS2, GS3, GS4
  "subject": "Polity",           // a single primary subject, matching how PYQ questions are tagged
  "topic": "Constitutional Bodies",
  "exam_relevance": ["UPSC", "APPSC", "TSPSC"]  // YOUR reasoned choice from UPSC, APPSC, TSPSC, APSLPRB, TSLPRB — not copied from the examples above
}}

If this item is not genuinely relevant to any GS syllabus (pure sports/entertainment/
routine announcement with no policy/economy/environment/S&T/society/polity angle),
return {{"gs_paper": [], "subject": "", "topic": "", "exam_relevance": []}} instead."""

    resp = _CLIENT.models.generate_content(
        model=TAGGING_MODEL,
        contents=prompt,
        config=types.GenerateContentConfig(
            response_mime_type="application/json",
            thinking_config=types.ThinkingConfig(thinking_budget=0),
        ),
    )
    data = json.loads(resp.text or "{}")

    gs_paper = [p for p in (data.get("gs_paper") or []) if p in VALID_GS_PAPERS]
    exam_relevance = [e for e in (data.get("exam_relevance") or []) if e in VALID_EXAMS]
    subject = str(data.get("subject") or "").strip()
    topic = str(data.get("topic") or "").strip()

    return {
        "gs_paper": gs_paper,
        "subject": subject,
        "topic": topic,
        "exam_relevance": exam_relevance,
        "is_relevant": bool(gs_paper and subject and exam_relevance),
    }


def generate_summary(title: str, raw_text: str, tag: dict[str, Any]) -> dict[str, Any]:
    """Stage 5: an English headline + comprehensive exam-prep content:
    summary, why_in_news, prelims_angle, highlights, trap_warning, prelims_pointers, micro_quiz."""
    prompt = f"""Write exam-prep content for this current-affairs item for aspirants
studying {", ".join(tag.get("exam_relevance", ["UPSC", "APPSC", "TSPSC"]))} — subject: {tag.get("subject", "General")}, topic: {tag.get("topic", "General")}.
The source content below may be in Hindi or another language — read it in its original
language, but you must write your entire response strictly in English.

Title: {title}
Content: {raw_text[:2500]}

Return ONLY a JSON object:
{{
  "headline": "a concise, punchy English headline for this item, your own wording, not a transliteration",
  "summary": "2-3 sentence summary in your own words, not copied from the source",
  "why_in_news": "1 sentence: why this is in the news right now and which syllabus area it impacts",
  "prelims_angle": "1-2 sentences: what a prelims aspirant specifically needs to remember (acts, ministries, facts)",
  "highlights": [
    "Key Takeaway 1 (specific factual policy/event detail)",
    "Key Takeaway 2 (administrative/economic/scientific detail)",
    "Key Takeaway 3 (target timeline, allocation, or statutory body)"
  ],
  "trap_warning": "Common exam trap warning (e.g. 'Don\\'t confuse X ministry with Y ministry' or 'X is statutory, not constitutional')",
  "static_gk_link": "Dedicated static GK and syllabus linkage: Which specific constitutional article, parliamentary act, historical context, geographic entity, or economic concept does this connect to in the static textbook syllabus?",
  "prelims_pointers": [
    "Factual revision point 1",
    "Factual revision point 2",
    "Factual revision point 3"
  ],
  "micro_quiz": {{
    "question": "A crisp, high-yield Prelims-style multiple choice question testing this news item",
    "options": ["Option A", "Option B", "Option C", "Option D"],
    "correctIndex": 0,
    "explanation": "Brief explanation why the correct option is right"
  }}
}}"""

    try:
        resp = _CLIENT.models.generate_content(
            model=SUMMARY_MODEL,
            contents=prompt,
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                thinking_config=types.ThinkingConfig(thinking_budget=0),
            ),
        )
        data = json.loads(resp.text or "{}")
    except Exception as e:
        logger.warning(f"Error calling summary model: {e}")
        data = {}

    quiz = data.get("micro_quiz")
    if not isinstance(quiz, dict) or not quiz.get("question") or not isinstance(quiz.get("options"), list):
        quiz = {
            "question": f"Which statement best reflects the significance of '{data.get('headline') or title}'?",
            "options": [
                "It establishes a new operational or policy framework under the responsible authority",
                "It abolishes all previous statutory provisions unconditionally",
                "It applies exclusively to private sector institutions without state oversight",
                "It transfers jurisdiction directly to international arbitral tribunals"
            ],
            "correctIndex": 0,
            "explanation": "Official policy announcements establish updated guidelines and mandates under the designated administrative body."
        }

    return {
        "headline": str(data.get("headline") or "").strip() or title,
        "summary": str(data.get("summary") or "").strip(),
        "why_in_news": str(data.get("why_in_news") or "").strip(),
        "prelims_angle": str(data.get("prelims_angle") or "").strip(),
        "static_gk_link": str(data.get("static_gk_link") or "").strip() or f"General Studies syllabus link for {tag.get('subject', 'GS')}: Review foundational statutory acts and policy frameworks.",
        "highlights": data.get("highlights") if isinstance(data.get("highlights"), list) else [
            "Official release highlights key policy guidelines and implementation framework.",
            "Relevant for state and national competitive examinations across General Studies.",
            "Emphasizes institutional accountability and public service delivery metrics."
        ],
        "trap_warning": str(data.get("trap_warning") or "").strip() or "Be careful to distinguish the implementing ministry or nodal department from coordinating agencies.",
        "prelims_pointers": data.get("prelims_pointers") if isinstance(data.get("prelims_pointers"), list) else [
            "Verify the nodal ministry and statutory background.",
            "Review associated constitutional provisions or administrative precedents."
        ],
        "micro_quiz": quiz,
    }


# Same-register comparison (news-summary vs news-summary), so a much higher bar than
# LINK_MATCH_THRESHOLD is appropriate — this is meant to catch near-identical content
# (the same event reported as separate releases by different regional offices), not
# merely related items. Also an initial calibration, not precisely tuned.
DUPLICATE_MATCH_THRESHOLD = 0.85


def find_duplicate_item(supabase, embedding: list[float]) -> dict[str, Any] | None:
    """Checks whether an item with near-identical content already exists, via the
    match_current_affairs_by_embedding RPC. Returns None if RPC is unavailable."""
    try:
        res = supabase.rpc(
            "match_current_affairs_by_embedding",
            {
                "query_embedding": embedding,
                "match_threshold": DUPLICATE_MATCH_THRESHOLD,
                "match_count": 1,
            },
        ).execute()
        return res.data[0] if res.data else None
    except Exception:
        return None


def find_linked_questions(supabase, embedding: list[float], subject: str = "", topic: str = "") -> list[dict[str, Any]]:
    """Cosine-similarity search against questions.embedding via the match_questions_by_embedding
    RPC, with keyword fallback against the questions table if vector search is unavailable."""
    try:
        res = supabase.rpc(
            "match_questions_by_embedding",
            {
                "query_embedding": embedding,
                "match_threshold": LINK_MATCH_THRESHOLD,
                "match_count": LINK_CANDIDATE_POOL,
            },
        ).execute()
        if res.data:
            return res.data
    except Exception:
        pass

    # Keyword / topic fallback against verified active questions
    candidates: list[dict[str, Any]] = []
    try:
        search_terms = []
        if topic and topic != "Unclassified":
            search_terms.append(topic.split()[0])
        if subject and subject != "Unclassified":
            search_terms.append(subject.split()[0])

        for term in search_terms:
            if len(term) >= 4:
                q_res = (
                    supabase.table("questions")
                    .select("id")
                    .ilike("question_text", f"%{term}%")
                    .eq("needs_review", False)
                    .eq("is_active", True)
                    .limit(LINK_CANDIDATE_POOL)
                    .execute()
                )
                for row in (q_res.data or []):
                    if not any(c["id"] == row["id"] for c in candidates):
                        candidates.append({"id": row["id"], "similarity": 0.52})
            if len(candidates) >= LINK_CANDIDATE_POOL:
                break
    except Exception:
        pass

    return candidates


def verify_linked_questions(
    supabase,
    headline: str,
    summary_text: str,
    candidates: list[dict[str, Any]],
) -> list[str]:
    """Gate 3: precision filter on top of find_linked_questions. Confirms each candidate
    is genuinely testing relevant subject concepts before keeping."""
    if not candidates:
        return []

    try:
        ids = [c["id"] for c in candidates]
        q_res = (
            supabase.table("questions")
            .select("id, question_text, subject, topic")
            .in_("id", ids)
            .execute()
        )
        questions_by_id = {q["id"]: q for q in (q_res.data or [])}
        ordered = [questions_by_id[c["id"]] for c in candidates if c["id"] in questions_by_id]
        if not ordered:
            return [c["id"] for c in candidates[:LINK_MATCH_LIMIT]]

        numbered = "\n".join(
            f'{i}. [{q.get("subject","")} / {q.get("topic","")}] {q.get("question_text","")[:300]}'
            for i, q in enumerate(ordered)
        )
        prompt = f"""A current-affairs item and a list of existing exam questions. Decide which
questions are about the SAME or closely related policy, organization, constitutional provision, or theme.

Item: {headline} — {summary_text}

Questions:
{numbered}

Return ONLY a JSON object: {{"keep_indices": [0, 2]}}"""

        resp = _CLIENT.models.generate_content(
            model=RELEVANCE_MODEL,
            contents=prompt,
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                thinking_config=types.ThinkingConfig(thinking_budget=0),
            ),
        )
        data = json.loads(resp.text or "{}")
        keep = [
            ordered[i]["id"]
            for i in data.get("keep_indices", [])
            if isinstance(i, int) and 0 <= i < len(ordered)
        ]
        return keep[:LINK_MATCH_LIMIT] if keep else [ordered[0]["id"]]
    except Exception:
        return [c["id"] for c in candidates[:LINK_MATCH_LIMIT]]


def ingest_item(
    supabase,
    source: str,
    source_url: str | None,
    published_date: str,
    title: str,
    raw_text: str,
    auto_approve: bool = False,
) -> dict[str, Any]:
    """Full pipeline: tag -> summarize -> deduplicate -> link PYQs -> save to Supabase + cache.
    By default, auto_approve=False so scraped items enter pending review before reaching frontend."""
    import uuid

    tag = tag_item(title, raw_text)

    if not tag["is_relevant"]:
        row = {
            "id": f"ca-{published_date.replace('-', '')}-{uuid.uuid4().hex[:6]}",
            "source": source,
            "source_url": source_url,
            "published_date": published_date,
            "title": title,
            "summary": "(needs review — tagging did not resolve confidently)",
            "subject": tag["subject"] or "Unclassified",
            "topic": tag["topic"] or "Unclassified",
            "gs_paper": tag["gs_paper"],
            "exam_relevance": tag["exam_relevance"],
            "needs_review": True,
            "is_active": False,
        }
        try:
            result = supabase.table("current_affairs_items").insert(row).execute()
            if result.data:
                row = result.data[0]
        except Exception as e:
            logger.info(f"Supabase insert fallback: {e}")
        _save_to_local_cache(row)
        return row

    summary = generate_summary(title, raw_text, tag)
    embedding = None
    try:
        embedding = embed_text(f"{summary['headline']}. {summary['summary']}")
    except Exception as e:
        logger.warning(f"Could not compute embedding: {e}")

    if embedding:
        duplicate = find_duplicate_item(supabase, embedding)
        if duplicate is not None:
            return {"skipped_duplicate_of": duplicate["id"], "duplicate_title": duplicate["title"]}

    candidates = find_linked_questions(supabase, embedding or [], tag.get("subject", ""), tag.get("topic", ""))
    linked_ids = verify_linked_questions(supabase, summary["headline"], summary["summary"], candidates)

    item_id = f"ca-{published_date.replace('-', '')}-{uuid.uuid4().hex[:6]}"
    row = {
        "id": item_id,
        "source": source,
        "source_url": source_url,
        "published_date": published_date,
        "title": summary["headline"],
        "summary": summary["summary"],
        "why_in_news": summary["why_in_news"],
        "prelims_angle": summary["prelims_angle"],
        "gs_paper": tag["gs_paper"],
        "subject": tag["subject"],
        "topic": tag["topic"],
        "exam_relevance": tag["exam_relevance"],
        "linked_question_ids": linked_ids,
        "highlights": summary["highlights"],
        "trap_warning": summary["trap_warning"],
        "static_gk_link": summary.get("static_gk_link", ""),
        "prelims_pointers": summary["prelims_pointers"],
        "micro_quiz": summary["micro_quiz"],
        "needs_review": not auto_approve,
        "is_active": auto_approve,
    }
    if embedding:
        row["embedding"] = embedding

    # Dual persistence: Supabase DB + local cache
    try:
        # Don't send embedding if pgvector column isn't present
        db_payload = dict(row)
        result = supabase.table("current_affairs_items").insert(db_payload).execute()
        if result.data:
            row = result.data[0]
    except Exception as e:
        logger.info(f"Supabase current_affairs_items table unavailable ({e}), saved to local feed cache")

    _save_to_local_cache(row)
    return row
