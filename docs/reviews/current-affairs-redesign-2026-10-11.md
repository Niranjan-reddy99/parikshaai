# Current affairs redesign

Branch: `staging-redesign`; production and the existing staging live hosting
release are unchanged. This is a frontend redesign with no database writes,
ingestion changes or changes to subscription/scoring rules.

The page now has a briefing masthead, one search/filter panel, publication-date
editions, featured/list cards, a device-local saved reading list and a focused
reader. Published prelims/mains context and valid supplied quizzes appear in
separate reader sections. Linked-PYQ actions use the existing practice flow.
Only available links and content are displayed. Print exports the visible reader
section. Shared links identify the article and its publication date.

Removed fixed September 2026 dates, dummy streaks, publication-as-mastery labels,
silent sample-news fallback and invented questions, relevance and answer content.
Feed failures have a retry action; an empty feed has a real empty state. Filters
and counts describe the latest 40 loaded records, not the entire archive.
Saved articles persist on the current device; they are not account-synced and
the saved view filters the loaded editions.

Read-only staging verification: `GET /current-affairs?limit=40` returned an
empty `items` list on 2026-10-11. Consequently the deployed page will show the
empty state until the backend returns published records. QA articles and quiz
content are fixtures used only by local tests, not deployed feed content.

Validation: 333 frontend tests, TypeScript check and student build passed.
Local browser checks at 320/390/768/1024/1440px covered light/dark feed layouts,
reader overflow, full-date edition selection, quiz feedback, linked-PYQ callback
payloads and reader/opening-button focus. These use mocked integrations and do
not establish live OAuth, paid-question access or publishing-pipeline behavior.

Rollback: revert this frontend source commit on `staging-redesign` and rebuild
the isolated preview. No data migration or database rollback is required.
