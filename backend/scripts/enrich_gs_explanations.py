#!/usr/bin/env python3
"""
Enrich GS explanations with elaborate, authoritative, 3-part structured content:
  📌 Key Concept & Authority
  💡 Step-by-Step Explanation & Option Elimination
  🎯 Exam Trap & High-Yield Takeaway

Usage:
  # Dry-run check for short/unelaborate explanations
  python backend/scripts/enrich_gs_explanations.py --exam-prefix "UPSC" --dry-run

  # Enrich up to 20 questions in UPSC exams
  python backend/scripts/enrich_gs_explanations.py --exam-prefix "UPSC" --limit 20

  # Enrich a specific paper
  python backend/scripts/enrich_gs_explanations.py --exam-name "UPSC PRELIMS GS PAPER 1" --year 2026

  # Re-enrich all short explanations across TSPSC/APPSC
  python backend/scripts/enrich_gs_explanations.py --exam-prefix "TSPSC" --min-words 60
"""

from __future__ import annotations

import argparse
import sys
import time
from pathlib import Path
from typing import Any

# Ensure backend directory is in sys.path
backend_dir = Path(__file__).resolve().parent.parent
if str(backend_dir) not in sys.path:
    sys.path.insert(0, str(backend_dir))

from config import supabase
from pipeline import (
    _call_explanation_api_single,
    BEST_MODEL,
    short_model_name,
)


def is_unelaborate(explanation: str, min_words: int = 50) -> bool:
    """Return True if explanation is short, lacking structured sections, or empty."""
    text = (explanation or "").strip()
    if not text:
        return True
    if "📌" not in text or "💡" not in text:
        return True
    words = len(text.split())
    if words < min_words or words > 140:
        return True
    return False


def enrich_single_question(item: dict[str, Any]) -> tuple[bool, str, int]:
    """Process a single question directly with Gemini 2.5 Flash and atomic upsert."""
    q = item["question"]
    qid = str(q["id"])
    exam_tag = f"{q.get('exam_name')} {q.get('exam_year')} Q{q.get('question_number')}"

    try:
        res = _call_explanation_api_single(q)
        if not res or not str(res.get("explanation") or "").strip():
            return False, f"{exam_tag}: Generation returned empty", 0

        expl_text = str(res.get("explanation") or "").strip()
        words = len(expl_text.split())

        source_label = f"{short_model_name(BEST_MODEL)}-cot"
        if q.get("needs_review", False):
            source_label = f"{source_label}-unverified-answer"

        supabase.table("explanations").upsert({
            "question_id": qid,
            "explanation": expl_text,
            "source": source_label,
        }, on_conflict="question_id").execute()

        return True, exam_tag, words
    except Exception as e:
        return False, f"{exam_tag}: {e}", 0


def main() -> int:
    parser = argparse.ArgumentParser(description="Enrich GS question explanations to crisp 70-100 word format.")
    parser.add_argument("--exam-prefix", type=str, default="", help="Filter by exam_name prefix (e.g. UPSC, TSPSC, APPSC)")
    parser.add_argument("--exam-name", type=str, default="", help="Filter by exact exam_name")
    parser.add_argument("--year", type=int, default=None, help="Filter by exam_year")
    parser.add_argument("--limit", type=int, default=0, help="Max questions to enrich (0 = all)")
    parser.add_argument("--min-words", type=int, default=50, help="Threshold under which explanation is considered short")
    parser.add_argument("--workers", type=int, default=3, help="Concurrent worker threads (default 3)")
    parser.add_argument("--force", action="store_true", help="Re-generate even if already elaborate")
    parser.add_argument("--dry-run", action="store_true", help="Only inspect without modifying DB")
    args = parser.parse_args()

    print(f"\n🔍 Scanning questions for enrichment (prefix='{args.exam_prefix}', exact='{args.exam_name}', year={args.year})...")

    # 1. Fetch questions
    offset = 0
    all_qs: list[dict[str, Any]] = []
    while True:
        query = supabase.table("questions").select(
            "id, exam_name, exam_year, question_number, question_text, option_a, option_b, option_c, option_d, correct_answer, needs_review"
        ).eq("needs_review", False).eq("is_active", True).range(offset, offset + 999)

        if args.exam_prefix:
            query = query.ilike("exam_name", f"{args.exam_prefix}%")
        if args.exam_name:
            query = query.eq("exam_name", args.exam_name)
        if args.year:
            query = query.eq("exam_year", args.year)

        batch = query.execute().data or []
        all_qs.extend(batch)
        if len(batch) < 1000:
            break
        offset += 1000

    print(f"  Found {len(all_qs)} verified active questions.")
    if not all_qs:
        return 0

    # 2. Fetch existing explanations
    ids = [str(q["id"]) for q in all_qs]
    expl_map: dict[str, dict[str, Any]] = {}
    for i in range(0, len(ids), 200):
        chunk = ids[i:i + 200]
        res = supabase.table("explanations").select("question_id, explanation, source").in_("question_id", chunk).execute()
        for row in (res.data or []):
            expl_map[str(row["question_id"])] = row

    # 3. Identify questions needing enrichment
    targets: list[dict[str, Any]] = []
    for q in all_qs:
        qid = str(q["id"])
        expl = expl_map.get(qid)
        curr_text = str(expl.get("explanation") or "").strip() if expl else ""
        
        needs_work = False
        if not curr_text:
            needs_work = True
        elif args.force:
            needs_work = True
        elif is_unelaborate(curr_text, args.min_words):
            needs_work = True

        if needs_work:
            targets.append({
                "question": q,
                "current_len": len(curr_text.split()) if curr_text else 0,
                "current_preview": curr_text[:80] + ("..." if len(curr_text) > 80 else ""),
            })

    print(f"  Target questions needing crisp enrichment: {len(targets)}")
    if args.limit > 0:
        targets = targets[:args.limit]
        print(f"  Capped to --limit {args.limit}")

    if args.dry_run:
        print("\n[DRY RUN PREVIEW]")
        for idx, item in enumerate(targets[:10], 1):
            q = item["question"]
            print(f"  {idx}. [{q.get('exam_name')} {q.get('exam_year')} Q{q.get('question_number')}] (Words: {item['current_len']})")
            print(f"     Preview: {item['current_preview'] or '[EMPTY]'}")
        return 0

    # 4. Generate crisp explanations concurrently
    from concurrent.futures import ThreadPoolExecutor, as_completed

    print(f"\n🚀 Generating crisp explanations for {len(targets)} questions with {args.workers} workers...")
    enriched_count = 0
    errors_count = 0
    start_time = time.time()

    with ThreadPoolExecutor(max_workers=args.workers) as executor:
        futures = {executor.submit(enrich_single_question, item): item for item in targets}
        completed = 0
        for future in as_completed(futures):
            completed += 1
            success, msg, words = future.result()
            if success:
                enriched_count += 1
                print(f"  [{completed}/{len(targets)}] ✅ {msg} ({words} words)")
            else:
                errors_count += 1
                print(f"  [{completed}/{len(targets)}] ❌ {msg}")

    elapsed = round(time.time() - start_time, 1)
    print(f"\n✨ Enrichment finished in {elapsed}s! Enriched: {enriched_count}, Errors: {errors_count}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
