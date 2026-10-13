# Current Affairs: publishing, storage and saving flow

12 October 2026. Repository investigation on staging-redesign; frontend preview changes only. No scraper execution, AI-generation job, database migration or production write was performed.

## What the preview banner means

The preview supplies five verified PIB briefings from `src/views/data/pib-edition-2026-10-11.json`. They are a dated edition built into the preview frontend. They are not evidence that daily scraping is running. The source notes now appear below the articles, while the date and publisher remain visible near the news.

## Current implementation versus the complete service

| Area | Present behavior | Required daily-service behavior |
| --- | --- | --- |
| Article storage | Published rows can come from `current_affairs_items`; the preview also supplies its dated JSON edition. | One canonical server record per briefing, with stable ID, source URL, actual publication date, reviewed summary, exam tags and validated quiz. |
| Bookmark | Browser localStorage stores article IDs only. The same browser can reopen loaded saved articles; no article text is copied into the bookmark store. | Authenticated bookmark row containing canonical user ID, article ID and save time; unique `(user_id, article_id)`. |
| Saved collection | Filters currently loaded articles. Stored IDs outside those editions cannot be resolved by the current frontend API. | A paginated saved-articles endpoint resolves stored IDs regardless of which edition is currently loaded. |
| Cross-device use | Bookmarks do not sync; clearing browser storage loses them. Existing article saved/read stores are not account-scoped. | Each signed-in user's cloud collection is available on their devices, with ownership derived from the verified token. |
| Scraping | Scripts and admin review routes exist. No current-affairs cron job was found in the checked GitHub workflows. | Scheduled ingestion into a durable review queue, job status, failures/retries and an editorial approval step. |
| Durability | Ingestion catches a database insertion error and still writes/returns a local JSON cache. | Database persistence must be confirmed before an item is treated as durable; a cache is an additional recovery copy. |

A bookmark does not need a complete article copy for every user. If 1,000 users save one briefing, keep one briefing record and 1,000 small references. Actual database usage includes row/index overhead; images or PDFs, when genuinely needed, belong in object storage/CDN rather than repeated bookmark payloads.

## Recommended publishing flow

1. Read accessible publisher feeds: start with official sources such as PIB/PRS and the public feeds of The Hindu and Indian Express, respecting each publisher's access terms. Retain source URL, publisher and source publication timestamp. A feed response alone does not prove full-article access.
2. Fetch permitted source text and identify the actual publication date in IST. Reject or hold unknown dates for review rather than assigning today's date. Deduplicate by canonical source URL and group reports about the same event.
3. Produce a short ParikshaGPT briefing in original wording. Include why the development matters to the syllabus, verified facts, subject/GS/exam tags, and an MCQ only when its question, answer and explanation can be verified against the source. AI output is a draft.
4. Store the draft durably with `needs_review=true` and `is_active=false`. An editor checks facts, dates, source attribution, relevance and the quiz answer before approval. Preserve existing PYQ access restrictions when linking related questions.
5. Publish approved records. The app retrieves available editions and paginated briefing rows, then loads the selected article by ID. Its list should make headline, exam relevance, source, date and Save immediately understandable.
6. The learner reads a brief or shorts, opens the full briefing, saves it, and practises its verified MCQ. Reading and practice indicators represent actual activity, never inferred mastery.

Publisher originals remain at their source links. The shared database record contains our briefing; it does not require redistributing a publisher's complete article to every learner.

## Recommended bookmark flow

- Save sends the article ID to an authenticated article-bookmark endpoint. The server derives the user identity; a request cannot choose another user's ID.
- Validate that the requested article is published and available. A unique user/article constraint makes repeated Save clicks idempotent.
- Show Saving, then Saved only after durable confirmation. A failed write must retain a retry action and accurately label any temporary local copy.
- Saved retrieves the user's paginated collection with lightweight article metadata. Opening a saved item resolves the canonical article by ID, including an older edition.
- Unsave deletes the reference, leaving the shared article and other users' bookmarks intact. A correction updates the article/version without silently retargeting bookmarks to another story. Withdrawn articles need a clear unavailable state.
- The existing `/user/bookmark` API is for question bookmarks (`question_id`) and has question-plan limits. Do not put article IDs into that question endpoint/table or silently change subscription rules.

Required API shape: an edition/count index, stable-cursor article listing and an article-by-ID route; separate authenticated list/create/delete article-bookmark routes. Verify the deployed database schema and canonical auth identity mapping before drafting/applying the final migration. Preview-only article IDs must not be inserted into a production bookmark table.

## Confirmed issues and evidence

- `backend/current_affairs_ingest.py:103` and `:346` hardcode `2026-09-17`; that date is then passed to ingestion. The admin Scrape today route calls this implementation (`backend/routers/current_affairs.py:333`). Fix the source date extraction before activating that job.
- `backend/scripts/scrape_yesterday_ca.py` provides a multi-source RSS registry and date parsing. It is a useful starting point, but existence of a script does not establish a running scheduler.
- `backend/current_affairs_pipeline.py:491` holds items for review by default; `:501` inserts into Supabase, while `:504` catches database failures and `:507` writes local cache. Verify durable persistence and alert on failures before automating the job.
- `backend/routers/current_affairs.py:61` lists approved active content, capped by limit, and returns the returned-item count. There is no article-by-ID / account-saved collection in that router. Its question enrichment must be reviewed for access parity before scaling related-PYQ use.
- The checked current-affairs migration does not define several rich fields used by the pipeline/list route (`micro_quiz`, `prelims_pointers`, `highlights`, `trap_warning`, `static_gk_link`). The deployed schema may have manual additions; this is a schema-verification requirement, not a confirmed claim that the live database lacks them.
- Read-only public RSS probes during this investigation: The Hindu HTTP 200 / 60 entries with publication dates; Indian Express HTTP 200 / 200 dated entries. PIB RSS failed with a cloud proxy tunnel 403. No articles were ingested, no AI job was called and no publisher restriction was bypassed.

## Changes delivered in this preview

One meaningful date display, a visible Saved control, compact List/Shorts controls, no redundant single-source filtering, and source notes below the news. The full reader now includes Save/Saved. When only one edition is loaded, a real reading summary replaces the inactive monthly calendar; multiple loaded editions retain date navigation. The saved collection explicitly warns when stored IDs cannot be resolved within loaded editions.

The reader → Save → Saved collection → reopen flow is tested with browser-local IDs. This UI work does not implement cloud bookmark synchronization or activate daily publishing.

## Next implementation order

1. Verify the staging schema and repair source publication dates and durable ingestion status.
2. Add canonical article lookup, available-edition index and account-owned bookmarks; test isolation, retry and historical article retrieval.
3. Enable a monitored scheduled draft-ingestion job in staging, with editorial approval; verify publisher/source access there.
4. Test at least three editions, bookmark them on one device and retrieve them on another; verify duplicate prevention, corrections, unavailable articles and existing paid PYQ rules.
5. Promote the publishing/bookmark service after staging verification. Production remains outside the current frontend-preview scope.

## Verification of this frontend change

TypeScript, all 378 frontend tests in 45 files, and the student/SEO build passed. Focused tests verify reader Save stores only IDs, the visible Saved collection resolves the loaded saved article, explicitly marked read status survives remount, quiz attempts remain scoped to user IDs, and a single edition does not show an inactive calendar. Mocked Chromium checks passed at 320, 390, 768, 1024 and 1440 widths in light/dark, including search, saving, reader, practice and shorts without horizontal overflow. No live user account or production database was used.
