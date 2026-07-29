"""
Step 1 of Firebase → Supabase Auth migration.

Exports all Firebase users and seeds the user_id_mapping table in Supabase.
Safe to run multiple times — uses ON CONFLICT DO NOTHING.

Usage:
    cd backend && source venv/bin/activate
    python export_firebase_users.py
    python export_firebase_users.py --dry-run   # preview only, no DB writes
"""

import os
import sys
import argparse
from dotenv import load_dotenv

load_dotenv()

# Validate env before importing heavy deps
for key in ("FIREBASE_PROJECT_ID", "SUPABASE_URL", "SUPABASE_SERVICE_KEY"):
    if not os.getenv(key):
        print(f"ERROR: {key} not set in .env")
        sys.exit(1)

import firebase_admin
from firebase_admin import auth as firebase_auth
from supabase import create_client

# ── Init Firebase ─────────────────────────────────────────────────────────────
raw_credentials = (
    os.getenv("GOOGLE_APPLICATION_CREDENTIALS_JSON")
    or os.getenv("GOOGLE_SERVICE_ACCOUNT_JSON")
)
if raw_credentials and not os.getenv("GOOGLE_APPLICATION_CREDENTIALS"):
    import tempfile, stat as _stat
    fd, path = tempfile.mkstemp(suffix=".json")
    os.fchmod(fd, _stat.S_IRUSR | _stat.S_IWUSR)
    with os.fdopen(fd, "w") as f:
        f.write(raw_credentials)
    os.environ["GOOGLE_APPLICATION_CREDENTIALS"] = path

if not firebase_admin._apps:
    firebase_admin.initialize_app(options={"projectId": os.getenv("FIREBASE_PROJECT_ID")})

# ── Init Supabase ─────────────────────────────────────────────────────────────
supabase = create_client(os.getenv("SUPABASE_URL"), os.getenv("SUPABASE_SERVICE_KEY"))


def export_users(dry_run: bool = False) -> None:
    print("Fetching Firebase users...")
    users: list[dict] = []

    page = firebase_auth.list_users()
    while page:
        for u in page.users:
            if not u.email:
                # Skip phone-only or anonymous users (no email = can't map)
                print(f"  SKIP {u.uid} — no email")
                continue
            users.append({
                "firebase_uid": u.uid,
                "email": u.email.lower().strip(),
                "display_name": u.display_name or None,
            })
        page = page.get_next_page()

    print(f"Found {len(users)} Firebase users with email")

    if dry_run:
        print("\n[DRY RUN] Would insert:")
        for u in users[:10]:
            print(f"  {u['firebase_uid']} | {u['email']} | {u['display_name']}")
        if len(users) > 10:
            print(f"  ... and {len(users) - 10} more")
        return

    # Insert in batches of 100 — ON CONFLICT DO NOTHING = safe to re-run
    batch_size = 100
    inserted = 0
    skipped = 0

    for i in range(0, len(users), batch_size):
        batch = users[i:i + batch_size]
        try:
            res = supabase.table("user_id_mapping").upsert(
                batch,
                on_conflict="firebase_uid",
                ignore_duplicates=True,
            ).execute()
            inserted += len(batch)
            print(f"  Inserted batch {i // batch_size + 1} ({len(batch)} users)")
        except Exception as e:
            print(f"  ERROR on batch {i // batch_size + 1}: {e}")
            # Try one-by-one to isolate bad rows
            for row in batch:
                try:
                    supabase.table("user_id_mapping").upsert(
                        row, on_conflict="firebase_uid", ignore_duplicates=True
                    ).execute()
                    inserted += 1
                except Exception as row_err:
                    print(f"    SKIP {row['firebase_uid']}: {row_err}")
                    skipped += 1

    print(f"\nDone. Inserted/updated: {inserted} | Skipped: {skipped}")
    print("\nCheck mapping table:")
    count = supabase.table("user_id_mapping").select("firebase_uid", count="exact").execute()
    print(f"  Total rows in user_id_mapping: {count.count}")
    print(f"  supabase_uid filled: run this SQL to check:")
    print("  SELECT COUNT(*) FROM user_id_mapping WHERE supabase_uid IS NOT NULL;")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--dry-run", action="store_true", help="Preview only, no DB writes")
    args = parser.parse_args()
    export_users(dry_run=args.dry_run)
