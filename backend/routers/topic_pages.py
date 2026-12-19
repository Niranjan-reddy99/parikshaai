"""Data for the public topic pages (https://parikshagpt.in/questions/<subject>/<topic>).

GET /meta/topic-pages   one entry per syllabus topic that has enough questions: how
                        many previous-year questions the bank holds on it, which
                        papers and years asked them, the sub-topics inside it, how
                        the questions were framed, and up to 20 solved questions
                        with answers and explanations, spread across exams and years.
                        Only questions with nothing known to be wrong are shown
                        (see is_clean_sample).

Students search by topic ("Telangana Movement MCQs", "Fundamental Rights previous
year questions") at least as often as by paper. The paper pages cover the second
kind of search; these pages cover the first.

The website build (scripts/generate-topic-pages.ts) calls this once per deploy and
writes static HTML from it. Like /meta/paper-pages it reads the database with the
backend's service key and returns only a capped number of answered questions per
topic; every other answer stays behind the gated practice endpoints.

Cached in-process for an hour; one rebuild at a time.
"""
from __future__ import annotations

import re
import threading
import time
from typing import Any, Callable

from fastapi import APIRouter, HTTPException, Response

from config import supabase
from routers.paper_pages import detect_format, is_sample_candidate, is_visible, public_sample

router = APIRouter()

TOPIC_SAMPLE_COUNT = 20
MIN_TOPIC_QUESTIONS = 25
MIN_TOPIC_SAMPLES = 8
CACHE_TTL_S = 3600
PAGE_SIZE = 1000

TOPIC_COLUMNS = ",".join([
    "id", "exam_name", "exam_year", "question_number", "question_text",
    "option_a", "option_b", "option_c", "option_d", "correct_answer", "answer_status",
    "subject", "topic", "question_type", "public_visibility", "needs_review", "has_image", "passage",
    "practice_ready", "canonical_subject", "canonical_topic_family", "canonical_subtopic_family",
    "explanation_status", "structural_status", "flag_count", "review_required",
])

# An explanation that names a different option as the answer than the key does.
_EXPLAINED_ANSWER = re.compile(r"(?:correct\s+(?:answer|option)\s+is|answer\s+is|answer:)\s*\(?\s*([A-D])\b\s*\)?", re.I)

_GENERIC = re.compile(r"^(general|other|others|misc|miscellaneous|unclassified)\b", re.I)

_cache: dict[str, Any] = {"at": 0.0, "data": None}
_cache_lock = threading.Lock()


# ── Pure helpers (tested directly) ─────────────────────────────────────────

def _clean(value: Any) -> str:
    return " ".join(str(value or "").split())


def topic_key(row: dict) -> tuple[str, str] | None:
    """(subject, topic) for a row, or None when it has no usable topic."""
    subject = _clean(row.get("canonical_subject"))
    topic = _clean(row.get("canonical_topic_family"))
    if not subject or not topic or _GENERIC.match(topic) or _GENERIC.match(subject):
        return None
    return subject, topic


def is_clean_sample(row: dict, explanation: str | None = None) -> bool:
    """Only questions with nothing known to be wrong go on a public topic page: the
    answer checked against an official key, an explanation written, a valid
    structure, no student report, no pending review, four different options, no
    broken characters, and (when given) an explanation that agrees with the key."""
    if not is_sample_candidate(row, allow_any_subject=True):
        return False
    if row.get("answer_status") != "verified":
        return False
    if row.get("explanation_status") not in (None, "generated"):
        return False
    if row.get("structural_status") not in (None, "valid"):
        return False
    if (row.get("flag_count") or 0) > 0 or row.get("review_required"):
        return False
    options = [_clean(row.get(f"option_{k}")).lower() for k in "abcd"]
    if len(set(options)) < 4:
        return False
    text = " ".join([str(row.get("question_text") or "")] + options)
    if "\ufffd" in text:
        return False
    if explanation is not None:
        key = str(row.get("correct_answer") or "").strip().upper()
        named = {m.upper() for m in _EXPLAINED_ANSWER.findall(explanation)}
        if named and key not in named:
            return False
    return True


def counts_by_paper(rows: list[dict]) -> list[dict]:
    papers: dict[tuple[str, int], int] = {}
    for r in rows:
        name = _clean(r.get("exam_name"))
        year = r.get("exam_year")
        if name and isinstance(year, int):
            papers[(name, year)] = papers.get((name, year), 0) + 1
    return sorted(
        ({"exam_name": n, "exam_year": y, "count": c} for (n, y), c in papers.items()),
        key=lambda p: (-p["count"], -p["exam_year"], p["exam_name"]),
    )


def counts_by_subtopic(rows: list[dict], limit: int = 8) -> list[dict]:
    subs: dict[str, int] = {}
    for r in rows:
        name = _clean(r.get("canonical_subtopic_family"))
        if name and not _GENERIC.match(name):
            subs[name] = subs.get(name, 0) + 1
    ranked = sorted(({"name": k, "count": v} for k, v in subs.items() if v >= 2), key=lambda s: (-s["count"], s["name"]))
    return ranked[:limit]


def spread_across_exams(rows: list[dict], count: int) -> list[dict]:
    """Up to `count` rows, taken in turn from each exam (newest papers first), so
    one paper never fills a topic page. Verified answers come first in each exam."""
    by_exam: dict[str, list[dict]] = {}
    for r in rows:
        by_exam.setdefault(_clean(r.get("exam_name")), []).append(r)
    for items in by_exam.values():
        items.sort(key=lambda r: (
            r.get("answer_status") != "verified",
            -(r.get("exam_year") or 0),
            r.get("question_number") if isinstance(r.get("question_number"), int) else 9999,
            str(r.get("id")),
        ))
    # Exams with the most questions on the topic go first; ties by name, so the pick never changes between builds.
    order = sorted(by_exam, key=lambda e: (-len(by_exam[e]), e))
    picked: list[dict] = []
    depth = 0
    while len(picked) < count:
        added = False
        for e in order:
            if depth < len(by_exam[e]):
                picked.append(by_exam[e][depth])
                added = True
                if len(picked) >= count:
                    break
        if not added:
            break
        depth += 1
    return picked


def build_topic_pages(all_rows: list[dict], explanations_for: Callable[[list[str]], dict[str, str]]) -> list[dict]:
    """Group practice-ready, public rows by topic and build each topic's data.
    `explanations_for(ids)` returns {question_id: explanation} for the ids given."""
    groups: dict[tuple[str, str], list[dict]] = {}
    for r in all_rows:
        if not r.get("practice_ready") or not is_visible(r):
            continue
        key = topic_key(r)
        if key:
            groups.setdefault(key, []).append(r)

    topics: list[dict] = []
    shortlists: dict[tuple[str, str], list[dict]] = {}
    for key, rows in groups.items():
        if len(rows) < MIN_TOPIC_QUESTIONS:
            continue
        candidates = [r for r in rows if is_clean_sample(r)]
        shortlists[key] = spread_across_exams(candidates, TOPIC_SAMPLE_COUNT * 3)
        formats = {"statement": 0, "howMany": 0, "match": 0, "assertion": 0, "direct": 0}
        for r in rows:
            formats[detect_format(r)] += 1
        years = [r["exam_year"] for r in rows if isinstance(r.get("exam_year"), int)]
        topics.append({
            "subject": key[0],
            "topic": key[1],
            "total": len(rows),
            "first_year": min(years) if years else None,
            "last_year": max(years) if years else None,
            "papers": counts_by_paper(rows),
            "subtopics": counts_by_subtopic(rows),
            "formats": formats,
            "samples": [],
        })

    ids = [r["id"] for items in shortlists.values() for r in items]
    explanations = explanations_for(ids) if ids else {}

    out: list[dict] = []
    for t in topics:
        shortlist = shortlists.get((t["subject"], t["topic"]), [])
        with_explanation = [r for r in shortlist if explanations.get(r["id"]) and is_clean_sample(r, explanations[r["id"]])]
        chosen = spread_across_exams(with_explanation, TOPIC_SAMPLE_COUNT)
        if len(chosen) < MIN_TOPIC_SAMPLES:
            continue
        t["samples"] = [
            {**public_sample(r, explanations[r["id"]]), "exam_name": _clean(r.get("exam_name")), "exam_year": r.get("exam_year")}
            for r in chosen
        ]
        out.append(t)
    return sorted(out, key=lambda t: (t["subject"], -t["total"], t["topic"]))


# ── Database reads ─────────────────────────────────────────────────────────

def _fetch_rows() -> list[dict]:
    rows: list[dict] = []
    offset = 0
    while True:
        res = (
            supabase.table("questions")
            .select(TOPIC_COLUMNS)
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
            if text and qid and qid not in out:  # newest first
                out[qid] = text
    return out


def _now() -> float:
    return time.time()


def get_topic_pages() -> dict:
    cached = _cache.get("data")
    if cached is not None and _now() - _cache["at"] < CACHE_TTL_S:
        return cached
    with _cache_lock:
        cached = _cache.get("data")
        if cached is not None and _now() - _cache["at"] < CACHE_TTL_S:
            return cached
        try:
            topics = build_topic_pages(_fetch_rows(), _fetch_explanations)
        except Exception as error:  # keep serving the last good copy if there is one
            print(f"[topic-pages] rebuild failed: {error}")
            if cached is not None:
                return cached
            raise
        data = {"generated_at": int(_now()), "topics": topics}
        _cache["data"] = data
        _cache["at"] = _now()
        return data


@router.get("/meta/topic-pages")
async def topic_pages(response: Response):
    try:
        data = get_topic_pages()
    except Exception:
        raise HTTPException(503, "Topic pages are not available right now")
    response.headers["Cache-Control"] = "public, max-age=600"
    return data
