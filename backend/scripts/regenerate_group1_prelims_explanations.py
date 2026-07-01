"""
Targeted explanation regeneration for TSPSC Group-I Prelims 2024.

Clears and regenerates:
  - 14 stale questions (answers patched today from the official key)
  - 3 contradiction questions (AI explanation contradicted stored answer)
  - 90 missing questions (Q61–Q150, never processed due to earlier API failure)
  = 107 questions total

Skips:
  - 41 questions that already have correct explanations
  - 8 deleted questions (Q3,4,5,46,54,114,128,135) — they have no valid key answer
"""
from __future__ import annotations

import sys
from pathlib import Path

backend_dir = Path(__file__).parent.parent
sys.path.insert(0, str(backend_dir))

from dotenv import load_dotenv
load_dotenv()

from config import supabase  # noqa: E402
from pipeline import generate_explanations_bulk, CostTracker  # noqa: E402

PAPER_ID   = "6bc3bc2e-6018-48b8-8dd3-ffba45e3d238"
EXAM_NAME  = "TSPSC GROUP 1 PRELIMS"
EXAM_YEAR  = 2024

# Questions whose answers were patched today (had a pre-existing explanation on wrong answer)
STALE_ANSWER_CHANGED = {31, 33, 40, 41, 43, 44, 45, 47, 48, 49, 51, 53, 56, 57, 60}

# Deleted questions — never regenerate explanations for these
DELETED_QNS = {3, 4, 5, 46, 54, 114, 128, 135}


def main() -> None:
    rows = (
        supabase.table("questions")
        .select("id,question_number,explanation_status,answer_status")
        .eq("paper_id", PAPER_ID)
        .eq("is_active", True)
        .execute()
        .data
        or []
    )
    print(f"Fetched {len(rows)} questions for paper {PAPER_ID[:8]}...")

    # Determine which question IDs to clear
    ids_to_clear: list[str] = []
    for r in rows:
        qn = int(r["question_number"])
        if qn in DELETED_QNS:
            continue  # never regenerate deleted questions
        if r["explanation_status"] == "contradiction":
            ids_to_clear.append(r["id"])
            print(f"  🗑️  Q{qn}: clearing contradiction explanation")
        elif qn in STALE_ANSWER_CHANGED and r["explanation_status"] in ("generated", "stale"):
            ids_to_clear.append(r["id"])
            print(f"  🗑️  Q{qn}: clearing stale explanation (answer was patched today)")

    # Clear explanation rows
    if ids_to_clear:
        print(f"\nClearing {len(ids_to_clear)} explanation rows...")
        # Delete in batches of 50
        for i in range(0, len(ids_to_clear), 50):
            batch = ids_to_clear[i:i+50]
            supabase.table("explanations").delete().in_("question_id", batch).execute()
            # Reset explanation_status to 'missing' so pipeline picks them up
            supabase.table("questions").update(
                {"explanation_status": "missing"}
            ).in_("id", batch).execute()
        print(f"  ✅ Cleared {len(ids_to_clear)} explanation rows and reset status to 'missing'")
    else:
        print("  Nothing to clear.")

    # Also ensure deleted questions don't get processed:
    # Set their explanation_status to 'generated' with a stub so pipeline skips them
    print("\nStubbing deleted questions so the pipeline skips them...")
    for r in rows:
        qn = int(r["question_number"])
        if qn not in DELETED_QNS:
            continue
        # Check if explanation row exists
        existing = (
            supabase.table("explanations")
            .select("question_id")
            .eq("question_id", r["id"])
            .execute()
            .data
            or []
        )
        if not existing:
            supabase.table("explanations").upsert(
                [{
                    "question_id": r["id"],
                    "explanation": f"This question (Q{qn}) was officially deleted by TSPSC. No marks are awarded for it.",
                    "source": "official-deleted",
                }],
                on_conflict="question_id",
            ).execute()
        # Mark as generated so pipeline skips it
        supabase.table("questions").update(
            {"explanation_status": "generated", "needs_review": True}
        ).eq("id", r["id"]).execute()
        print(f"  ✅ Q{qn}: stubbed as deleted")

    # Now run bulk generation — skips existing, fills missing
    print("\n🚀 Starting bulk explanation generation...")
    tracker = CostTracker()
    result = generate_explanations_bulk(EXAM_NAME, EXAM_YEAR, tracker=tracker)
    tracker.print_summary()
    print("Result:", result)

    # Final audit
    final = (
        supabase.table("questions")
        .select("question_number,explanation_status")
        .eq("paper_id", PAPER_ID)
        .eq("is_active", True)
        .execute()
        .data
        or []
    )
    from collections import Counter
    status_counts = Counter(r["explanation_status"] for r in final)
    non_deleted = [r for r in final if int(r["question_number"]) not in DELETED_QNS]
    missing_after = [r["question_number"] for r in non_deleted if r["explanation_status"] == "missing"]
    contradiction_after = [r["question_number"] for r in non_deleted if r["explanation_status"] == "contradiction"]
    print("\n📊 Final status:")
    for k, v in sorted(status_counts.items()):
        print(f"  {k}: {v}")
    if missing_after:
        print(f"  ⚠️  Still missing (non-deleted): {missing_after}")
    if contradiction_after:
        print(f"  ⚠️  Contradictions remaining: {contradiction_after}")
    if not missing_after and not contradiction_after:
        print("  🎉 All 142 non-deleted questions now have complete explanations!")


if __name__ == "__main__":
    main()
