# Current affairs publication-date repair

The PIB and regional ingesters assigned 2026-09-17 to every new article, ignoring source dates. Status counters and undated document uploads used the same constant.

New ingestion reads source publication metadata (RSS pubDate, HTML publication metadata, JSON-LD datePublished, or PIB Posted On). Date-times are converted to Asia/Kolkata. Undated articles are skipped rather than relabelled as today's news. Scraping still reads the latest source feed, which may contain releases from earlier days. Document uploads require an explicit valid publication date. Today's counters use India's current calendar day.

Prewritten Gazette candidates have been removed from live regional ingestion. An explicit Gazette scrape now returns an error directing the admin to upload a verified document. Live regional feeds remain supported.

No database migration, credential changes, or automatic record repair is performed. Existing article IDs and bookmarks stay unchanged. Repairing a publication date does not rewrite an ID containing the old date.

## Existing PIB records

From backend, with the existing staging environment loaded:

```bash
python -m dotenv -f ../.env.staging.local run -- env SUPABASE_URL=https://ozjmwotmmkaaervuyqry.supabase.co python repair_current_affairs_dates.py
```

This previews verified source-date changes for up to 1,000 database records carrying the suspect September 17 date. It does not rewrite legitimately dated September 17 releases, undated sources, non-PIB records, or records absent from the database. Review the output before repeating with `--apply`. Apply is restricted to the known staging database; it changes only published_date, guards against concurrently changed dates, preserves IDs, and synchronizes the matching local cache after confirmed database updates, saving a backup first. Cache-only and regional records require separate source verification. No live repair has been executed from the cloud workspace.

## Validation

Backend suite: 550 passed with inert test credentials. New coverage exercises source date extraction, RSS publication dates, India timezone handling, skipping undated items, preserving pending review, read-only repair preview, and refusing repair writes outside staging. Live scraping, AI generation, and staging data repair require verification on the local admin server.
