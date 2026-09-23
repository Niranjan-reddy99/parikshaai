#!/usr/bin/env python3
"""
Scrape and ingest yesterday's current affairs from multiple news sources.

Sources scraped:
  1. PIB (Press Information Bureau) RSS — official govt press releases
  2. The Hindu National RSS feed
  3. The Indian Express — India / Policy sections
  4. Inshorts India news feed (JSON API, no auth needed)
  5. DD News RSS — doordarshan national

All items go through the existing Gate 1 → Tag → Summary → Cache pipeline
and are saved to both Supabase (pending review) AND the local JSON cache so
the frontend can show them immediately.

Usage:
    cd backend && source venv/bin/activate
    python scripts/scrape_yesterday_ca.py                     # yesterday's date auto-detected
    python scripts/scrape_yesterday_ca.py --date 2026-09-22   # specific date
    python scripts/scrape_yesterday_ca.py --dry-run           # preview without ingesting
    python scripts/scrape_yesterday_ca.py --auto-approve      # publish immediately (skip review queue)
    python scripts/scrape_yesterday_ca.py --limit 30          # increase article limit per source
"""
from __future__ import annotations

import argparse
import json
import re
import sys
import xml.etree.ElementTree as ET
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import requests

# ── bootstrap sys.path so we can import from backend/ ────────────────────────
BACKEND_DIR = Path(__file__).parent.parent.resolve()
sys.path.insert(0, str(BACKEND_DIR))

from config import supabase
from current_affairs_pipeline import ingest_item, is_relevant_raw_item

# ─── constants ────────────────────────────────────────────────────────────────
USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/124.0 Safari/537.36"
)
TIMEOUT = 15

# ─── RSS source registry ──────────────────────────────────────────────────────
RSS_SOURCES: list[dict[str, str]] = [
    {
        "name": "PIB",
        "url": "https://www.pib.gov.in/RssMain.aspx?ModId=6&Lang=1&Regid=3",
        "source_label": "PIB",
    },
    {
        "name": "The Hindu — National",
        "url": "https://www.thehindu.com/news/national/feeder/default.rss",
        "source_label": "The Hindu",
    },
    {
        "name": "The Hindu — Economy",
        "url": "https://www.thehindu.com/business/Economy/feeder/default.rss",
        "source_label": "The Hindu",
    },
    {
        "name": "The Hindu — Science & Tech",
        "url": "https://www.thehindu.com/sci-tech/feeder/default.rss",
        "source_label": "The Hindu",
    },
    {
        "name": "The Hindu — International",
        "url": "https://www.thehindu.com/news/international/feeder/default.rss",
        "source_label": "The Hindu",
    },
    {
        "name": "Indian Express — India",
        "url": "https://indianexpress.com/section/india/feed/",
        "source_label": "The Indian Express",
    },
    {
        "name": "Indian Express — World",
        "url": "https://indianexpress.com/section/world/feed/",
        "source_label": "The Indian Express",
    },
    {
        "name": "DD News",
        "url": "https://ddnews.gov.in/en/feed/",
        "source_label": "DD News",
    },
]


def _get(url: str, **kwargs) -> requests.Response:
    return requests.get(
        url,
        headers={"User-Agent": USER_AGENT},
        timeout=TIMEOUT,
        **kwargs,
    )


# ─── helpers ──────────────────────────────────────────────────────────────────

def strip_html(html: str) -> str:
    html = re.sub(r"<script.*?</script>", " ", html, flags=re.S | re.I)
    html = re.sub(r"<style.*?</style>", " ", html, flags=re.S | re.I)
    text = re.sub(r"<[^>]+>", " ", html)
    return re.sub(r"\s+", " ", text).strip()


def fetch_article_body(url: str, max_chars: int = 4000) -> str:
    """Fetch article URL and extract clean body text."""
    try:
        resp = _get(url)
        if resp.status_code != 200:
            return ""
        html = resp.text

        # Try BeautifulSoup first for structured extraction
        try:
            from bs4 import BeautifulSoup
            soup = BeautifulSoup(html, "html.parser")
            # Remove noise elements
            for tag in soup.find_all(["script", "style", "aside", "nav", "header", "footer", "ad"]):
                tag.decompose()

            # Try known article body selectors
            body_el = soup.select_one(
                "div[itemprop='articleBody'], "
                "div.articlebodycontent, "
                "div#content-body, "
                "div.article-body, "
                "div.story-body, "
                "div.entry-content, "
                "div.article__content, "
                "div.full-article, "
                "section.article-section, "
                "div.DetailBody"
            )
            if body_el:
                text = re.sub(r"\s+", " ", body_el.get_text(" ")).strip()
                if len(text) >= 150:
                    return text[:max_chars]

            # Fallback: collect <p> tags
            paras = [p.get_text(strip=True) for p in soup.find_all("p") if len(p.get_text(strip=True)) > 40]
            text = " ".join(paras)
            if len(text) >= 150:
                return text[:max_chars]
        except ImportError:
            pass

        # Plain-text strip fallback
        text = strip_html(html)
        # PIB-style: find "Posted On" or "प्रविष्टि तिथि" marker
        for marker_str in ("Posted On:", "प्रविष्टि तिथि", "Published Date"):
            idx = text.find(marker_str)
            if idx != -1:
                return text[idx:idx + max_chars]
        return text[:max_chars]
    except Exception as e:
        print(f"    ⚠ fetch_article_body failed for {url}: {e}")
        return ""


def parse_rss_pub_date(pub_date_str: str | None) -> date | None:
    """Parse RSS pubDate string to a date object."""
    if not pub_date_str:
        return None
    # Common RSS formats
    for fmt in (
        "%a, %d %b %Y %H:%M:%S %z",
        "%a, %d %b %Y %H:%M:%S GMT",
        "%Y-%m-%dT%H:%M:%S%z",
        "%Y-%m-%dT%H:%M:%SZ",
        "%a, %d %b %Y %H:%M %z",
    ):
        try:
            return datetime.strptime(pub_date_str.strip(), fmt).date()
        except ValueError:
            continue
    # Regex-extract YYYY-MM-DD or DD Mon YYYY
    m = re.search(r"(\d{4}-\d{2}-\d{2})", pub_date_str)
    if m:
        return date.fromisoformat(m.group(1))
    return None


def fetch_rss_items(source: dict[str, str], target_date: date, limit: int = 25) -> list[dict[str, str]]:
    """Fetch RSS feed items published on target_date."""
    try:
        resp = _get(source["url"])
        resp.raise_for_status()
    except Exception as e:
        print(f"  ⚠ Could not fetch {source['name']} RSS: {e}")
        return []

    try:
        root = ET.fromstring(resp.content)
    except ET.ParseError as e:
        print(f"  ⚠ XML parse error for {source['name']}: {e}")
        return []

    items: list[dict[str, str]] = []
    for item_el in root.findall(".//item"):
        title = (item_el.findtext("title") or "").strip()
        link  = (item_el.findtext("link") or "").strip()
        pub   = item_el.findtext("pubDate") or item_el.findtext("dc:date") or ""

        if not title or not link:
            continue

        pub_date = parse_rss_pub_date(pub)

        # If no date in feed, accept it (PIB feeds sometimes omit pubDate)
        if pub_date and pub_date != target_date:
            continue

        items.append({
            "title": title,
            "source_url": link,
            "source_label": source["source_label"],
            "pub_date_str": str(pub_date) if pub_date else str(target_date),
        })

        if len(items) >= limit:
            break

    return items


def fetch_inshorts_items(target_date: date, limit: int = 20) -> list[dict[str, str]]:
    """Fetch from Inshorts public API (India / national category)."""
    items: list[dict[str, str]] = []
    categories = ["india", "national", "politics", "science", "technology", "economy"]
    seen: set[str] = set()

    for cat in categories:
        try:
            url = f"https://inshorts.com/api/en/news?category={cat}&max_limit=10&include_card_data=true"
            resp = _get(url)
            if resp.status_code != 200:
                continue
            data = resp.json()
            news_list = data.get("data", {}).get("news_list", [])
            for item in news_list:
                news = item.get("news_obj", {})
                title = (news.get("title") or "").strip()
                content = (news.get("content") or "").strip()
                url_link = (news.get("source_url") or news.get("shortened_url") or "").strip()
                created_at = news.get("created_at")

                if not title or not content or title in seen:
                    continue

                # Date filter
                if created_at:
                    try:
                        ts = int(created_at) / 1000  # milliseconds
                        item_date = datetime.fromtimestamp(ts, tz=timezone.utc).date()
                        if item_date != target_date:
                            continue
                    except Exception:
                        pass

                seen.add(title)
                items.append({
                    "title": title,
                    "source_url": url_link or f"https://inshorts.com/{cat}",
                    "source_label": "Inshorts",
                    "raw_text": content,
                    "pub_date_str": str(target_date),
                })
                if len(items) >= limit:
                    return items
        except Exception as e:
            print(f"  ⚠ Inshorts {cat} failed: {e}")

    return items


def already_ingested_cache(source_url: str) -> bool:
    """Quick dedup check against local JSON cache."""
    cache_path = BACKEND_DIR / "cache" / "current_affairs_items.json"
    if not cache_path.exists():
        return False
    try:
        with open(cache_path, encoding="utf-8") as f:
            items = json.load(f)
        return any(it.get("source_url") == source_url for it in items)
    except Exception:
        return False


def already_ingested_db(source_url: str) -> bool:
    """Dedup check against Supabase DB."""
    try:
        res = (
            supabase.table("current_affairs_items")
            .select("id")
            .eq("source_url", source_url)
            .limit(1)
            .execute()
        )
        return bool(res.data)
    except Exception:
        return False


def already_ingested(source_url: str) -> bool:
    return already_ingested_cache(source_url) or already_ingested_db(source_url)


# ─── main ─────────────────────────────────────────────────────────────────────

def run(
    target_date: date,
    limit_per_source: int = 20,
    dry_run: bool = False,
    auto_approve: bool = False,
) -> dict[str, Any]:
    print(f"\n{'='*60}")
    print(f" ParikshaGPT — Current Affairs Scraper")
    print(f" Target date : {target_date}  |  dry_run={dry_run}  |  auto_approve={auto_approve}")
    print(f"{'='*60}\n")

    date_str = str(target_date)

    # ── Collect candidates from all sources ───────────────────────────────────
    all_candidates: list[dict[str, str]] = []
    seen_urls: set[str] = set()

    # 1. RSS sources
    for source in RSS_SOURCES:
        print(f"📡 Fetching: {source['name']} ...")
        feed_items = fetch_rss_items(source, target_date, limit=limit_per_source)
        added = 0
        for item in feed_items:
            url = item["source_url"]
            if url not in seen_urls:
                seen_urls.add(url)
                all_candidates.append(item)
                added += 1
        print(f"   → {added} new articles from {source['name']}")

    # 2. Inshorts
    print(f"📡 Fetching: Inshorts (India) ...")
    inshorts_items = fetch_inshorts_items(target_date, limit=limit_per_source)
    added = 0
    for item in inshorts_items:
        url = item["source_url"]
        if url not in seen_urls:
            seen_urls.add(url)
            all_candidates.append(item)
            added += 1
    print(f"   → {added} new articles from Inshorts")

    print(f"\n📦 Total candidates collected: {len(all_candidates)}\n")

    # ── Process each candidate ────────────────────────────────────────────────
    ingested: list[dict] = []
    skipped  = 0
    rejected = 0
    errors   = 0

    for idx, cand in enumerate(all_candidates, 1):
        title     = cand["title"]
        url       = cand["source_url"]
        src_label = cand["source_label"]
        short     = title[:65]

        print(f"[{idx:02d}/{len(all_candidates):02d}] {short}")

        # Dedup check
        if already_ingested(url):
            print(f"  ↩ skip (already ingested)\n")
            skipped += 1
            continue

        # Fetch body text (may already be present for Inshorts)
        raw_text = cand.get("raw_text") or ""
        if not raw_text:
            raw_text = fetch_article_body(url)

        if len(raw_text.strip()) < 80:
            print(f"  ↩ skip (no usable body text)\n")
            skipped += 1
            continue

        # Gate 1: relevance filter
        try:
            relevant = is_relevant_raw_item(title, raw_text)
        except Exception as e:
            print(f"  ⚠ Gate 1 error ({e}) — skipping to be safe\n")
            errors += 1
            continue

        if not relevant:
            print(f"  ✗ Gate 1 REJECT\n")
            rejected += 1
            continue

        print(f"  ✓ Gate 1 PASS")

        if dry_run:
            print(f"  [dry-run] would ingest\n")
            ingested.append({"title": title, "dry_run": True})
            continue

        # Full pipeline: tag → summarise → deduplicate → link PYQs → save
        try:
            row = ingest_item(
                supabase,
                source=src_label,
                source_url=url,
                published_date=date_str,
                title=title,
                raw_text=raw_text,
                auto_approve=auto_approve,
            )
        except Exception as e:
            print(f"  ❌ ingest_item failed: {e}\n")
            errors += 1
            continue

        if row.get("skipped_duplicate_of"):
            print(f"  ↩ near-duplicate of '{row.get('duplicate_title', '')[:40]}'\n")
            skipped += 1
        else:
            status = "✅ published" if row.get("is_active") else "📋 staged (pending review)"
            linked = len(row.get("linked_question_ids") or [])
            print(f"  {status} | {row.get('subject')} / {row.get('topic')} | {linked} PYQ link(s)\n")
            ingested.append(row)

    # ── Summary ───────────────────────────────────────────────────────────────
    print("=" * 60)
    print(f" DONE  date={date_str}")
    print(f"   Collected : {len(all_candidates)}")
    print(f"   Ingested  : {len(ingested)}")
    print(f"   Skipped   : {skipped}")
    print(f"   Rejected  : {rejected}")
    print(f"   Errors    : {errors}")
    print("=" * 60)

    return {
        "date": date_str,
        "collected": len(all_candidates),
        "ingested": len(ingested),
        "skipped": skipped,
        "rejected": rejected,
        "errors": errors,
        "items": ingested,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Scrape yesterday's current affairs for ParikshaGPT")
    parser.add_argument(
        "--date",
        type=str,
        default=None,
        help="Target date (YYYY-MM-DD). Defaults to yesterday.",
    )
    parser.add_argument(
        "--limit",
        type=int,
        default=20,
        help="Max articles to fetch per source (default: 20)",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Run Gate 1 + fetch but don't actually insert into DB / cache.",
    )
    parser.add_argument(
        "--auto-approve",
        action="store_true",
        help="Publish items directly (skip pending-review queue).",
    )
    args = parser.parse_args()

    if args.date:
        target = date.fromisoformat(args.date)
    else:
        target = date.today() - timedelta(days=1)

    result = run(
        target_date=target,
        limit_per_source=args.limit,
        dry_run=args.dry_run,
        auto_approve=args.auto_approve,
    )

    sys.exit(0 if result["errors"] == 0 else 1)
