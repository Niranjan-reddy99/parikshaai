"""Free topic practice: the clean questions a free student may practise in each topic.

The list lives in the ``free_topic_questions`` table and is rebuilt every 6 hours
by ``refresh_free_topic_questions()`` (see migrations/20261208_free_topic_questions.sql),
which picks up to ``FREE_PER_TOPIC`` questions per topic that are complete, keyed,
explained and not repeats.

This module keeps an in-process copy of that list:

* refreshed every ``_TTL_S`` seconds;
* a failed read keeps the last good copy (a database blip never locks students out
  or opens everything up);
* each explanation is checked once more against the answer key on load, and a
  question whose explanation disagrees with its key is dropped from the list.

When the table does not exist yet (migration not applied), the list is simply
empty: free students then see topics as locked, exactly as before.
"""
from __future__ import annotations

import threading
import time
from typing import Any

from config import supabase
from meta_cache import _explanation_contradicts_answer

FREE_PER_TOPIC = 5
_TTL_S = 30 * 60
_PAGE = 1000
_BATCH = 150

_lock = threading.Lock()
_by_topic: dict[tuple[str, str], list[str]] = {}
_ids: frozenset[str] = frozenset()
_loaded_at = 0.0


def _norm(value: Any) -> str:
    return str(value or "").strip().lower()


def _read_rows() -> list[dict]:
    rows: list[dict] = []
    offset = 0
    while True:
        res = (
            supabase.table("free_topic_questions")
            .select("question_id, canonical_subject, canonical_topic_family, rank")
            .order("canonical_subject")
            .order("canonical_topic_family")
            .order("rank")
            .range(offset, offset + _PAGE - 1)
            .execute()
        )
        batch = res.data or []
        rows.extend(batch)
        if len(batch) < _PAGE:
            return rows
        offset += _PAGE


def _contradicting_ids(question_ids: list[str]) -> set[str]:
    """IDs whose stored explanation argues for a different option than the key."""
    bad: set[str] = set()
    for start in range(0, len(question_ids), _BATCH):
        chunk = question_ids[start:start + _BATCH]
        expl = supabase.table("explanations").select("question_id, explanation").in_("question_id", chunk).execute()
        keys = supabase.table("questions").select("id, correct_answer").in_("id", chunk).execute()
        key_by_id = {str(r.get("id")): str(r.get("correct_answer") or "") for r in (keys.data or [])}
        for row in expl.data or []:
            qid = str(row.get("question_id") or "")
            text = str(row.get("explanation") or "")
            key = key_by_id.get(qid, "")
            if not qid or not text.strip() or not key:
                bad.add(qid)
            elif _explanation_contradicts_answer(text, key):
                bad.add(qid)
    return bad


def _load() -> None:
    global _by_topic, _ids, _loaded_at
    rows = _read_rows()
    all_ids = [str(r["question_id"]) for r in rows if r.get("question_id")]
    bad = _contradicting_ids(all_ids) if all_ids else set()
    by_topic: dict[tuple[str, str], list[str]] = {}
    for r in rows:
        qid = str(r.get("question_id") or "")
        if not qid or qid in bad:
            continue
        key = (_norm(r.get("canonical_subject")), _norm(r.get("canonical_topic_family")))
        bucket = by_topic.setdefault(key, [])
        if len(bucket) < FREE_PER_TOPIC:
            bucket.append(qid)
    _by_topic = by_topic
    _ids = frozenset(q for bucket in by_topic.values() for q in bucket)
    _loaded_at = time.time()
    if bad:
        print(f"INFO free topic list: dropped {len(bad)} question(s) whose explanation disagrees with the key")


def _ensure_fresh() -> None:
    global _loaded_at
    if _loaded_at and time.time() - _loaded_at < _TTL_S:
        return
    with _lock:
        if _loaded_at and time.time() - _loaded_at < _TTL_S:
            return
        try:
            _load()
        except Exception as exc:  # keep the last good copy; retry after a short pause
            print(f"WARN free topic list refresh failed: {exc}")
            _loaded_at = time.time() - _TTL_S + 60


def free_question_ids_for_topic(subject: str, topic: str) -> list[str]:
    """Free question IDs for one topic, in display order (may be fewer than 5)."""
    _ensure_fresh()
    return list(_by_topic.get((_norm(subject), _norm(topic)), []))


def is_free_topic_question(question_id: str) -> bool:
    _ensure_fresh()
    return str(question_id or "") in _ids


def free_question_ids() -> frozenset[str]:
    _ensure_fresh()
    return _ids


def free_counts_by_topic() -> dict[str, int]:
    """``"<subject>::<topic>"`` (lower-case) -> number of free questions."""
    _ensure_fresh()
    return {f"{s}::{t}": len(ids) for (s, t), ids in _by_topic.items() if ids}


def invalidate() -> None:
    """Force a reload on next use (e.g. after an admin edit)."""
    global _loaded_at
    _loaded_at = 0.0
