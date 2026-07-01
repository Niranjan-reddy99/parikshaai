"""Audit or repair every row currently displayed under Indus Valley Civilization."""

from __future__ import annotations

import argparse
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from config import supabase
from pipeline import (
    CostTracker,
    _merge_canonical_taxonomy,
    _normalize_topic,
    _quality_update_payload,
    _question_supported_columns,
    tag_questions,
)
from row_quality import merge_quality_fields


IVC_TOPIC = "Indus Valley Civilization"


def load_rows() -> list[dict]:
    by_id: dict[str, dict] = {}
    for column in ("topic", "canonical_topic_family"):
        result = supabase.table("questions").select("*").eq(column, IVC_TOPIC).execute()
        for row in result.data or []:
            by_id[row["id"]] = row
    return sorted(
        by_id.values(),
        key=lambda row: (
            str(row.get("exam_name") or ""),
            int(row.get("exam_year") or 0),
            int(row.get("question_number") or 0),
            row["id"],
        ),
    )


def run(*, apply: bool = False) -> dict:
    rows = load_rows()
    tracker = CostTracker()
    tagged = tag_questions([
        {
            "id_db": row["id"],
            "question_text": row.get("question_text"),
            "option_a": row.get("option_a"),
            "option_b": row.get("option_b"),
            "option_c": row.get("option_c"),
            "option_d": row.get("option_d"),
            "question_type": row.get("question_type"),
        }
        for row in rows
    ], "Cross-exam Indus Valley bucket quality repair", tracker=tracker)

    if any(str(row.get("subject") or "").lower() == "unclassified" for row in tagged):
        raise RuntimeError("Refusing to repair bucket because at least one tag batch failed")

    supported_cols = _question_supported_columns(supabase)
    current_by_id = {row["id"]: row for row in rows}
    changes: list[tuple[str, dict, dict]] = []
    for item in tagged:
        current = current_by_id[item["id_db"]]
        subject = item["subject"]
        patch = {
            "subject": subject,
            "topic": _normalize_topic(subject, item["topic"]),
            "subtopic": item.get("subtopic"),
            "difficulty": item.get("difficulty") or current.get("difficulty") or "Medium",
        }
        patch = _merge_canonical_taxonomy(patch, supported_cols)
        merged = merge_quality_fields(
            current,
            patch,
            explanation_present=current.get("explanation_status") == "generated",
            explanation_contradiction=current.get("explanation_status") == "contradiction",
        )
        payload = _quality_update_payload(patch, merged, supported_cols)
        changes.append((current["id"], current, payload))

    moved = 0
    failed_ids: list[str] = []
    for question_id, current, payload in changes:
        old_pair = (current.get("canonical_subject") or current.get("subject"),
                    current.get("canonical_topic_family") or current.get("topic"))
        new_pair = (payload.get("canonical_subject") or payload.get("subject"),
                    payload.get("canonical_topic_family") or payload.get("topic"))
        if old_pair != new_pair:
            moved += 1
            print({
                "id": question_id,
                "from": old_pair,
                "to": new_pair,
                "question": str(current.get("question_text") or "")[:160],
            })
        if not apply:
            continue
        for attempt in range(5):
            try:
                supabase.table("questions").update(payload).eq("id", question_id).execute()
                break
            except Exception as exc:
                if attempt == 4:
                    failed_ids.append(question_id)
                    print({"failed_id": question_id, "error": str(exc)})
                else:
                    time.sleep(attempt + 1)

    tracker.print_summary()
    return {
        "apply": apply,
        "selected": len(rows),
        "moved": moved,
        "failed_ids": failed_ids,
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    print(run(apply=args.apply))


if __name__ == "__main__":
    main()
