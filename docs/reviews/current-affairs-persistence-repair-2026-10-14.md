# Current affairs scrape / review / publish repair

## Confirmed failures

The supplied Mac logs show PIB fetching ten releases, successful Vertex requests, then a malformed relevance response aborting the batch. A preceding insert failed with PGRST204: the staging table has no highlights column. The implementation also supplied non-UUID ca-* IDs to a UUID primary key and swallowed insert/update/delete errors, so admin success messages described local-cache operations as publication.

## Repair

AI relevance, tagging, summary, and question-link responses use explicit typed schemas. Invalid JSON is retried once, then reported as a failed article. The remainder of a scrape batch continues. Summary failures no longer manufacture generic facts or quiz answers. Failed question-link verification yields no unverified links. Provider/model configuration is retained.

New articles use UUIDs. A save requires an insert response from the database before the cache is mirrored. Existing database IDs are unchanged. Database readiness is checked before spending AI calls. The additive migration backend/migrations/20261014_current_affairs_briefing_fields.sql supplies highlights, trap_warning, static_gk_link, prelims_pointers, and micro_quiz. No existing data is dropped or rekeyed. The database created_at timestamp records insert time separately from source published_date.

The public feed and published admin list use the database as the authority, with explicit failures on unavailable reads rather than local drafts masquerading as published articles. An empty table does not resurrect cached entries. Admin status counters come from database records. Legacy non-UUID cache drafts remain visible as local-only; their approval is blocked with a recovery message. Re-scraping their source is not blocked by a local cache match, and generates a new UUID database draft after the migration. Their local rejection does not send an invalid UUID to Supabase. Their old ca-* IDs were never valid database IDs; no existing database bookmarks are rewritten.

Approve/reject operations require confirmed database changes. Batch responses report confirmed counts and individual failures; the UI refreshes pending records and reports actual partial results. The scrape UI reads ingested_count (the old ingested.length field did not exist), reports failed counts and the first failure, and distinguishes local-only drafts.

## Apply to the Mac's staging checkout

The previous source-date fix 25f46e1 must already be applied. Stop the backend reloader, fetch staging-redesign, and cherry-pick the repair commit. Do not reset or discard the user's dirty working tree. This repair does not change their locally modified config.py, main.py, environment files, or the runtime cache.

In the Supabase SQL editor for project ozjmwotmmkaaervuyqry, run backend/migrations/20261014_current_affairs_briefing_fields.sql. It is additive and repeatable. No cloud database access was available to apply or verify it from this workspace. Restart the local backend using the existing dotenv staging command and refresh/restart the admin dev server as needed. Test a small scrape, inspect one saved UUID draft's source/date/content, approve it, and verify it on the deployed staging feed. The hosted backend must receive this code too before hosted read/write status behavior matches the local admin API.

## Verification and limits

568 backend tests passed with inert service credentials, including a stateful simulated save -> review -> publish -> public-feed test and malformed JSON retry, partial scrape, missing-schema preflight, failed/empty inserts, failed approval, partial batches, UUID compatibility, and legacy-cache boundaries. Frontend typechecking and admin production build passed. Real Vertex structured-output requests, SQL execution, staging publication, and cross-device bookmarks are not claimed as verified.

## Rollback

Pause ingestion if live verification fails. Retain the additive columns and existing rows; no reverse migration is needed. Revert this repair commit on the testing branch only if necessary, recognizing that the prior version misreported local saves as publication. Do not drop the new columns or convert existing IDs. No subscription, exam-attempt, or exam-result tables are changed.
