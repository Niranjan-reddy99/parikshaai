"""
Stage 1 (ingest): pulls real press releases from PIB's public RSS feed, fetches full
article text, runs each through Gate 1 (relevance) then the full pipeline in
current_affairs_pipeline.py, and inserts anything that survives both gates.

PIB was chosen deliberately over copyrighted news outlets: it's official government
content meant for public dissemination, not something scraping-then-AI-summarizing
raises fair-use questions about. Feed content is in Hindi for the region used here —
that's fine, Gate 1/2/summary all read it natively via Gemini and produce English output;
no translation step needed.

Usage:
    cd backend && source venv/bin/activate
    python current_affairs_ingest.py [--limit N] [--dry-run]
"""
from __future__ import annotations

import argparse
import re
import xml.etree.ElementTree as ET

import requests

from config import supabase
from current_affairs_pipeline import ingest_item, is_relevant_raw_item

PIB_RSS_URL = "https://www.pib.gov.in/RssMain.aspx?ModId=6&Lang=1&Regid=3"
USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36"
REQUEST_TIMEOUT = 15


def fetch_feed_items(limit: int) -> list[dict]:
    """Returns [{title, link}, ...] from the PIB RSS feed, most recent first."""
    resp = requests.get(PIB_RSS_URL, headers={"User-Agent": USER_AGENT}, timeout=REQUEST_TIMEOUT)
    resp.raise_for_status()
    root = ET.fromstring(resp.content)
    items = []
    for item_el in root.findall(".//item")[:limit]:
        title = (item_el.findtext("title") or "").strip()
        link = (item_el.findtext("link") or "").strip()
        if title and link:
            items.append({"title": title, "link": link})
    return items


def fetch_article_text(url: str) -> str:
    """Fetches a PIB press-release detail page and strips it down to plain text."""
    resp = requests.get(url, headers={"User-Agent": USER_AGENT}, timeout=REQUEST_TIMEOUT)
    resp.raise_for_status()
    html = resp.text
    html = re.sub(r"<script.*?</script>", " ", html, flags=re.S | re.I)
    html = re.sub(r"<style.*?</style>", " ", html, flags=re.S | re.I)
    text = re.sub(r"<[^>]+>", " ", html)
    text = re.sub(r"\s+", " ", text).strip()
    # Article body starts after the boilerplate header/nav; the release date marker
    # ("प्रविष्टि तिथि" = "Entry date") reliably marks where real content begins.
    marker = text.find("प्रविष्टि तिथि")
    if marker == -1:
        marker = text.find("Posted On")
    return text[marker:marker + 4000] if marker != -1 else text[:4000]


import json
from pathlib import Path


def already_ingested(source_url: str) -> bool:
    """Check if source_url has already been ingested in DB or local cache."""
    try:
        res = (
            supabase.table("current_affairs_items")
            .select("id")
            .eq("source_url", source_url)
            .limit(1)
            .execute()
        )
        if res.data:
            return True
    except Exception:
        pass

    cache_path = Path(__file__).parent / "cache" / "current_affairs_items.json"
    if cache_path.exists():
        try:
            with open(cache_path, "r", encoding="utf-8") as f:
                items = json.load(f)
                return any(it.get("source_url") == source_url for it in items)
        except Exception:
            pass
    return False


def scrape_and_ingest_today(limit: int = 15, dry_run: bool = False) -> dict[str, Any]:
    """Scrapes today's PIB feed, runs Gate 1 & 2, generates rich summaries and micro quizzes,
    and returns a summary report."""
    feed_items = fetch_feed_items(limit)
    print(f"Fetched {len(feed_items)} items from PIB feed")

    ingested: list[dict[str, Any]] = []
    skipped = 0
    rejected = 0

    today_str = "2026-09-17"  # Current platform date

    for entry in feed_items:
        if already_ingested(entry["link"]):
            print(f"  skip (already ingested): {entry['title'][:60]}")
            skipped += 1
            continue

        raw_text = fetch_article_text(entry["link"])
        if not raw_text:
            print(f"  skip (no article text): {entry['title'][:60]}")
            skipped += 1
            continue

        relevant = is_relevant_raw_item(entry["title"], raw_text)
        if not relevant:
            print(f"  Gate 1 REJECT: {entry['title'][:60]}")
            rejected += 1
            continue

        if dry_run:
            print(f"  [dry-run] would ingest: {entry['title'][:60]}")
            ingested.append({"title": entry["title"], "dry_run": True})
            continue

        row = ingest_item(
            supabase,
            source="PIB",
            source_url=entry["link"],
            published_date=today_str,
            title=entry["title"],
            raw_text=raw_text,
        )
        if row.get("skipped_duplicate_of"):
            print(f"  skip (near-duplicate of \"{row['duplicate_title'][:40]}\"): {entry['title'][:50]}")
            skipped += 1
        elif row.get("needs_review"):
            print(f"  Gate 2 needs_review: {entry['title'][:60]}")
            ingested.append(row)
        else:
            linked = len(row.get("linked_question_ids") or [])
            print(f"  ✅ ingested: {row.get('subject')} / {row.get('topic')} | {linked} linked PYQ(s) — {row.get('title')[:50]}")
            ingested.append(row)

    return {
        "fetched": len(feed_items),
        "ingested_count": len(ingested),
        "skipped_count": skipped,
        "rejected_count": rejected,
        "items": ingested,
    }


def run(limit: int, dry_run: bool) -> None:
    res = scrape_and_ingest_today(limit, dry_run)
    print(f"\nFinished! Fetched: {res['fetched']}, Ingested: {res['ingested_count']}, Skipped: {res['skipped_count']}, Rejected: {res['rejected_count']}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--limit", type=int, default=15)
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    run(args.limit, args.dry_run)
