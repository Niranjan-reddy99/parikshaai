# Keep verified preview briefings available during feed failures

The user saw the unavailable-feed screen and the earlier banner layout on the
redesign URL. The screenshot establishes a failed request in that browser and
an older rendered UI; it does not establish the underlying network failure.

Read-only staging checks on 12 October: /livez and /readyz returned 200;
/current-affairs?limit=40 returned 200 with zero items and the expected CORS
header for the redesign origin. The latest frontend publication record pointed
to the editorial-layout commit. The hosted preview origin and GitHub Actions
API cannot be fetched directly from this environment (proxy CONNECT 403).
An already-open older app tab/cache is a plausible UI-version explanation,
not a proven browser diagnosis. No auth/bookmark storage is cleared.

The actual frontend availability gap was confirmed: the bundled sourced edition
was previously loaded only after a successful API response, so any timeout,
network error or HTTP failure hid available verified preview content.

Explicit preview builds now load their dated, source-attributed snapshot before
the API completes. A failed API retains those records and shows a connection
notice with retry; a successful request prefers published records and removes
the notice. A currently open preview briefing follows a published replacement
with the same source URL. A requested date outside the snapshot is never filled
with unrelated records. Builds without the flag preserve honest empty/error
states. A failed snapshot import does not block the ordinary API request.

Validation: type checking, 371 frontend tests across 43 files and student build
passed. Three added regressions cover HTTP failure/retry, a pending API with
immediate readable content, and no wrong-date substitution. Existing production
error and source-deduplication tests remain. Mocked browser tests at
320/390/768/1024/1440px simulate a 503 and verify five attributed records, a
connection notice, source disclosure, direct quizzes and feedback, shorts, reader
return position and both themes without horizontal overflow.

Scope: staging-redesign preview. No database publication, newly scraped news,
daily ingestion, provider changes or production deployment. The five sourced
stories remain the 11 October 2026 edition. Publish this source, verify its SHA
in preview metadata, and give a versioned edition link. If the older layout
persists, a hard refresh is appropriate; do not delete site data or auth sessions.
Rollback by reverting this source commit and republishing the redesign preview.
