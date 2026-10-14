"""Preview source-verified PIB date repairs; use --apply to write to staging."""
import argparse
import json
import os
from pathlib import Path
from urllib.parse import urlparse

from config import supabase
from current_affairs_ingest import fetch_article_details


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--apply', action='store_true')
    args = parser.parse_args()
    if args.apply and urlparse(os.getenv('SUPABASE_URL', '')).hostname != 'ozjmwotmmkaaervuyqry.supabase.co':
        parser.error('Date repair writes are restricted to the staging database.')
    rows = supabase.table('current_affairs_items').select('id,source_url,published_date').eq('published_date', '2026-09-17').limit(1000).execute().data or []
    verified = {}
    for row in rows:
        url = row.get('source_url') or ''
        host = urlparse(url).hostname or ''
        if not (host == 'pib.gov.in' or host.endswith('.pib.gov.in')):
            continue
        try:
            _, date = fetch_article_details(url)
            if not date or date == row['published_date']:
                continue
            print(f"{row['id']}: {row['published_date']} -> {date}")
            if args.apply:
                result = supabase.table('current_affairs_items').update({'published_date': date}).eq('id', row['id']).eq('published_date', row['published_date']).execute()
                if result.data:
                    verified[row['id']] = date
        except Exception as exc:
            print(f"Skipped {row['id']}: {type(exc).__name__}")
    cache = Path(__file__).parent / 'cache/current_affairs_items.json'
    if args.apply and verified and cache.exists():
        original = cache.read_text()
        items = json.loads(original)
        for item in items:
            if item.get('id') in verified:
                item['published_date'] = verified[item['id']]
        from datetime import datetime, timezone
        backup = cache.with_name(f"current_affairs_items.date-backup-{datetime.now(timezone.utc).strftime('%Y%m%d%H%M%S%f')}.json")
        backup.write_text(original)
        temporary = cache.with_suffix('.json.tmp')
        temporary.write_text(json.dumps(items, indent=2, ensure_ascii=False))
        temporary.replace(cache)
    print(f"Updated {len(verified)} database records." if args.apply else 'Preview only. No records changed. Use --apply after reviewing.')


if __name__ == '__main__':
    main()
