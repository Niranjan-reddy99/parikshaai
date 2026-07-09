#!/usr/bin/env python3
"""Keep only the latest Supabase exam session per user/paper identity."""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import sys
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from dotenv import load_dotenv
from supabase import create_client


BACKEND_DIR = Path(__file__).resolve().parents[1]
SELECT_FIELDS = (
    "id,firebase_uid,exam_name,exam_year,paper_id,shift_label,"
    "submitted_at,session_key"
)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description=(
            "Find duplicate Supabase exam sessions and retain only the newest "
            "row for each user/exam/year/paper/shift. Dry-run by default."
        )
    )
    parser.add_argument(
        "--write",
        action="store_true",
        help="Delete older duplicates and normalize the retained session key",
    )
    return parser.parse_args()


def identity(row: dict[str, Any]) -> tuple[str, str, int, str, str]:
    return (
        str(row.get("firebase_uid") or "").strip(),
        str(row.get("exam_name") or "").strip(),
        int(row.get("exam_year") or 0),
        str(row.get("paper_id") or "").strip(),
        str(row.get("shift_label") or "").strip(),
    )


def current_session_key(group_identity: tuple[str, str, int, str, str]) -> str:
    encoded = json.dumps(
        list(group_identity),
        ensure_ascii=False,
        separators=(",", ":"),
    )
    return f"current:{hashlib.sha256(encoded.encode('utf-8')).hexdigest()}"


def submitted_sort_key(row: dict[str, Any]) -> tuple[str, str]:
    return (str(row.get("submitted_at") or ""), str(row.get("id") or ""))


def get_client():
    load_dotenv(BACKEND_DIR / ".env")
    url = os.getenv("SUPABASE_URL")
    service_key = os.getenv("SUPABASE_SERVICE_KEY")
    if not url or not service_key:
        raise ValueError("SUPABASE_URL and SUPABASE_SERVICE_KEY are required in backend/.env")
    return create_client(url, service_key)


def main() -> int:
    args = parse_args()
    try:
        client = get_client()
        response = client.table("exam_sessions").select(SELECT_FIELDS).execute()
        rows = response.data or []

        groups: dict[tuple[str, str, int, str, str], list[dict[str, Any]]] = defaultdict(list)
        for row in rows:
            row_identity = identity(row)
            if not row_identity[0] or not row_identity[1] or not row_identity[2]:
                raise ValueError(f"row {row.get('id')} has an incomplete identity")
            groups[row_identity].append(row)

        keepers: list[tuple[dict[str, Any], str]] = []
        obsolete_ids: list[str] = []
        duplicate_groups = 0
        for group_identity, group_rows in groups.items():
            ordered = sorted(group_rows, key=submitted_sort_key, reverse=True)
            keepers.append((ordered[0], current_session_key(group_identity)))
            if len(ordered) > 1:
                duplicate_groups += 1
                obsolete_ids.extend(str(row["id"]) for row in ordered[1:])

        print(f"Rows inspected: {len(rows)}")
        print(f"Unique user/paper identities: {len(groups)}")
        print(f"Duplicate identity groups: {duplicate_groups}")
        print(f"Older rows to remove: {len(obsolete_ids)}")
        print(f"Rows to retain: {len(keepers)}")

        if not args.write:
            print("DRY RUN ONLY: no Supabase rows were changed")
            return 0

        for start in range(0, len(obsolete_ids), 50):
            batch = obsolete_ids[start : start + 50]
            if batch:
                client.table("exam_sessions").delete().in_("id", batch).execute()

        now = datetime.now(timezone.utc).isoformat()
        for keeper, desired_key in keepers:
            if keeper.get("session_key") != desired_key:
                (
                    client.table("exam_sessions")
                    .update({"session_key": desired_key, "updated_at": now})
                    .eq("id", keeper["id"])
                    .execute()
                )

        verify = client.table("exam_sessions").select(SELECT_FIELDS).execute().data or []
        verified_groups: dict[tuple[str, str, int, str, str], int] = defaultdict(int)
        for row in verify:
            verified_groups[identity(row)] += 1
        remaining_duplicates = sum(1 for count in verified_groups.values() if count > 1)
        if remaining_duplicates:
            raise RuntimeError(f"cleanup verification found {remaining_duplicates} duplicate groups")

        print(f"Cleanup completed: {len(verify)} latest sessions remain")
        print("Verification passed: at most one row exists per user/paper identity")
        return 0
    except Exception as exc:
        print(f"ERROR: {type(exc).__name__}: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
