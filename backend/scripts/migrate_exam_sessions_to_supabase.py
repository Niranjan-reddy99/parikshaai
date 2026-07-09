#!/usr/bin/env python3
"""Validate and optionally migrate a Firestore exam_sessions JSON backup."""

from __future__ import annotations

import argparse
import json
import os
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from dotenv import load_dotenv


BACKEND_DIR = Path(__file__).resolve().parents[1]
DEFAULT_BACKUP_DIR = BACKEND_DIR / "backups" / "firestore"


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description=(
            "Validate a Firestore exam_sessions backup. By default this is a "
            "dry run and makes no network calls or database changes."
        )
    )
    parser.add_argument("--backup", type=Path, help="Backup JSON; defaults to newest export")
    parser.add_argument(
        "--write",
        action="store_true",
        help="Explicitly upsert validated rows into Supabase",
    )
    parser.add_argument(
        "--verify-only",
        action="store_true",
        help="Read Supabase and verify every backed-up Firestore ID is present",
    )
    parser.add_argument("--batch-size", type=int, default=25)
    return parser.parse_args()


def newest_backup() -> Path:
    backups = sorted(DEFAULT_BACKUP_DIR.glob("exam_sessions_*.json"), reverse=True)
    if not backups:
        raise ValueError(f"No exam_sessions backup found under {DEFAULT_BACKUP_DIR}")
    return backups[0]


def parse_submitted_at(value: Any) -> str:
    if not isinstance(value, str) or not value.strip():
        raise ValueError("submittedAt must be a non-empty ISO timestamp")
    normalized = value.strip().replace("Z", "+00:00")
    parsed = datetime.fromisoformat(normalized)
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed.astimezone(timezone.utc).isoformat()


def parse_started_at(value: Any) -> str | None:
    if value is None:
        return None
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ValueError("startTime must contain Unix milliseconds")
    return datetime.fromtimestamp(value / 1000, tz=timezone.utc).isoformat()


def transform(document: dict[str, Any]) -> tuple[dict[str, Any], list[str]]:
    firestore_id = str(document.get("firestoreDocumentId") or "").strip()
    data = document.get("data")
    if not firestore_id or not isinstance(data, dict):
        raise ValueError("document ID and data are required")

    uid = str(data.get("userId") or "").strip()
    exam_name = str(data.get("examName") or "").strip()
    if not uid or not exam_name:
        raise ValueError("userId and examName are required")

    questions = data.get("questions")
    answers = data.get("answers")
    if not isinstance(questions, list):
        raise ValueError("questions must be an array")
    if not isinstance(answers, dict):
        raise ValueError("answers must be an object")

    year = data.get("year")
    duration = data.get("duration")
    score = data.get("score")
    total_count = data.get("totalCount")
    if isinstance(year, bool) or not isinstance(year, int):
        raise ValueError("year must be an integer")
    if isinstance(duration, bool) or not isinstance(duration, int) or duration < 0:
        raise ValueError("duration must be a non-negative integer")
    if isinstance(score, bool) or not isinstance(score, (int, float)) or score < 0:
        raise ValueError("score must be a non-negative number")
    if isinstance(total_count, bool) or not isinstance(total_count, int) or total_count < 1:
        raise ValueError("totalCount must be a positive integer")

    warnings: list[str] = []
    if len(questions) != total_count:
        warnings.append(
            f"question snapshot count {len(questions)} differs from totalCount {total_count}"
        )
    if score > total_count:
        warnings.append(f"score {score} exceeds totalCount {total_count}")

    return (
        {
            "firebase_uid": uid,
            # Historical Firestore IDs are globally unique. This preserves every
            # attempt and makes repeat migrations idempotent.
            "session_key": f"firestore:{firestore_id}",
            "exam_name": exam_name,
            "paper_id": str(data.get("paperId") or "").strip() or None,
            "exam_year": year,
            "shift_label": str(data.get("shiftLabel") or "").strip() or None,
            "duration_seconds": duration,
            "score": score,
            "total_count": total_count,
            "started_at": parse_started_at(data.get("startTime")),
            "submitted_at": parse_submitted_at(data.get("submittedAt")),
            "answers": answers,
            "questions": questions,
            "legacy_firestore_id": firestore_id,
            "source": "firestore_migration",
        },
        warnings,
    )


def load_and_validate(path: Path) -> tuple[list[dict[str, Any]], list[str]]:
    with path.open("r", encoding="utf-8") as backup_file:
        payload = json.load(backup_file)
    documents = payload.get("documents")
    if not isinstance(documents, list):
        raise ValueError("backup does not contain a documents array")
    if payload.get("collection") != "exam_sessions":
        raise ValueError("backup collection is not exam_sessions")
    if payload.get("documentCount") != len(documents):
        raise ValueError("declared documentCount does not match exported documents")

    rows: list[dict[str, Any]] = []
    warnings: list[str] = []
    errors: list[str] = []
    seen_ids: set[str] = set()
    seen_keys: set[str] = set()
    for position, document in enumerate(documents, start=1):
        try:
            row, row_warnings = transform(document)
            legacy_id = row["legacy_firestore_id"]
            session_key = row["session_key"]
            if legacy_id in seen_ids or session_key in seen_keys:
                raise ValueError("duplicate document ID/session key in backup")
            seen_ids.add(legacy_id)
            seen_keys.add(session_key)
            rows.append(row)
            warnings.extend(f"document {position}: {warning}" for warning in row_warnings)
        except Exception as exc:
            errors.append(f"document {position}: {exc}")

    if errors:
        preview = "\n".join(f"  - {error}" for error in errors[:20])
        raise ValueError(f"{len(errors)} invalid documents:\n{preview}")
    return rows, warnings


def supabase_client():
    load_dotenv(BACKEND_DIR / ".env")
    url = os.getenv("SUPABASE_URL")
    service_key = os.getenv("SUPABASE_SERVICE_KEY")
    if not url or not service_key:
        raise ValueError("SUPABASE_URL and SUPABASE_SERVICE_KEY are required in backend/.env")

    from supabase import create_client

    return create_client(url, service_key)


def write_rows(client, rows: list[dict[str, Any]], batch_size: int) -> int:
    if batch_size < 1 or batch_size > 100:
        raise ValueError("batch size must be between 1 and 100")
    written = 0
    for start in range(0, len(rows), batch_size):
        batch = rows[start : start + batch_size]
        response = (
            client.table("exam_sessions")
            .upsert(batch, on_conflict="legacy_firestore_id")
            .execute()
        )
        written += len(response.data or [])
        print(f"Upserted batch {start // batch_size + 1}: {len(batch)} rows")
    return written


def verify_rows(client, rows: list[dict[str, Any]]) -> None:
    expected = {row["legacy_firestore_id"] for row in rows}
    response = (
        client.table("exam_sessions")
        .select("legacy_firestore_id")
        .in_("legacy_firestore_id", sorted(expected))
        .execute()
    )
    actual = {
        str(row.get("legacy_firestore_id"))
        for row in (response.data or [])
        if row.get("legacy_firestore_id")
    }
    missing = expected - actual
    unexpected = actual - expected
    if missing or unexpected:
        raise ValueError(
            f"verification failed: missing={len(missing)}, unexpected={len(unexpected)}"
        )
    print(f"Supabase verification passed: {len(actual)} of {len(expected)} IDs present")


def main() -> int:
    args = parse_args()
    try:
        backup_path = (args.backup or newest_backup()).expanduser().resolve()
        if not backup_path.is_file():
            raise ValueError(f"backup file does not exist: {backup_path}")
        rows, warnings = load_and_validate(backup_path)
        question_snapshots = sum(len(row["questions"]) for row in rows)

        print("Exam-session migration validation passed")
        print(f"Backup: {backup_path}")
        print(f"Validated sessions: {len(rows)}")
        print(f"Question snapshots: {question_snapshots}")
        print(f"Warnings: {len(warnings)}")
        for warning in warnings[:10]:
            print(f"  - {warning}")

        if args.write and args.verify_only:
            raise ValueError("choose either --write or --verify-only, not both")
        if not args.write and not args.verify_only:
            print("DRY RUN ONLY: no network calls or Supabase writes were made")
            return 0

        client = supabase_client()
        if args.verify_only:
            verify_rows(client, rows)
            return 0

        written = write_rows(client, rows, args.batch_size)
        print(f"Migration completed: Supabase returned {written} rows")
        verify_rows(client, rows)
        return 0
    except Exception as exc:
        print(f"ERROR: {type(exc).__name__}: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
