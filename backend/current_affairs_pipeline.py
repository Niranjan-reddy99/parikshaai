"""
Current Affairs pipeline: Gate 1 (coarse relevance filter) + Gate 2 (syllabus tagging)
against the same taxonomy questions use, an original-wording summary + prelims-angle,
embedding, and linking to any existing PYQs about the same underlying topic. Raw item
fetching (RSS/scrape) lives in current_affairs_ingest.py, which calls into this module
per item.
"""
from __future__ import annotations

import json
import os
from typing import Any

from google.genai import types

from ai_models import get_genai_client, _normalize_model_name

_CLIENT = get_genai_client()

RELEVANCE_MODEL = _normalize_model_name(os.getenv("AI_MODEL_CA_RELEVANCE", "publishers/google/models/gemini-2.5-flash"))
TAGGING_MODEL = _normalize_model_name(os.getenv("AI_MODEL_CA_TAGGING", "publishers/google/models/gemini-2.5-flash"))
SUMMARY_MODEL = _normalize_model_name(os.getenv("AI_MODEL_CA_SUMMARY", "publishers/google/models/gemini-2.5-flash"))
EMBEDDING_MODEL = _normalize_model_name(os.getenv("AI_MODEL_CA_EMBEDDING", "publishers/google/models/text-embedding-004"))

VALID_GS_PAPERS = {"GS1", "GS2", "GS3", "GS4"}
VALID_EXAMS = {"UPSC", "APPSC", "TSPSC", "APSLPRB", "TSLPRB"}


# Cosine similarity between a news-style summary and a terse MCQ+options runs meaningfully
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
    prompt = f"""Does this news item touch any General Studies syllabus area for Indian
competitive exams (UPSC/APPSC/TSPSC/police recruitment) — politics, policy, government
schemes, economy, environment, science & technology, society, history, geography,
international relations? Or is it a routine administrative notice, ceremonial greeting,
sports/entertainment item, or otherwise not something an aspirant would need to know?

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


def generate_summary(title: str, raw_text: str, tag: dict[str, Any]) -> dict[str, str]:
    """Stage 5: an English headline (the source title is often not in English — see
    below) + original-wording summary + why-in-news + prelims angle. Never copies the
    source verbatim — the prompt explicitly asks for the writer's own words."""
    prompt = f"""Write exam-prep content for this current-affairs item, for aspirants
studying {", ".join(tag["exam_relevance"])} — subject: {tag["subject"]}, topic: {tag["topic"]}.
The source content below may be in Hindi or another language — read it in its original
language, but you must write your entire response in English regardless of the source
language, since that's the language aspirants using this feed study in. This includes
the headline: do not transliterate or leave any part of it in the source language.

Title: {title}
Content: {raw_text}

Return ONLY a JSON object, no explanation:
{{
  "headline": "a concise English headline for this item, your own wording, not a
    transliteration of the source title",
  "summary": "2-3 sentence summary in your own words, not copied from the source",
  "why_in_news": "1 sentence: why this is in the news right now",
  "prelims_angle": "1-2 sentences: what a prelims aspirant specifically needs to know or
    remember from this — a fact, a name, a number, a scheme detail. Not generic commentary."
}}"""

    resp = _CLIENT.models.generate_content(
        model=SUMMARY_MODEL,
        contents=prompt,
        config=types.GenerateContentConfig(response_mime_type="application/json"),
    )
    data = json.loads(resp.text or "{}")
    return {
        "headline": str(data.get("headline") or "").strip() or title,
        "summary": str(data.get("summary") or "").strip(),
        "why_in_news": str(data.get("why_in_news") or "").strip(),
        "prelims_angle": str(data.get("prelims_angle") or "").strip(),
    }


# Same-register comparison (news-summary vs news-summary), so a much higher bar than
# LINK_MATCH_THRESHOLD is appropriate — this is meant to catch near-identical content
# (the same event reported as separate releases by different regional offices), not
# merely related items. Also an initial calibration, not precisely tuned.
DUPLICATE_MATCH_THRESHOLD = 0.85


def find_duplicate_item(supabase, embedding: list[float]) -> dict[str, Any] | None:
    """Checks whether an item with near-identical content already exists, via the
    match_current_affairs_by_embedding RPC. Returns the existing row's {id, title,
    similarity} if a duplicate is found, else None."""
    res = supabase.rpc(
        "match_current_affairs_by_embedding",
        {
            "query_embedding": embedding,
            "match_threshold": DUPLICATE_MATCH_THRESHOLD,
            "match_count": 1,
        },
    ).execute()
    return res.data[0] if res.data else None


def find_linked_questions(supabase, embedding: list[float]) -> list[dict[str, Any]]:
    """Cosine-similarity search against questions.embedding via the match_questions_by_embedding
    RPC (see the migration's companion function). Returns up to LINK_CANDIDATE_POOL candidate
    {id, similarity} rows above LINK_MATCH_THRESHOLD, closest first. This is a coarse recall
    step only — embedding similarity between a news summary and an MCQ can't reliably tell
    "same specific scheme" from "same general government-scheme category" (verified against
    real staging links: a wrong match on an unrelated welfare scheme scored 0.57, higher than
    several genuinely correct matches around 0.52-0.55), so callers must run these candidates
    through verify_linked_questions before treating them as real "asked before" links."""
    res = supabase.rpc(
        "match_questions_by_embedding",
        {
            "query_embedding": embedding,
            "match_threshold": LINK_MATCH_THRESHOLD,
            "match_count": LINK_CANDIDATE_POOL,
        },
    ).execute()
    return res.data or []


def verify_linked_questions(
    supabase,
    headline: str,
    summary_text: str,
    candidates: list[dict[str, Any]],
) -> list[str]:
    """Gate 3: precision filter on top of find_linked_questions' embedding recall. Embedding
    similarity alone over-links — two different welfare schemes read as similar because they
    share bureaucratic vocabulary ("scheme", "beneficiaries", ministry names), not because
    they're about the same thing. This asks the model to confirm each candidate is genuinely
    testing the same specific scheme/policy/body/event as the current-affairs item, not merely
    the same general category, before it's shown to a user as an "asked before" claim. Returns
    up to LINK_MATCH_LIMIT verified question IDs, closest-first among the ones kept."""
    if not candidates:
        return []

    ids = [c["id"] for c in candidates]
    q_res = (
        supabase.table("questions")
        .select("id, question_text, subject, topic")
        .in_("id", ids)
        .execute()
    )
    questions_by_id = {q["id"]: q for q in (q_res.data or [])}
    # Preserve similarity-descending order from the candidate pool.
    ordered = [questions_by_id[c["id"]] for c in candidates if c["id"] in questions_by_id]
    if not ordered:
        return []

    numbered = "\n".join(
        f'{i}. [{q["subject"]} / {q["topic"]}] {q["question_text"][:300]}'
        for i, q in enumerate(ordered)
    )
    prompt = f"""A current-affairs item and a list of existing exam questions. Decide which
questions are about the SAME specific scheme, policy, organization, or event named or
described in the current-affairs item — not just the same broad category or theme.

KEEP when the question is about that same specific scheme/body, even if it asks a
different fact about it than the news item does. Example: a news item about the Election
Commission launching a new digital platform, and a question asking "What is the
composition of the Election Commission of India?" — KEEP, same body (ECI), reading the
news item gives useful context for this question.

REJECT when the question is about a different specific scheme/body/policy that merely
shares the same general category as the news item (e.g. both are "government welfare
schemes" or "government commissions", but naming different ones). Example: a news item
about the SEED scheme for nomadic communities, and a question about the unrelated NRLM
livelihoods scheme — REJECT, different scheme, sharing only the "government scheme"
category is not enough for an aspirant to be honestly told "this was asked before".

Current-affairs item:
Headline: {headline}
Summary: {summary_text}

Candidate questions:
{numbered}

Return ONLY a JSON object: {{"keep": [0, 2]}} — the 0-indexed numbers of questions to keep.
Empty list if none qualify."""

    resp = _CLIENT.models.generate_content(
        model=TAGGING_MODEL,
        contents=prompt,
        config=types.GenerateContentConfig(
            response_mime_type="application/json",
            thinking_config=types.ThinkingConfig(thinking_budget=0),
        ),
    )
    data = json.loads(resp.text or "{}")
    keep_indices = [i for i in (data.get("keep") or []) if isinstance(i, int) and 0 <= i < len(ordered)]
    return [ordered[i]["id"] for i in keep_indices][:LINK_MATCH_LIMIT]


def ingest_item(
    supabase,
    *,
    source: str,
    source_url: str | None,
    published_date: str,
    title: str,
    raw_text: str,
) -> dict[str, Any]:
    """Runs one raw item through tagging, summary generation, embedding, and PYQ linking,
    then inserts it. Returns the inserted row, or {"skipped_duplicate_of": id, ...} if
    near-identical content already exists (see find_duplicate_item) — checked separately
    from the source_url dedup in current_affairs_ingest.py, which only catches exact-URL
    repeats, not the same event reported under a different URL. Items that fail Gate 2
    (not relevant, or tagging didn't resolve confidently) are still inserted with
    needs_review=True and no summary, matching the same "never silently discard" pattern
    the PDF pipeline uses — an admin can review and manually resolve or delete them."""
    tag = tag_item(title, raw_text)

    if not tag["is_relevant"]:
        row = {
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
        result = supabase.table("current_affairs_items").insert(row).execute()
        return result.data[0]

    summary = generate_summary(title, raw_text, tag)
    # summary["headline"] is the English rewrite (falls back to the raw source title only
    # if the model omitted it) — used for both the stored title and the embedding input,
    # so the feed never shows a non-English headline and the embedding isn't mixing
    # languages against summary["summary"], which is always English.
    embedding = embed_text(f"{summary['headline']}. {summary['summary']}")

    duplicate = find_duplicate_item(supabase, embedding)
    if duplicate is not None:
        return {"skipped_duplicate_of": duplicate["id"], "duplicate_title": duplicate["title"]}

    candidates = find_linked_questions(supabase, embedding)
    linked_ids = verify_linked_questions(supabase, summary["headline"], summary["summary"], candidates)

    row = {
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
        "embedding": embedding,
        "needs_review": False,
        "is_active": True,
    }
    result = supabase.table("current_affairs_items").insert(row).execute()
    return result.data[0]
