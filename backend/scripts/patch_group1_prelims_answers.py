"""
Patch correct_answer for TSPSC Group-I Prelims 2024 using the official
Preliminary Master Key (Final Key).

Mapping  :  1→A  2→B  3→C  4→D   'D' = deleted question
Deleted Qs:  3,4,5,46,54,114,128,135  (marked needs_review=True, correct_answer cleared)
Option changed per key footnote:  Q38 (3→2) , Q59 (1→3) — already reflected in the key dict.
"""
from __future__ import annotations

import sys
from pathlib import Path

backend_dir = Path(__file__).parent.parent
sys.path.insert(0, str(backend_dir))

from dotenv import load_dotenv
load_dotenv()

from config import supabase  # noqa: E402

PAPER_ID = "6bc3bc2e-6018-48b8-8dd3-ffba45e3d238"
EXAM_NAME = "TSPSC GROUP 1 PRELIMS"

# Official Master Key (Final).  D = deleted.
OFFICIAL_KEY: dict[int, int | str] = {
    1: 2,   2: 1,   3: "D", 4: "D", 5: "D", 6: 2,  7: 1,  8: 4,  9: 1,  10: 1,
    11: 2,  12: 2,  13: 2,  14: 2,  15: 3,  16: 1, 17: 2, 18: 2, 19: 4, 20: 2,
    21: 4,  22: 3,  23: 4,  24: 3,  25: 4,  26: 3, 27: 2, 28: 3, 29: 1, 30: 1,
    31: 1,  32: 4,  33: 4,  34: 4,  35: 1,  36: 2, 37: 1, 38: 2, 39: 3, 40: 4,
    41: 4,  42: 1,  43: 3,  44: 2,  45: 4,  46: "D", 47: 1, 48: 4, 49: 4, 50: 3,
    51: 4,  52: 2,  53: 4,  54: "D", 55: 1, 56: 3, 57: 2, 58: 3, 59: 3, 60: 4,
    61: 3,  62: 3,  63: 2,  64: 2,  65: 4,  66: 1, 67: 4, 68: 2, 69: 4, 70: 4,
    71: 4,  72: 2,  73: 4,  74: 1,  75: 1,  76: 1, 77: 2, 78: 4, 79: 4, 80: 3,
    81: 3,  82: 1,  83: 2,  84: 3,  85: 1,  86: 3, 87: 4, 88: 2, 89: 2, 90: 4,
    91: 1,  92: 2,  93: 3,  94: 1,  95: 3,  96: 1, 97: 1, 98: 3, 99: 2, 100: 2,
    101: 2, 102: 1, 103: 4, 104: 4, 105: 3, 106: 2, 107: 1, 108: 2, 109: 4, 110: 1,
    111: 2, 112: 2, 113: 3, 114: "D", 115: 3, 116: 3, 117: 3, 118: 1, 119: 2, 120: 3,
    121: 1, 122: 4, 123: 3, 124: 2, 125: 3, 126: 1, 127: 4, 128: "D", 129: 2, 130: 1,
    131: 1, 132: 4, 133: 3, 134: 4, 135: "D", 136: 4, 137: 2, 138: 1, 139: 4, 140: 1,
    141: 3, 142: 3, 143: 1, 144: 4, 145: 2, 146: 1, 147: 3, 148: 1, 149: 3, 150: 3,
}

NUM_TO_LETTER = {1: "A", 2: "B", 3: "C", 4: "D"}


def main() -> None:
    rows = (
        supabase.table("questions")
        .select("id,question_number,correct_answer,needs_review,answer_status")
        .eq("paper_id", PAPER_ID)
        .order("question_number")
        .execute()
        .data
        or []
    )
    print(f"Fetched {len(rows)} questions for paper {PAPER_ID}")

    updated = 0
    skipped = 0
    errors: list[str] = []

    for row in rows:
        qn: int = int(row["question_number"])
        db_ans = row["correct_answer"]
        db_needs_review = row["needs_review"]
        db_ans_status = row.get("answer_status", "")
        official = OFFICIAL_KEY.get(qn)
        if official is None:
            errors.append(f"Q{qn}: not in official key!")
            continue

        if official == "D":
            # Deleted: correct_answer has NOT NULL constraint — keep existing value.
            # Mark needs_review=True and answer_status='deleted' so the app knows.
            payload: dict = {"needs_review": True, "answer_status": "deleted"}
            current_ok = db_needs_review and db_ans_status == "deleted"
            tag = f"{db_ans}→DELETED"
        else:
            letter = NUM_TO_LETTER[official]
            payload = {"correct_answer": letter, "needs_review": False, "answer_status": "verified"}
            current_ok = db_ans == letter and not db_needs_review and db_ans_status == "verified"
            tag = f"{db_ans}→{letter}"

        if current_ok:
            skipped += 1
            continue

        res = supabase.table("questions").update(payload).eq("id", row["id"]).execute()
        if res.data:
            print(f"  ✅ Q{qn}: {tag}")
            updated += 1
        else:
            errors.append(f"Q{qn}: update returned no data")

    print(f"\n{'='*50}")
    print(f"Updated : {updated}")
    print(f"Already correct (skipped): {skipped}")
    print(f"Errors  : {len(errors)}")
    for e in errors:
        print(f"  ❌ {e}")
    if updated + skipped == 150 and not errors:
        print("✅ All 150 questions now match the official key.")
    else:
        print("⚠️  Some questions may not have been patched — check errors above.")


if __name__ == "__main__":
    main()
