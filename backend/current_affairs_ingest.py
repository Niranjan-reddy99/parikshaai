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

from current_affairs_dates import parse_publication_date, publication_date_from_html

from config import supabase
from current_affairs_pipeline import ingest_item, is_relevant_raw_item, assert_storage_ready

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
            items.append({"title": title, "link": link,
                          "published_date": parse_publication_date(item_el.findtext("pubDate"))})
    return items


def fetch_article_details(url: str) -> tuple[str, str | None]:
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
    body = text[marker:marker + 4000] if marker != -1 else text[:4000]
    return body, publication_date_from_html(html)


def fetch_article_text(url: str) -> str:
    return fetch_article_details(url)[0]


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

    return False


def scrape_and_ingest_today(limit: int = 15, dry_run: bool = False, auto_approve: bool = False) -> dict[str, Any]:
    """Scrapes today's PIB feed, runs Gate 1 & 2, generates rich summaries and micro quizzes,
    and returns a summary report. By default auto_approve=False so items are staged for admin review."""
    if not dry_run:
        assert_storage_ready(supabase)
    feed_items = fetch_feed_items(limit)
    print(f"Fetched {len(feed_items)} items from PIB feed")

    ingested: list[dict[str, Any]] = []
    skipped = 0
    rejected = 0
    failed = []


    for entry in feed_items:
        try:
            if already_ingested(entry["link"]):
                print(f"  skip (already ingested): {entry['title'][:60]}")
                skipped += 1
                continue

            raw_text, article_date = fetch_article_details(entry["link"])
            source_date = article_date or entry.get("published_date")
            if not source_date:
                print(f"  skip (source publication date unavailable): {entry['title'][:60]}")
                skipped += 1
                continue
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
                published_date=source_date,
                title=entry["title"],
                raw_text=raw_text,
                auto_approve=auto_approve,
            )
            if row.get("skipped_duplicate_of"):
                print(f"  skip (near-duplicate of \"{row['duplicate_title'][:40]}\"): {entry['title'][:50]}")
                skipped += 1
            else:
                linked = len(row.get("linked_question_ids") or [])
                print(f"  {'✅ ingested (pending review)' if row.get('needs_review') else '✅ published'}: {row.get('subject')} / {row.get('topic')} | {linked} linked PYQ(s) — {row.get('title')[:50]}")
                ingested.append(row)
        except Exception as exc:
            failed.append({"source_url": entry["link"], "title": entry["title"], "error": str(exc)})
            print(f"  Failed article: {type(exc).__name__}: {exc}")

    return {
        "fetched": len(feed_items),
        "ingested_count": len(ingested),
        "skipped_count": skipped,
        "rejected_count": rejected,
        "items": ingested,
        "failed_count": len(failed),
        "failures": failed,
    }


def fetch_the_hindu_regional_items(region: str = "ALL", limit: int = 10) -> list[dict[str, str]]:
    """Fetches regional news items from The Hindu RSS feeds for Telangana, AP, and Hyderabad."""
    from bs4 import BeautifulSoup
    feeds = []
    if region in ("ALL", "TSPSC"):
        feeds.append(("TSPSC", "https://www.thehindu.com/news/cities/Hyderabad/feeder/default.rss"))
        feeds.append(("TSPSC", "https://www.thehindu.com/news/national/telangana/feeder/default.rss"))
    if region in ("ALL", "APPSC"):
        feeds.append(("APPSC", "https://www.thehindu.com/news/national/andhra-pradesh/feeder/default.rss"))

    collected: list[dict[str, str]] = []
    seen_links = set()

    for reg_tag, feed_url in feeds:
        try:
            resp = requests.get(feed_url, headers={"User-Agent": USER_AGENT}, timeout=REQUEST_TIMEOUT)
            if resp.status_code != 200:
                continue
            root = ET.fromstring(resp.content)
            for item in root.findall(".//item"):
                link = (item.findtext("link") or "").strip()
                title = (item.findtext("title") or "").strip()
                if not link or not title or link in seen_links:
                    continue
                seen_links.add(link)
                collected.append({
                    "region": reg_tag,
                    "source": "The Hindu (Hyderabad / Regional)",
                    "title": title,
                    "source_url": link,
                    "published_date": parse_publication_date(item.findtext("pubDate")),
                })
                if len(collected) >= limit:
                    break
        except Exception as e:
            print(f"Error fetching Hindu feed {feed_url}: {e}")
        if len(collected) >= limit:
            break

    # Fetch article body text
    results: list[dict[str, str]] = []
    for cand in collected:
        try:
            art_resp = requests.get(cand["source_url"], headers={"User-Agent": USER_AGENT}, timeout=REQUEST_TIMEOUT)
            if art_resp.status_code == 200:
                cand["published_date"] = publication_date_from_html(art_resp.text) or cand.get("published_date")
                soup = BeautifulSoup(art_resp.content, "html.parser")
                body_el = soup.select_one("div[itemprop='articleBody'], div.articlebodycontent, div#content-body")
                if body_el:
                    # Decompose scripts and ads
                    for s in body_el.find_all(["script", "style", "aside", "nav"]):
                        s.decompose()
                    body_text = re.sub(r"\s+", " ", body_el.get_text()).strip()
                else:
                    body_text = " ".join([p.get_text(strip=True) for p in soup.find_all("p") if len(p.get_text(strip=True)) > 40])
                if len(body_text) >= 150:
                    cand["raw_text"] = body_text[:4000]
                    results.append(cand)
        except Exception as e:
            print(f"Error fetching Hindu article {cand['source_url']}: {e}")

    return results


def fetch_telangana_today_items(limit: int = 10) -> list[dict[str, str]]:
    """Fetches regional news items from Telangana Today RSS feeds."""
    from bs4 import BeautifulSoup
    feeds = [
        ("TSPSC", "https://telanganatoday.com/telangana/feed"),
        ("TSPSC", "https://telanganatoday.com/hyderabad/feed"),
    ]
    collected: list[dict[str, str]] = []
    seen_links = set()

    for reg_tag, feed_url in feeds:
        try:
            resp = requests.get(feed_url, headers={"User-Agent": USER_AGENT}, timeout=REQUEST_TIMEOUT)
            if resp.status_code != 200:
                continue
            root = ET.fromstring(resp.content)
            for item in root.findall(".//item"):
                link = (item.findtext("link") or "").strip()
                title = (item.findtext("title") or "").strip()
                if not link or not title or link in seen_links:
                    continue
                seen_links.add(link)
                collected.append({
                    "region": reg_tag,
                    "source": "Telangana Today",
                    "title": title,
                    "source_url": link,
                    "published_date": parse_publication_date(item.findtext("pubDate")),
                })
                if len(collected) >= limit:
                    break
        except Exception as e:
            print(f"Error fetching Telangana Today feed {feed_url}: {e}")
        if len(collected) >= limit:
            break

    # Fetch article body text
    results: list[dict[str, str]] = []
    for cand in collected:
        try:
            art_resp = requests.get(cand["source_url"], headers={"User-Agent": USER_AGENT}, timeout=REQUEST_TIMEOUT)
            if art_resp.status_code == 200:
                cand["published_date"] = publication_date_from_html(art_resp.text) or cand.get("published_date")
                soup = BeautifulSoup(art_resp.content, "html.parser")
                body_el = soup.select_one("div.detailBody, div.story-content, div.entry-content")
                if body_el:
                    for s in body_el.find_all(["script", "style", "aside", "nav"]):
                        s.decompose()
                    body_text = re.sub(r"\s+", " ", body_el.get_text()).strip()
                else:
                    body_text = " ".join([p.get_text(strip=True) for p in soup.find_all("p") if len(p.get_text(strip=True)) > 30])
                if len(body_text) >= 120:
                    cand["raw_text"] = body_text[:4000]
                    results.append(cand)
        except Exception as e:
            print(f"Error fetching Telangana Today article {cand['source_url']}: {e}")

    return results


def fetch_eenadu_pratibha_items(region: str = "ALL", limit: int = 10) -> list[dict[str, str]]:
    """Fetches state exam articles from Eenadu Pratibha (pratibha.eenadu.net) for AP and Telangana."""
    from bs4 import BeautifulSoup
    category_pages = []
    if region in ("ALL", "TSPSC"):
        category_pages.append(("TSPSC", "https://pratibha.eenadu.net/currentaffairs/commonpage/telangana/2-15-102"))
        category_pages.append(("TSPSC", "https://pratibha.eenadu.net/tspsc"))
    if region in ("ALL", "APPSC"):
        category_pages.append(("APPSC", "https://pratibha.eenadu.net/currentaffairs/commonpage/andhrapradesh/2-15-285"))
        category_pages.append(("APPSC", "https://pratibha.eenadu.net/appsc"))

    candidate_links: list[dict[str, str]] = []
    seen_links = set()

    for reg_tag, page_url in category_pages:
        try:
            resp = requests.get(page_url, headers={"User-Agent": USER_AGENT}, timeout=REQUEST_TIMEOUT)
            if resp.status_code != 200:
                continue
            soup = BeautifulSoup(resp.content, "html.parser")
            for a in soup.find_all("a"):
                href = (a.get("href") or "").strip()
                txt = a.get_text(strip=True)
                if not href.startswith("http"):
                    href = f"https://pratibha.eenadu.net{href}"
                if any(k in href for k in ["lesson/lateststories", "article_landing", "article_detail", "currentaffairs"]) and len(txt) > 12:
                    if href not in seen_links and not href.endswith("/2-15") and not href.endswith("/2-15-102") and not href.endswith("/2-15-285"):
                        seen_links.add(href)
                        candidate_links.append({
                            "region": reg_tag,
                            "source": "Eenadu Pratibha (ఈనాడు ప్రతిభ)",
                            "title": txt,
                            "source_url": href,
                        })
                        if len(candidate_links) >= limit:
                            break
        except Exception as e:
            print(f"Error reading Eenadu category {page_url}: {e}")
        if len(candidate_links) >= limit:
            break

    # Fetch article content
    results: list[dict[str, str]] = []
    for cand in candidate_links:
        try:
            art_resp = requests.get(cand["source_url"], headers={"User-Agent": USER_AGENT}, timeout=REQUEST_TIMEOUT)
            if art_resp.status_code == 200:
                cand["published_date"] = publication_date_from_html(art_resp.text) or cand.get("published_date")
                soup = BeautifulSoup(art_resp.content, "html.parser")
                title_el = soup.find("h1") or soup.find("title")
                if title_el and len(title_el.get_text(strip=True)) > 5:
                    cand["title"] = title_el.get_text(strip=True)
                ps = [p.get_text(strip=True) for p in soup.find_all("p") if len(p.get_text(strip=True)) > 25]
                body_text = " ".join(ps)
                if len(body_text) >= 100:
                    cand["raw_text"] = body_text[:4000]
                    results.append(cand)
        except Exception as e:
            print(f"Error fetching Eenadu article {cand['source_url']}: {e}")

    return results


def scrape_and_ingest_regional(
    region: str = "ALL",
    source: str = "ALL",
    limit: int = 6,
    auto_approve: bool = False,
    dry_run: bool = False,
) -> dict[str, Any]:
    """Scrapes and ingests high-yield regional current affairs for APPSC (Andhra Pradesh)
    and TSPSC (Telangana) from The Hindu, Telangana Today, Eenadu Pratibha, and State Gazettes,
    staging them into the Pending Review queue by default."""
    if not dry_run:
        assert_storage_ready(supabase)
    # Gather live candidates based on chosen source
    source_key = (source or "ALL").lower()
    raw_candidates: list[dict[str, str]] = []

    if source_key in ("all", "hindu", "the_hindu"):
        raw_candidates.extend(fetch_the_hindu_regional_items(region=region, limit=limit))
    if source_key in ("all", "telangana_today", "tt"):
        raw_candidates.extend(fetch_telangana_today_items(limit=limit))
    if source_key in ("all", "eenadu", "eenadu_pratibha"):
        raw_candidates.extend(fetch_eenadu_pratibha_items(region=region, limit=limit))
    if source_key in ("gazette", "official"):
        raise ValueError("Live Gazette scraping is unavailable; upload a verified official document instead.")

    # Filter candidates by region if specified
    filtered = []
    for cand in raw_candidates:
        if region == "ALL":
            filtered.append(cand)
        elif region.upper() in cand.get("region", ""):
            filtered.append(cand)

    selected = filtered[:limit]
    ingested = []
    skipped = 0
    rejected = 0
    failed = []

    for cand in selected:
        url = cand.get("source_url") or ""
        if already_ingested(url):
            print(f"  skip regional (already ingested): {cand['title'][:60]}")
            skipped += 1
            continue

        source_date = cand.get("published_date")
        if not source_date:
            print(f"  skip (source publication date unavailable): {cand['title'][:60]}")
            skipped += 1
            continue
        raw_text = cand.get("raw_text", "")
        if not raw_text or len(raw_text.strip()) < 80:
            skipped += 1
            continue

        # Gate 1: Check relevance for civil service exams
        try:
            if not is_relevant_raw_item(cand["title"], raw_text):
                print(f"  Gate 1 REJECT regional: {cand['title'][:60]}")
                rejected += 1
                continue
        except Exception as e:
            failed.append({"source_url": url, "title": cand["title"], "error": str(e)})
            continue

        if dry_run:
            ingested.append({"title": cand["title"], "dry_run": True})
            continue

        try:
            row = ingest_item(
                supabase,
                source=cand.get("source") or "Regional News",
                source_url=url,
                published_date=source_date,
                title=cand["title"],
                raw_text=raw_text,
                auto_approve=auto_approve,
            )
            if row.get("skipped_duplicate_of"):
                skipped += 1
                continue
            ingested.append(row)
            print(f"  ✅ Ingested regional ({cand.get('region')}): {row.get('title')[:50]}")
        except Exception as e:
            failed.append({"source_url": url, "title": cand["title"], "error": str(e)})
            print(f"  ❌ Ingest regional failed for {cand['title'][:40]}: {e}")

    return {
        "fetched": len(selected),
        "ingested_count": len(ingested),
        "skipped_count": skipped,
        "rejected_count": rejected,
        "items": ingested,
        "failed_count": len(failed),
        "failures": failed,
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
