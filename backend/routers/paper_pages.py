"""Data for the public paper pages (https://parikshagpt.in/papers/<slug>).

GET /meta/paper-pages   one entry per previous-year paper: its question count, the
                        subject split, the most-asked topics, how the questions were
                        framed, and 10 solved sample questions with answers and
                        explanations.

The website build (scripts/generate-paper-pages.ts) calls this once per deploy and
writes static HTML from it. It exists so the database itself never has to be readable
with the public key: this endpoint uses the backend's service key and only ever
returns 10 answered questions per paper, the same ones the public pages show. Every
other answer stays behind the gated practice endpoints.

The result is cached in-process for an hour, and only one request at a time rebuilds
it, so repeated calls cannot load the database.
"""
from __future__ import annotations

import math
import re
import threading
import time
from typing import Any

from fastapi import APIRouter, HTTPException, Response

from config import supabase

router = APIRouter()

SAMPLE_COUNT = 10
MIN_PAPER_QUESTIONS = 20
CACHE_TTL_S = 3600
PAGE_SIZE = 1000

QUESTION_COLUMNS = ",".join([
    "id", "exam_name", "exam_year", "question_number", "question_text",
    "option_a", "option_b", "option_c", "option_d", "correct_answer", "answer_status",
    "subject", "topic", "question_type", "public_visibility", "needs_review", "has_image", "passage",
])

HIDDEN_VISIBILITY = {"hidden_structural", "hidden_quality"}

# Subjects whose questions often need a figure, table or long working, which a
# short static preview cannot show well. Used only when a paper has enough others.
SKIP_SAMPLE_SUBJECTS = {
    "Arithmetic & Reasoning", "Quantitative Aptitude", "Logical Reasoning", "English Language", "General English",
}

_NEEDS_PICTURE = re.compile(r"deleted by the commission|figure|diagram|graph|table given|given table|shown below|image", re.I)
_ASSERTION = re.compile(r"\bassertion\b|\(A\)\s*:.*\(R\)\s*:", re.I | re.S)
_MATCH = re.compile(r"\bmatch the following\b|\bmatch list|\blist[- ]?i\b.*\blist[- ]?ii\b", re.I | re.S)
_HOW_MANY = re.compile(r"how many of the (above|following|given)", re.I)
_STATEMENT = re.compile(
    r"consider the following statements?|which of the (above|following|given) statements?"
    r"|following statements? (is|are)|statement[- ]?(i|1)\b",
    re.I,
)
_GENERIC_TOPIC = re.compile(r"^(general|other|misc)", re.I)

_cache: dict[str, Any] = {"at": 0.0, "data": None}
_cache_lock = threading.Lock()


# ── Pure helpers (tested directly) ─────────────────────────────────────────

def is_visible(row: dict) -> bool:
    return row.get("public_visibility") not in HIDDEN_VISIBILITY


def detect_format(row: dict) -> str:
    qtype = str(row.get("question_type") or "").lower()
    text = str(row.get("question_text") or "")
    if qtype == "assertionreason" or _ASSERTION.search(text):
        return "assertion"
    if qtype == "match" or _MATCH.search(text):
        return "match"
    if _HOW_MANY.search(text):
        return "howMany"
    if qtype == "statement" or _STATEMENT.search(text):
        return "statement"
    return "direct"


def _qnum(row: dict) -> int:
    n = row.get("question_number")
    return n if isinstance(n, int) else 9999


def is_sample_candidate(row: dict, allow_any_subject: bool = False) -> bool:
    text = str(row.get("question_text") or "").strip()
    options = [str(row.get(f"option_{k}") or "").strip() for k in "abcd"]
    if not is_visible(row) or row.get("needs_review") or row.get("has_image"):
        return False
    if str(row.get("passage") or "").strip():
        return False
    if str(row.get("correct_answer") or "").strip().upper() not in {"A", "B", "C", "D"}:
        return False
    if row.get("answer_status") not in {"verified", "unknown"}:
        return False
    if not allow_any_subject and (row.get("subject") or "") in SKIP_SAMPLE_SUBJECTS:
        return False
    if len(text) < 25 or len(text) > 700 or _NEEDS_PICTURE.search(text):
        return False
    if any(not o or len(o) > 220 for o in options):
        return False
    return True


def spread_across_subjects(rows: list[dict], count: int, subject_order: list[str]) -> list[dict]:
    """Pick up to `count` questions spread across subjects, from evenly spaced
    points in each subject, returned in the paper's own order."""
    if not rows or count <= 0:
        return []
    by_subject: dict[str, list[dict]] = {}
    for r in rows:
        by_subject.setdefault(r.get("subject") or "Other", []).append(r)
    for items in by_subject.values():
        items.sort(key=_qnum)
    order = [s for s in subject_order if s in by_subject] + [s for s in by_subject if s not in subject_order]
    step = max(1, math.ceil(count / len(order)) + 1)
    picked: list[dict] = []
    picked_ids: set = set()
    rnd = 0
    while len(picked) < count:
        added = False
        for s in order:
            items = by_subject[s]
            start = (rnd * len(items)) // step
            item = next((r for i, r in enumerate(items) if i >= start and r["id"] not in picked_ids), None)
            if item is None:
                item = next((r for r in items if r["id"] not in picked_ids), None)
            if item is not None:
                picked.append(item)
                picked_ids.add(item["id"])
                added = True
            if len(picked) >= count:
                break
        if not added:
            break
        rnd += 1
    return sorted(picked, key=_qnum)


def summarise_paper(rows: list[dict]) -> dict:
    """Counts for one paper's visible questions."""
    subjects: dict[str, int] = {}
    topics: dict[tuple[str, str], int] = {}
    formats = {"statement": 0, "howMany": 0, "match": 0, "assertion": 0, "direct": 0}
    for r in rows:
        subject = str(r.get("subject") or "Other").strip()
        subjects[subject] = subjects.get(subject, 0) + 1
        topic = str(r.get("topic") or "").strip()
        if topic and topic.lower() != subject.lower() and not _GENERIC_TOPIC.match(topic):
            topics[(topic, subject)] = topics.get((topic, subject), 0) + 1
        formats[detect_format(r)] += 1
    subject_list = sorted(({"name": k, "count": v} for k, v in subjects.items()), key=lambda s: -s["count"])
    topic_list = sorted(
        ({"name": t, "subject": s, "count": n} for (t, s), n in topics.items() if n >= 2),
        key=lambda t: -t["count"],
    )[:8]
    return {"total": len(rows), "subjects": subject_list, "topics": topic_list, "formats": formats}


def sample_shortlist(rows: list[dict], subject_order: list[str]) -> list[dict]:
    """Up to 3× SAMPLE_COUNT candidates, before checking which have explanations."""
    candidates = [r for r in rows if is_sample_candidate(r)]
    # A paper that is mostly maths or reasoning falls back to its own reasoning
    # questions (still none with figures or tables).
    if len(candidates) < SAMPLE_COUNT * 2:
        candidates = [r for r in rows if is_sample_candidate(r, allow_any_subject=True)]
    verified = [r for r in candidates if r.get("answer_status") == "verified"]
    # Prefer answers checked against a key; others only when there are too few,
    # and those are labelled as from an unofficial key.
    pool = verified if len(verified) >= SAMPLE_COUNT else candidates
    return spread_across_subjects(pool, SAMPLE_COUNT * 3, subject_order)


def public_sample(row: dict, explanation: str) -> dict:
    answer = str(row.get("correct_answer") or "").strip().upper()
    return {
        "question_number": row.get("question_number"),
        "subject": row.get("subject"),
        "topic": row.get("topic"),
        "question_text": str(row.get("question_text") or "").strip(),
        "options": {k.upper(): str(row.get(f"option_{k}") or "").strip() for k in "abcd"},
        "answer": answer,
        "explanation": explanation,
        "unofficial": row.get("answer_status") != "verified",
    }


def build_paper_pages(all_rows: list[dict], explanations_for) -> list[dict]:
    """Group rows into papers and build each paper's public data.
    `explanations_for(ids)` returns {question_id: explanation} for the ids it is given."""
    groups: dict[tuple[str, int], list[dict]] = {}
    for r in all_rows:
        name = " ".join(str(r.get("exam_name") or "").split())
        year = r.get("exam_year")
        if not name or not year:
            continue
        groups.setdefault((name, int(year)), []).append(r)

    papers: list[dict] = []
    shortlists: dict[tuple[str, int], list[dict]] = {}
    for key, rows_all in groups.items():
        rows = [r for r in rows_all if is_visible(r)]
        if len(rows) < MIN_PAPER_QUESTIONS:
            continue
        summary = summarise_paper(rows)
        shortlists[key] = sample_shortlist(rows, [s["name"] for s in summary["subjects"]])
        papers.append({"exam_name": key[0], "exam_year": key[1], **summary, "samples": []})

    ids = [r["id"] for items in shortlists.values() for r in items]
    explanations = explanations_for(ids) if ids else {}

    for paper in papers:
        key = (paper["exam_name"], paper["exam_year"])
        with_explanation = [r for r in shortlists.get(key, []) if explanations.get(r["id"])]
        chosen = spread_across_subjects(with_explanation, SAMPLE_COUNT, [s["name"] for s in paper["subjects"]])
        paper["samples"] = [public_sample(r, explanations[r["id"]]) for r in chosen]
    return sorted(papers, key=lambda p: (p["exam_name"], -p["exam_year"]))


# ── Database reads ─────────────────────────────────────────────────────────

def _fetch_all_questions() -> list[dict]:
    rows: list[dict] = []
    offset = 0
    while True:
        res = (
            supabase.table("questions")
            .select(QUESTION_COLUMNS)
            .eq("is_active", True)
            .order("id")
            .range(offset, offset + PAGE_SIZE - 1)
            .execute()
        )
        batch = res.data or []
        rows.extend(batch)
        if len(batch) < PAGE_SIZE:
            return rows
        offset += PAGE_SIZE


def _fetch_explanations(ids: list[str]) -> dict[str, str]:
    out: dict[str, str] = {}
    for i in range(0, len(ids), 100):
        res = (
            supabase.table("explanations")
            .select("question_id,explanation,created_at")
            .in_("question_id", ids[i:i + 100])
            .order("created_at", desc=True)
            .execute()
        )
        for r in res.data or []:
            text = str(r.get("explanation") or "").strip()
            qid = r.get("question_id")
            # Newest first, so keep the first one seen for each question.
            if text and qid and qid not in out:
                out[qid] = text
    return out


def _now() -> float:
    return time.time()


def get_paper_pages() -> dict:
    cached = _cache.get("data")
    if cached is not None and _now() - _cache["at"] < CACHE_TTL_S:
        return cached
    with _cache_lock:
        cached = _cache.get("data")
        if cached is not None and _now() - _cache["at"] < CACHE_TTL_S:
            return cached
        try:
            papers = build_paper_pages(_fetch_all_questions(), _fetch_explanations)
        except Exception as error:  # keep serving the last good copy if there is one
            print(f"[paper-pages] rebuild failed: {error}")
            if cached is not None:
                return cached
            raise
        data = {"generated_at": int(_now()), "papers": papers}
        _cache["data"] = data
        _cache["at"] = _now()
        return data


def _free_paper_keys() -> frozenset | None:
    """The (exam_name_lower, year) pairs free users may practise in full, or None
    when they cannot be read (the pages then make no claim either way)."""
    try:
        from subscriptions import _get_free_papers_set
        from papers import normalize_exam_name
        keys = _get_free_papers_set()
        return frozenset((normalize_exam_name(name).lower(), year) for name, year in keys) if keys else None
    except Exception as error:
        print(f"[paper-pages] free papers unavailable: {error}")
        return None


def with_free_flags(data: dict, free_keys: frozenset | None) -> dict:
    """A copy of `data` whose papers each carry `free`: True when free users may
    practise the whole paper, False when it needs Premium, None when unknown. The
    cached copy is left as it is, because the free list changes on its own clock."""
    def flag(paper: dict) -> bool | None:
        if free_keys is None:
            return None
        name = re.sub(r"\s+", " ", str(paper.get("exam_name") or "").strip()).lower()
        return (name, paper.get("exam_year")) in free_keys

    return {**data, "papers": [{**p, "free": flag(p)} for p in data.get("papers", [])]}


@router.get("/meta/paper-pages")
async def paper_pages(response: Response):
    try:
        data = get_paper_pages()
    except Exception:
        raise HTTPException(503, "Paper pages are not available right now")
    response.headers["Cache-Control"] = "public, max-age=600"
    return with_free_flags(data, _free_paper_keys())
