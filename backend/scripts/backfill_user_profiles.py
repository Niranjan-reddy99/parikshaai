#!/usr/bin/env python3
"""Backfill Supabase user_profiles from existing Firebase UIDs.

This script is intentionally conservative:
- default mode is dry-run;
- it only reads existing app tables and Firebase Auth;
- it only upserts public profile rows into user_profiles when --write is passed;
- it never deletes or mutates attempts, subscriptions, sessions, questions, etc.
"""

from __future__ import annotations

import argparse
import os
import sys
import time
from pathlib import Path
from typing import Iterable

from dotenv import load_dotenv
from firebase_admin import auth as firebase_auth
from firebase_admin import credentials, initialize_app, _apps
from supabase import create_client


BACKEND_DIR = Path(__file__).resolve().parents[1]
DEFAULT_FIREBASE_CREDENTIALS = BACKEND_DIR / "secrets" / "firebase-service-account.json"
UID_TABLES = (
    "leaderboard_stats",
    "user_attempts",
    "user_stats_cache",
    "user_subscriptions",
    "exam_sessions",
)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Backfill public user profile rows from Firebase Auth into Supabase."
    )
    parser.add_argument(
        "--write",
        action="store_true",
        help="Actually upsert rows into public.user_profiles. Omit for dry-run.",
    )
    parser.add_argument(
        "--refresh-existing",
        action="store_true",
        help="Refresh existing user_profiles rows too. Default only inserts missing profiles.",
    )
    parser.add_argument(
        "--source",
        choices=("app-tables", "firebase-auth-all"),
        default="app-tables",
        help=(
            "UID source. app-tables reads UIDs from Supabase app activity tables. "
            "firebase-auth-all lists every Firebase Auth user."
        ),
    )
    parser.add_argument("--batch-size", type=int, default=100)
    parser.add_argument(
        "--firebase-credentials",
        type=Path,
        default=DEFAULT_FIREBASE_CREDENTIALS if DEFAULT_FIREBASE_CREDENTIALS.exists() else None,
        help="Firebase service account JSON path. Defaults to backend/secrets/firebase-service-account.json if present.",
    )
    return parser.parse_args()


def init_supabase():
    load_dotenv(BACKEND_DIR / ".env")
    load_dotenv()
    url = os.getenv("SUPABASE_URL")
    key = os.getenv("SUPABASE_SERVICE_KEY")
    if not url or not key:
        raise RuntimeError("SUPABASE_URL and SUPABASE_SERVICE_KEY must be set")
    return create_client(url, key)


def init_firebase(credentials_path: Path | None) -> None:
    if _apps:
        return
    if credentials_path:
        initialize_app(credentials.Certificate(str(credentials_path)))
        print(f"🔐 Firebase Admin initialized from {credentials_path}")
        return
    initialize_app()
    print("🔐 Firebase Admin initialized from Application Default Credentials")


def chunked(items: list[str], size: int) -> Iterable[list[str]]:
    for idx in range(0, len(items), size):
        yield items[idx : idx + size]


def fetch_distinct_uids(sb) -> set[str]:
    uids: set[str] = set()
    page_size = 1000
    for table in UID_TABLES:
        before = len(uids)
        offset = 0
        while True:
            try:
                res = (
                    sb.table(table)
                    .select("firebase_uid")
                    .range(offset, offset + page_size - 1)
                    .execute()
                )
            except Exception as exc:
                print(f"⚠️  Skipping {table}: could not read firebase_uid ({exc})")
                break
            rows = res.data or []
            if not rows:
                break
            for row in rows:
                uid = str(row.get("firebase_uid") or "").strip()
                if uid:
                    uids.add(uid)
            if len(rows) < page_size:
                break
            offset += page_size
        print(f"📥 {table}: +{len(uids) - before} unique UIDs")
    return uids


def fetch_all_firebase_auth_uids(batch_size: int) -> set[str]:
    uids: set[str] = set()
    page = firebase_auth.list_users(max_results=min(max(batch_size, 1), 1000))
    while page:
        for user_record in page.users:
            uid = str(user_record.uid or "").strip()
            if uid:
                uids.add(uid)
        print(f"📥 Firebase Auth users discovered: {len(uids)}")
        page = page.get_next_page()
    return uids


def fetch_existing_profile_uids(sb) -> set[str]:
    existing: set[str] = set()
    page_size = 1000
    offset = 0
    while True:
        res = (
            sb.table("user_profiles")
            .select("firebase_uid")
            .range(offset, offset + page_size - 1)
            .execute()
        )
        rows = res.data or []
        if not rows:
            break
        for row in rows:
            uid = str(row.get("firebase_uid") or "").strip()
            if uid:
                existing.add(uid)
        if len(rows) < page_size:
            break
        offset += page_size
    return existing


def firebase_records_to_profiles(uids: list[str], batch_size: int) -> tuple[list[dict], list[str]]:
    profiles: list[dict] = []
    missing: list[str] = []

    for batch in chunked(uids, min(max(batch_size, 1), 100)):
        result = firebase_auth.get_users([firebase_auth.UidIdentifier(uid) for uid in batch])
        found_uids = set()
        for user_record in result.users:
            uid = str(user_record.uid or "").strip()
            if not uid:
                continue
            found_uids.add(uid)
            email = str(user_record.email or "").strip() or None
            display_name = (
                str(user_record.display_name or "").strip()
                or (email.split("@", 1)[0].strip() if email else "")
                or f"Aspirant {uid[:4].upper()}"
            )
            profiles.append(
                {
                    "firebase_uid": uid,
                    "display_name": display_name,
                    "email": email,
                    "photo_url": str(user_record.photo_url or "").strip() or None,
                    "auth_provider": "firebase",
                }
            )
        for not_found in result.not_found:
            missing.append(str(not_found.uid or "").strip())
        missing.extend(uid for uid in batch if uid not in found_uids and uid not in missing)
        print(f"👤 Firebase users fetched: {len(profiles)}/{len(uids)}")
        time.sleep(0.05)

    return profiles, sorted(set(uid for uid in missing if uid))


def upsert_profiles(sb, profiles: list[dict], batch_size: int) -> int:
    uploaded = 0
    for batch in chunked([str(i) for i in range(len(profiles))], max(batch_size, 1)):
        chunk = [profiles[int(i)] for i in batch]
        sb.table("user_profiles").upsert(chunk, on_conflict="firebase_uid").execute()
        uploaded += len(chunk)
        print(f"📤 Upserted {uploaded}/{len(profiles)} profiles")
    return uploaded


def main() -> int:
    args = parse_args()
    sb = init_supabase()
    init_firebase(args.firebase_credentials)

    if args.source == "firebase-auth-all":
        print("🔎 Collecting all users from Firebase Auth...")
        all_uids = fetch_all_firebase_auth_uids(args.batch_size)
    else:
        print("🔎 Collecting Firebase UIDs from Supabase app tables...")
        all_uids = fetch_distinct_uids(sb)
    print(f"✅ Total unique UIDs found: {len(all_uids)}")

    existing = fetch_existing_profile_uids(sb)
    print(f"✅ Existing user_profiles rows: {len(existing)}")

    target_uids = sorted(all_uids if args.refresh_existing else all_uids - existing)
    if not target_uids:
        print("🎉 Nothing to backfill. user_profiles already covers the discovered users.")
        return 0

    print(
        f"🧭 Target UIDs: {len(target_uids)} "
        f"({'refreshing existing too' if args.refresh_existing else 'missing profiles only'})"
    )
    profiles, missing = firebase_records_to_profiles(target_uids, args.batch_size)

    print("\nSummary")
    print(f"  source={args.source}")
    print(f"  discovered_uids={len(all_uids)}")
    print(f"  existing_profiles={len(existing)}")
    print(f"  target_uids={len(target_uids)}")
    print(f"  firebase_profiles_ready={len(profiles)}")
    print(f"  missing_in_firebase={len(missing)}")
    if missing:
        print(f"  missing_sample={missing[:10]}")

    if not args.write:
        print("\n🟡 Dry-run only. Re-run with --write to upsert into user_profiles.")
        return 0

    uploaded = upsert_profiles(sb, profiles, args.batch_size)
    print(f"\n🎉 Backfill complete. upserted_profiles={uploaded}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
