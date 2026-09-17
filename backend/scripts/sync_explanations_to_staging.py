#!/usr/bin/env python3
"""Sync explanations and explanation_status from main database to staging database."""

import os
import sys
from dotenv import load_dotenv
from supabase import create_client

def main():
    # Load main DB
    load_dotenv("backend/.env")
    main_url = os.getenv("SUPABASE_URL")
    main_key = os.getenv("SUPABASE_SERVICE_KEY")
    if not main_url or not main_key:
        print("Missing backend/.env credentials")
        sys.exit(1)
    main_sb = create_client(main_url, main_key)

    # Load staging DB
    load_dotenv("backend/.env.staging", override=True)
    staging_url = os.getenv("SUPABASE_URL")
    staging_key = os.getenv("SUPABASE_SERVICE_KEY")
    if not staging_url or not staging_key:
        print("Missing backend/.env.staging credentials")
        sys.exit(1)
    staging_sb = create_client(staging_url, staging_key)

    print(f"Source (Main DB): {main_url}")
    print(f"Target (Staging DB): {staging_url}")

    # Fetch staging question IDs to only copy explanations for questions that exist in staging
    print("Fetching question IDs from staging...")
    staging_q_ids = set()
    offset = 0
    page_size = 1000
    while True:
        res = staging_sb.table("questions").select("id").range(offset, offset + page_size - 1).execute()
        rows = res.data or []
        for r in rows:
            staging_q_ids.add(r["id"])
        if len(rows) < page_size:
            break
        offset += page_size

    print(f"Total questions in staging DB: {len(staging_q_ids)}")

    # Fetch existing explanations in staging to skip already copied
    res = staging_sb.table("explanations").select("question_id").execute()
    existing_in_staging = {r["question_id"] for r in (res.data or [])}
    print(f"Existing explanations in staging DB: {len(existing_in_staging)}")

    # Fetch explanations from main in pages
    print("Fetching and syncing explanations from main DB...")
    total_copied = 0
    offset = 0
    page_size = 1000

    while True:
        res = main_sb.table("explanations").select("question_id, explanation, source").range(offset, offset + page_size - 1).execute()
        rows = res.data or []
        if not rows:
            break

        # Filter to rows that belong to staging questions and are not already in staging
        to_insert = [
            {
                "question_id": r["question_id"],
                "explanation": r["explanation"],
                "source": r.get("source") or "sync",
            }
            for r in rows
            if r["question_id"] in staging_q_ids and r["question_id"] not in existing_in_staging
        ]

        if to_insert:
            # Batch insert in chunks of 200
            for i in range(0, len(to_insert), 200):
                chunk = to_insert[i:i+200]
                try:
                    staging_sb.table("explanations").upsert(chunk, on_conflict="question_id").execute()
                    total_copied += len(chunk)
                    for c in chunk:
                        existing_in_staging.add(c["question_id"])
                    print(f"  Copied {total_copied} explanations so far...")
                except Exception as e:
                    print(f"  Batch insert error: {e}")

        if len(rows) < page_size:
            break
        offset += page_size

    print(f"\n✅ Sync completed! Total explanations copied to staging: {total_copied}")

    # Check new total in staging
    res = staging_sb.table("explanations").select("id", count="exact").limit(1).execute()
    print(f"Total explanations now in staging DB: {res.count}")

    # Also update explanation_status on questions table in staging
    print("Updating explanation_status to 'generated' in staging questions...")
    has_expl_ids = list(existing_in_staging)
    for i in range(0, len(has_expl_ids), 500):
        chunk = has_expl_ids[i:i+500]
        try:
            staging_sb.table("questions").update({"explanation_status": "generated"}).in_("id", chunk).execute()
        except Exception as e:
            print(f"  Error updating explanation_status: {e}")
    print("✅ Staging explanation_status updated!")

if __name__ == "__main__":
    main()
