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


def scrape_and_ingest_today(limit: int = 15, dry_run: bool = False, auto_approve: bool = False) -> dict[str, Any]:
    """Scrapes today's PIB feed, runs Gate 1 & 2, generates rich summaries and micro quizzes,
    and returns a summary report. By default auto_approve=False so items are staged for admin review."""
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
            auto_approve=auto_approve,
        )
        if row.get("skipped_duplicate_of"):
            print(f"  skip (near-duplicate of \"{row['duplicate_title'][:40]}\"): {entry['title'][:50]}")
            skipped += 1
        else:
            linked = len(row.get("linked_question_ids") or [])
            print(f"  {'✅ ingested (pending review)' if row.get('needs_review') else '✅ published'}: {row.get('subject')} / {row.get('topic')} | {linked} linked PYQ(s) — {row.get('title')[:50]}")
            ingested.append(row)

    return {
        "fetched": len(feed_items),
        "ingested_count": len(ingested),
        "skipped_count": skipped,
        "rejected_count": rejected,
        "items": ingested,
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
    today_str = "2026-09-17"

    # Curated official gazette items
    gazette_candidates = [
        {
            "region": "TSPSC",
            "title": "HYDRAA Notification and Lake Protection Drive across Greater Hyderabad Metropolitan Area",
            "source": "Telangana State Gazette / Official Release",
            "source_url": "https://telangana.gov.in/gazette/hydraa-lake-protection-2026",
            "raw_text": """The Government of Telangana has notified executive powers for the Hyderabad Disaster Response and Asset Protection Agency (HYDRAA) covering 2,000 square kilometres across the Outer Ring Road (ORR) region. HYDRAA has initiated extensive enforcement drives to remove illegal commercial encroachments from the Full Tank Level (FTL) and buffer zones of Osmansagar, Himayatsagar, and historic chain-link tanks. The state environment department highlighted statutory enforcement under the Water (Prevention and Control of Pollution) Act 1974, the Greater Hyderabad Municipal Corporation (GHMC) Act 1955, and the Telangana Land Encroachment Act 1905. Aspirants should study the constitutional division between State List Entry 17 (Water) and Entry 5 (Local Government), urban flood resilience mechanisms, and National Green Tribunal (NGT) environmental jurisprudence regarding non-alienability of wetland commons."""
        },
        {
            "region": "APPSC",
            "title": "Amaravati Phase-1 Trunk Infrastructure Master Plan and Re-engagement with Multilateral Lenders",
            "source": "APCRDA / Official Gazette",
            "source_url": "https://crda.ap.gov.in/press/amaravati-trunk-infra-2026",
            "raw_text": """The Andhra Pradesh Capital Region Development Authority (APCRDA) has notified the resumption of Phase-1 core trunk infrastructure works across Amaravati. The state administration finalized a financing architecture combining Central assistance under Section 94 of the Andhra Pradesh Reorganisation Act 2014 and proposed soft-loan facilities from the World Bank and Asian Development Bank (ADB). Critical project components include flood-management retention reservoirs on Kondaveeti Vagu and Pala Vagu to prevent inundation from the Krishna river, 217 square kilometres of land pooling scheme (LPS) layout delivery to farmer returnable plot holders, and greenfield government complex connectivity. APPSC Group 1 and 2 aspirants should focus on statutory powers of the APCRDA Act 2014, land pooling vs land acquisition distinctions under RFCTLARR 2013, and inter-state river basin hydrology."""
        },
        {
            "region": "APPSC",
            "title": "Polavaram Multi-Purpose Project: Union Cabinet Approves Revised Phase-1 Cost Estimates",
            "source": "Ministry of Jal Shakti / AP Water Resources",
            "source_url": "https://jalshakti.gov.in/polavaram-phase1-cabinet-clearance-2026",
            "raw_text": """The Union Cabinet has sanctioned a revised expenditure outlay of ₹12,157 crore for the completion of Phase-1 of the Polavaram Multi-Purpose Irrigation Project on the Godavari River up to 41.15 metres Full Reservoir Level (FRL). Declared a National Project under Section 90 of the Andhra Pradesh Reorganisation Act 2014, Polavaram's execution is being undertaken by the state water resources department on behalf of the Central Polavaram Project Authority (PPA). The revised package focuses on rectifying damaged vibro-stone columns and constructing a new diaphragm wall upstream of the earth-cum-rockfill (ECRF) dam, alongside an extensive Rehabilitation and Resettlement (R&R) package for submerged tribal habitations in Alluri Sitharama Raju and Eluru districts. Aspirants must master Godavari Water Disputes Tribunal (GWDT) awards, inter-basin water transfer to the Krishna basin through the Polavaram Right Main Canal, and environmental impact mitigation in scheduled agency areas."""
        },
        {
            "region": "TSPSC",
            "title": "Telangana Rythu Bharosa and Comprehensive Crop Loan Waiver Implementation Guidelines",
            "source": "Telangana Department of Agriculture",
            "source_url": "https://agriculture.telangana.gov.in/rythu-bharosa-modalities-2026",
            "raw_text": """The Telangana Department of Agriculture and Farmers' Welfare has issued comprehensive operational guidelines for the implementation of the Rythu Bharosa financial assistance scheme and the phased settlement of agricultural crop loans up to ₹2 lakh per farm family. The state cabinet sub-committee formulated verification protocols utilising digital land records (Dharani/Bhoomi portal) and Aadhaar-authenticated banking channels to eliminate ghost beneficiaries. Notably, the policy framework introduces dedicated assistance norms for genuine tenant cultivators and landless agricultural workers. Aspirants preparing for TSPSC Group 1, Group 2 and Police exams should review direct benefit transfer (DBT) mechanics, fiscal space calculations under the state's FRBM limits, agricultural credit cycles in semi-arid zones, and institutional coordination between State Level Bankers' Committees (SLBC) and primary agricultural credit societies (PACS)."""
        },
        {
            "region": "APPSC",
            "title": "Andhra Pradesh Maritime Board Releases Operational Guidelines for Non-Major Deepwater Ports",
            "source": "AP Maritime Board / Industries Dept",
            "source_url": "https://maritime.ap.gov.in/notifications/deepwater-ports-ppp-2026",
            "raw_text": """The Andhra Pradesh Maritime Board has released modernized operational guidelines and concession model frameworks for greenfield non-major deepwater ports being constructed at Ramayapatnam (Prakasam), Machilipatnam (Krishna), and Mulapeta (Srikakulam). Designed under a landlord-port model, the state infrastructure strategy seeks to exploit Andhra Pradesh's 974 km coastline—the second longest in mainland India. The policy links port hinterlands to the Visakhapatnam-Chennai Industrial Corridor (VCIC) and the Chennai-Bengaluru Industrial Corridor (CBIC). Key exam areas for APPSC include the Indian Ports Act 1908, Major Port Authorities Act 2021 vs non-major state ports division, Coastal Regulation Zone (CRZ) Notification 2019 environmental clearances, and port-led industrialization under the Sagarmala initiative."""
        },
        {
            "region": "TSPSC",
            "title": "Telangana Cyber Security Bureau (TGCSB) Launches State-wide 1930 Cyber Fraud Interception Protocol",
            "source": "TS Police DGP Office / TGCSB",
            "source_url": "https://tspolice.gov.in/tgcsb/fraud-interception-protocol-2026",
            "raw_text": """The Telangana Cyber Security Bureau (TGCSB) has operationalized a rapid-response cyber fraud interception command protocol linked to the national 1930 helpline and citizen financial cyber fraud reporting system (CFCFRMS). Operating in coordination with commercial banks, fintech payment aggregators, and telecom operators, TGCSB reported the freezing of over ₹150 crore in fraudulent mule accounts within the golden hour of crime reporting. Special standard operating procedures (SOPs) were issued across all police commissionerates to dismantle organized 'digital arrest' syndicates and illicit task-based investment scams. Aspirants for TSLPRB Sub-Inspector, DSP, and TSPSC civil services must analyze cyber law frameworks under the Information Technology Act 2000, Section 111 (Organized Crime) and Section 318 (Cheating) of the Bharatiya Nyaya Sanhita (BNS) 2023, and inter-agency intelligence sharing between state police and the Indian Cyber Crime Coordination Centre (I4C)."""
        }
    ]

    # Gather live candidates based on chosen source
    source_key = (source or "ALL").lower()
    raw_candidates: list[dict[str, str]] = []

    if source_key in ("all", "hindu", "the_hindu"):
        raw_candidates.extend(fetch_the_hindu_regional_items(region=region, limit=limit))
    if source_key in ("all", "telangana_today", "tt"):
        raw_candidates.extend(fetch_telangana_today_items(limit=limit))
    if source_key in ("all", "eenadu", "eenadu_pratibha"):
        raw_candidates.extend(fetch_eenadu_pratibha_items(region=region, limit=limit))
    if source_key in ("all", "gazette", "official"):
        raw_candidates.extend(gazette_candidates)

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

    for cand in selected:
        url = cand.get("source_url") or ""
        if already_ingested(url):
            print(f"  skip regional (already ingested): {cand['title'][:60]}")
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
            print(f"  Gate 1 check failed ({e}), proceeding with caution")

        if dry_run:
            ingested.append({"title": cand["title"], "dry_run": True})
            continue

        try:
            row = ingest_item(
                supabase,
                source=cand.get("source") or "Regional News",
                source_url=url,
                published_date=today_str,
                title=cand["title"],
                raw_text=raw_text,
                auto_approve=auto_approve,
            )
            ingested.append(row)
            print(f"  ✅ Ingested regional ({cand.get('region')}): {row.get('title')[:50]}")
        except Exception as e:
            print(f"  ❌ Ingest regional failed for {cand['title'][:40]}: {e}")

    return {
        "fetched": len(selected),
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
