"""
fix_tspsc_match_questions.py
============================
Find all match-the-following questions in the DB that are missing __MATCH__: column data
(stored as image-only with just the stem), recover the column data from the per-page
vision cache, and patch the question_text + has_image in Supabase.

Run from backend/ directory:
    python scripts/fix_tspsc_match_questions.py [--exam "TSPSC GROUP 2 PAPER 4"] [--dry-run]
"""
from __future__ import annotations
import argparse
import glob
import json
import os
import sys
from pathlib import Path

# ── Setup ─────────────────────────────────────────────────────────────────────
ROOT = Path(__file__).parent.parent
sys.path.insert(0, str(ROOT))
from config import supabase  # type: ignore

CACHE_DIR = ROOT / "cache"


def find_match_data_in_cache(question_number: int, exam_name: str) -> dict | None:
    """Search all univ_v43_* cache files for a match question with the given number."""
    # Check all possible PDF hashes
    for filepath in sorted(CACHE_DIR.glob("univ_v43_*.json")):
        try:
            data = json.loads(filepath.read_text(encoding="utf-8"))
            if not isinstance(data, list):
                continue
            for q in data:
                qn = q.get("q_num") or q.get("question_number")
                if qn != question_number:
                    continue
                # This question number matches — check if it has match cols
                col1 = q.get("match_col1") or []
                col2 = q.get("match_col2") or []
                if col1 and col2:
                    return {
                        "col1": col1,
                        "col2": col2,
                        "question_text": q.get("question") or q.get("question_text") or "",
                        "source": str(filepath.name),
                    }
        except Exception:
            continue
    # Also check tcsion_v12_* caches (older TSPSC format)
    for filepath in sorted(CACHE_DIR.glob("tcsion_v12_*.json")):
        try:
            data = json.loads(filepath.read_text(encoding="utf-8"))
            if not isinstance(data, list):
                continue
            for q in data:
                qn = q.get("q_num") or q.get("question_number")
                if qn != question_number:
                    continue
                qt = (q.get("question_text") or q.get("question") or "").lower()
                if "match" not in qt:
                    continue
                col1 = q.get("match_col1") or []
                col2 = q.get("match_col2") or []
                if col1 and col2:
                    return {
                        "col1": col1,
                        "col2": col2,
                        "question_text": q.get("question") or q.get("question_text") or "",
                        "source": str(filepath.name),
                    }
        except Exception:
            continue
    return None


def build_question_text_with_match(stem: str, col1: list, col2: list) -> str:
    """Embed match column data into question_text using the __MATCH__: format."""
    payload = json.dumps({"col1": col1, "col2": col2}, ensure_ascii=False)
    clean_stem = stem.strip()
    # If __MATCH__: is already in the stem (shouldn't be), don't double-embed
    if "__MATCH__:" in clean_stem:
        return clean_stem
    return clean_stem + "\n\n__MATCH__:" + payload


def main():
    parser = argparse.ArgumentParser(description="Fix match-the-following questions missing __MATCH__: data")
    parser.add_argument("--exam", default="", help='Exam name filter e.g. "TSPSC GROUP 2 PAPER 4"')
    parser.add_argument("--dry-run", action="store_true", help="Print what would be done without writing to DB")
    args = parser.parse_args()

    print("=" * 70)
    print("🔧 TSPSC Match Question Fixer")
    print("=" * 70)

    # ── 1. Fetch all match questions from DB that are missing __MATCH__: ──────
    print(f"\n📋 Fetching match questions from DB{' for: ' + args.exam if args.exam else ' (all exams)'}...")

    query = (
        supabase.table("questions")
        .select("id, question_number, question_text, exam_name, exam_year, has_image, question_type")
        .in_("question_type", ["Match", "match", "MATCH"])
    )
    if args.exam:
        query = query.ilike("exam_name", f"%{args.exam}%")

    rows = []
    offset = 0
    while True:
        batch = query.range(offset, offset + 999).execute().data or []
        rows.extend(batch)
        if len(batch) < 1000:
            break
        offset += 1000

    print(f"   Found {len(rows)} Match-type questions in DB")

    # Filter to those WITHOUT __MATCH__: in question_text
    broken = [
        r for r in rows
        if "__MATCH__:" not in (r.get("question_text") or "")
    ]
    print(f"   {len(broken)} are missing __MATCH__: column data (showing as image-only)")

    if not broken:
        print("\n✅ All match questions already have column data! Nothing to fix.")
        return

    # ── 2. For each broken question, search the cache ─────────────────────────
    fixed = 0
    not_found = []

    for row in broken:
        q_num = row["question_number"]
        exam = row["exam_name"]
        q_id = row["id"]
        current_text = row["question_text"] or ""

        match_data = find_match_data_in_cache(q_num, exam)

        if not match_data:
            not_found.append(f"Q{q_num} ({exam})")
            continue

        col1 = match_data["col1"]
        col2 = match_data["col2"]
        # Use the cached stem if current stem is very short, else keep current
        stem = current_text.strip() or match_data["question_text"].strip()
        new_text = build_question_text_with_match(stem, col1, col2)

        # Determine if still needs image (asymmetric match)
        is_asymmetric = len(col1) != len(col2)

        print(f"\n  Q{q_num} [{exam}]")
        print(f"    col1 ({len(col1)} items): {col1}")
        print(f"    col2 ({len(col2)} items): {col2}")
        print(f"    asymmetric={is_asymmetric} | source={match_data['source']}")

        if args.dry_run:
            print(f"    [DRY RUN] Would update question_text + has_image in DB")
            fixed += 1
            continue

        # Update DB
        try:
            supabase.table("questions").update({
                "question_text": new_text,
                "has_image": is_asymmetric,  # symmetric=no image needed, asymmetric=keep image
                "needs_review": is_asymmetric,
            }).eq("id", q_id).execute()
            fixed += 1
            print(f"    ✅ Updated!")
        except Exception as e:
            print(f"    ❌ Update failed: {e}")

    # ── 3. Summary ────────────────────────────────────────────────────────────
    print(f"\n{'=' * 70}")
    print(f"✅ Fixed: {fixed}/{len(broken)} broken match questions")
    if not_found:
        print(f"⚠️  Could not find cache data for {len(not_found)} questions:")
        for n in not_found[:20]:
            print(f"   - {n}")
        if len(not_found) > 20:
            print(f"   ... and {len(not_found) - 20} more")
        print("\n   These need re-upload of the original PDF.")
    print("=" * 70)


if __name__ == "__main__":
    main()
