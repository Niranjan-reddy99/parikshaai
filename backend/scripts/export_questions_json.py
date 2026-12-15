"""Export one commission's questions from Supabase into portable JSON.

Read-only: this script performs SELECT queries only.

Example:
    python backend/scripts/export_questions_json.py \
        --commission TSLPRB \
        --output exports/tslprb_questions.json
"""
from __future__ import annotations

import argparse
import json
import os
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from dotenv import load_dotenv
from supabase import create_client


REPO_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_ENV_FILE = REPO_ROOT / "backend" / ".env"
DEFAULT_PAGE_SIZE = 1000


def _load_database(env_file: Path):
    if not env_file.exists():
        raise SystemExit(f"Environment file not found: {env_file}")
    load_dotenv(env_file, override=True)
    url = os.getenv("SUPABASE_URL", "").strip()
    service_key = os.getenv("SUPABASE_SERVICE_KEY", "").strip()
    if not url or not service_key:
        raise SystemExit(
            "SUPABASE_URL and SUPABASE_SERVICE_KEY must be set in the selected environment file."
        )
    return create_client(url, service_key)


def _fetch_questions(client: Any, commission: str) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    offset = 0
    while True:
        response = (
            client.table("questions")
            .select("*")
            .ilike("exam_name", f"{commission}%")
            .range(offset, offset + DEFAULT_PAGE_SIZE - 1)
            .execute()
        )
        page = response.data or []
        rows.extend(page)
        if len(page) < DEFAULT_PAGE_SIZE:
            break
        offset += DEFAULT_PAGE_SIZE
    return rows


def _clean_question(row: dict[str, Any]) -> dict[str, Any]:
    """Return learner-useful fields without internal ingestion/debug metadata."""
    result: dict[str, Any] = {
        "id": row.get("id"),
        "paper_id": row.get("paper_id"),
        "exam_name": row.get("exam_name"),
        "exam_year": row.get("exam_year"),
        "question_number": row.get("question_number"),
        "question_text": row.get("question_text") or row.get("question"),
        "options": {
            "A": row.get("option_a"),
            "B": row.get("option_b"),
            "C": row.get("option_c"),
            "D": row.get("option_d"),
        },
        "correct_answer": row.get("correct_answer"),
        "correct_answers": row.get("correct_answers"),
        "subject": row.get("subject"),
        "topic": row.get("topic"),
        "subtopic": row.get("subtopic"),
        "canonical_subject": row.get("canonical_subject"),
        "canonical_topic_family": row.get("canonical_topic_family"),
        "canonical_subtopic": row.get("canonical_subtopic"),
        "difficulty": row.get("difficulty"),
        "concept": row.get("concept"),
        "examiner_trap": row.get("examiner_trap"),
        "why_asked": row.get("why_asked"),
        "question_type": row.get("question_type") or row.get("type"),
        "has_image": row.get("has_image"),
        "image_url": row.get("image_url"),
        "is_active": row.get("is_active"),
        "practice_ready": row.get("practice_ready"),
        "needs_review": row.get("needs_review"),
    }
    return {key: value for key, value in result.items() if value is not None}


def _sort_key(row: dict[str, Any]) -> tuple[str, int, int, str]:
    return (
        str(row.get("exam_name") or ""),
        int(row.get("exam_year") or 0),
        int(row.get("question_number") or 0),
        str(row.get("id") or ""),
    )


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--commission", required=True, help="Exam-name prefix, e.g. TSLPRB")
    parser.add_argument("--output", required=True, type=Path, help="Destination JSON path")
    parser.add_argument(
        "--database-label",
        default="unspecified",
        help="Non-secret environment label written into metadata, e.g. main or staging",
    )
    parser.add_argument(
        "--env-file",
        type=Path,
        default=DEFAULT_ENV_FILE,
        help=f"Backend environment file (default: {DEFAULT_ENV_FILE})",
    )
    args = parser.parse_args()

    commission = args.commission.strip().upper()
    if not commission or not commission.replace("_", "").isalnum():
        raise SystemExit("Commission must contain only letters, numbers, or underscores.")

    client = _load_database(args.env_file.resolve())
    raw_rows = _fetch_questions(client, commission)
    questions = sorted((_clean_question(row) for row in raw_rows), key=_sort_key)

    exam_counts: dict[str, int] = {}
    active_count = 0
    for question in questions:
        exam_name = str(question.get("exam_name") or "Unknown")
        exam_counts[exam_name] = exam_counts.get(exam_name, 0) + 1
        if question.get("is_active") is True:
            active_count += 1

    payload = {
        "metadata": {
            "database_environment": args.database_label.strip() or "unspecified",
            "commission": commission,
            "exported_at": datetime.now(timezone.utc).isoformat(),
            "question_count": len(questions),
            "active_question_count": active_count,
            "exam_counts": exam_counts,
        },
        "questions": questions,
    }

    output_path = args.output.resolve()
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(
        json.dumps(payload, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print(f"Exported {len(questions)} {commission} questions to {output_path}")


if __name__ == "__main__":
    main()
