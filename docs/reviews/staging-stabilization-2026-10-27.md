# Staging stabilization — 27 October 2026

## Scope

Preserve the restored public/mobile/desktop designs and the floating main-style AI capsule. Prepare fixes on `staging-redesign` and selectively integrate them into `staging`. This release changes no backend code, payment processing, memberships, database schema or production/main behaviour. Staging AI Chat/Explainer Mode is not promoted to main.

## Findings and fixes

| Finding | Repair |
| --- | --- |
| Caller cancellation could expire while `apiFetch` was still waiting for Supabase session lookup, leaving a loader unresolved. Cancelled local requests could also fall through to another address. | Race session lookup and transport against the caller's signal; stop immediately after cancellation and prevent local-address fallback. Late session resolution does not send a request. Requests without a caller signal retain their existing behaviour. |
| Progress's 15-second deadline began after token lookup. A stalled lookup could hold the per-account outbox lock indefinitely and prevent later retries. | Start one 15-second deadline before authentication, covering token retrieval, transport and acknowledgment. Preserve queued answers and stable attempt IDs; allow the next retry to run. Existing account checks and acknowledgment rules remain in force. |
| A slow backend start could outlast the catalog's first fetch and leave cached information without automatic recovery. | Keep cached information visible, retry catalog reads twice at eight-second intervals, stop automatic retries after the third failure, and surface a retry message. Retry again on reconnect or manual request. Clean up timers/listeners on unmount or account changes. |
| `/release.json` on staging returned the HTML fallback, making build identification unreliable. | Generate public staging release JSON in the deployment workflow with the exact frontend commit, build time and environment. It explicitly does not certify the backend release. |

Metadata deadlines also cover feed token lookup and JSON body consumption, so receiving response headers cannot prematurely disable their timeout.

The observed backend delay is not being described as repaired hosting: the first liveness/read requests timed out after 25 seconds, and later liveness responded in 0.4 seconds. Client recovery is improved; the Render service's startup/hosting settings still need an operator check if delays continue.

## Verification

- **468 frontend tests passed in 64 files**, including cancellation during auth, already-cancelled requests, no cancelled-address retries, late token resolution, stalled progress transport/body reads, account switches, stalled feed authentication/metadata bodies, bounded catalog retries, manual recovery, reconnect and cleanup.
- **608 backend tests passed; 11 transaction tests skipped** because this run had no disposable PostgreSQL test service. Existing backend fixtures used inert credentials and mocks. No live payment/provider test or migration was run.
- Type check, learner build and admin build passed. Workflow YAML parsed and its release-generation JavaScript was executed separately; output was valid JSON with the expected staging environment and commit.
- **12 hosted public-browser cases:** `/`, `/pricing`, `/exams`, `/current-affairs`, `/study-material`, `/legal` at 393px and 1440px. No uncaught page errors, failed app requests or horizontal overflow. Protected routes showed the signed-out landing as expected. The observed learner API hostname was staging, with no production API request detected.
- The browser runner uses an environment proxy certificate that Chromium does not trust directly. Public requests were fulfilled through a TLS-verified Playwright request transport using the system CA bundle; certificate verification was not disabled. Service workers were blocked in this UI test harness. This does **not** certify installed PWA updates/offline behaviour or real-device TLS.
- Live staging HTTP: website, `/livez`, `/health`, `/readyz`, `/meta/catalog`, and published Current Affairs returned 200 after startup. Database readiness returned 11,054 question rows; the scoped public catalog reported 10,334 questions across six commissions. Current Affairs GET/preflight allowed the staging website origin.

## Remaining verification/content work

- Real Google sign-in, authenticated practice/save/reload, cross-device bookmarks, full exam-session persistence, private admin uploads and installed-device recovery need a staging account/device smoke check. Public browser checks and mocked tests do not prove these integrations.
- The latest published Current Affairs item observed was **14 October 2026**. Fresh daily content requires an upload/scrape/review/publication run; this stabilization does not generate or publish news.
- Frontend publication is confirmed separately after push. No Render backend deployment is needed for these frontend fixes, and its deployed commit is not inferred from a successful health response.
