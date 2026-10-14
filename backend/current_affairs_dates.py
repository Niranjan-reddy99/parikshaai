"""Source publication dates; never substitute the scraping date for a news date."""
import json
import re
from datetime import datetime
from email.utils import parsedate_to_datetime
from zoneinfo import ZoneInfo

INDIA = ZoneInfo("Asia/Kolkata")


def today_in_india():
    return datetime.now(INDIA).date().isoformat()


def parse_publication_date(value):
    if not isinstance(value, str):
        return None
    value = value.strip()
    if not value:
        return None
    try:
        dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        try:
            dt = parsedate_to_datetime(value)
        except (ValueError, TypeError):
            dt = None
    if dt is not None:
        if dt.tzinfo:
            dt = dt.astimezone(INDIA)
        return dt.date().isoformat()
    for fmt in ("%d %b %Y", "%d %B %Y", "%d/%m/%Y"):
        try:
            return datetime.strptime(value, fmt).date().isoformat()
        except ValueError:
            pass
    return None


def publication_date_from_html(html):
    from bs4 import BeautifulSoup
    soup = BeautifulSoup(html, "html.parser")
    for attrs in ({"property": "article:published_time"}, {"name": "datePublished"},
                  {"itemprop": "datePublished"}, {"name": "publish-date"}):
        tag = soup.find("meta", attrs=attrs)
        if tag:
            date = parse_publication_date(tag.get("content"))
            if date:
                return date
    def from_json(node):
        if isinstance(node, dict):
            date = parse_publication_date(node.get("datePublished"))
            if date:
                return date
            for child in node.values():
                date = from_json(child)
                if date:
                    return date
        elif isinstance(node, list):
            for child in node:
                date = from_json(child)
                if date:
                    return date
        return None
    for tag in soup.find_all("script", type="application/ld+json"):
        try:
            date = from_json(json.loads(tag.string or tag.get_text()))
            if date:
                return date
        except (ValueError, TypeError):
            pass
    tag = soup.find("time", attrs={"itemprop": "datePublished"})
    if tag:
        date = parse_publication_date(tag.get("datetime") or tag.get_text())
        if date:
            return date
    text = soup.get_text(" ", strip=True)
    match = re.search(r"(?:Posted On|प्रविष्टि तिथि)\s*:?\s*(\d{1,2}\s+[A-Za-z]+\s+\d{4})", text, re.I)
    return parse_publication_date(match.group(1)) if match else None
