"""
One-time (then incremental) backfill: embed every active question that doesn't have an
embedding yet, so Current Affairs -> PYQ linking has something real to match against.

Usage:
    cd backend && source venv/bin/activate
    python backfill_question_embeddings.py [--dry-run] [--limit N]

Safe to re-run — only processes rows where embedding IS NULL, so a partial/interrupted
run just picks up where it left off.
"""
from __future__ import annotations

import argparse
import sys
import time

from config import supabase
from current_affairs_pipeline import embed_texts_batch

BATCH_SIZE = 50


def fetch_unembedded_batch(limit: int) -> list[dict]:
    res = (
        supabase.table("questions")
        .select("id, question_text, option_a, option_b, option_c, option_d")
        .eq("is_active", True)
        .is_("embedding", "null")
        .limit(limit)
        .execute()
    )
    return res.data or []


def question_to_embed_text(q: dict) -> str:
    return f"{q['question_text']} A) {q['option_a']} B) {q['option_b']} C) {q['option_c']} D) {q['option_d']}"


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--limit", type=int, default=None, help="Stop after embedding this many rows (for a quick demo backfill instead of the full ~11k)")
    args = parser.parse_args()

    total_done = 0
    while True:
        if args.limit is not None and total_done >= args.limit:
            break
        fetch_size = BATCH_SIZE if args.limit is None else min(BATCH_SIZE, args.limit - total_done)
        batch = fetch_unembedded_batch(fetch_size)
        if not batch:
            break

        texts = [question_to_embed_text(q) for q in batch]

        if args.dry_run:
            print(f"[dry-run] would embed {len(batch)} questions (e.g. {batch[0]['id']})")
            total_done += len(batch)
            continue

        try:
            embeddings = embed_texts_batch(texts)
        except Exception as e:
            print(f"  batch failed, retrying once after 3s: {e}", file=sys.stderr)
            time.sleep(3)
            embeddings = embed_texts_batch(texts)

        for q, emb in zip(batch, embeddings):
            supabase.table("questions").update({"embedding": emb}).eq("id", q["id"]).execute()

        total_done += len(batch)
        print(f"embedded {total_done} questions so far...")

    print(f"done — {total_done} questions embedded")


if __name__ == "__main__":
    main()
