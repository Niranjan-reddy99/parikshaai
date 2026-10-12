# staging-redesign review and stabilization — 11 October 2026

## Scope and branch contract

Work is confined to `staging-redesign`, originally created from `staging` at
`b419f86688d43df25867bb7b9e3882056ccf6044`. Production `main` and live `staging`
were not merged into, pushed to, or deployed. No database migration, live charge,
notification broadcast, activation email, or paid AI generation was performed.
The newer onboarding and its preview publisher on `design/animated-onboarding`
are separate work; they are not silently merged into this stabilization branch.

This is a feature-oriented source review and local regression pass, not proof
that every production integration works. External providers are mocked in the
unit/integration suites; the browser checks exercise the public learner UI.

## Verified fixes

| Finding | Change and regression evidence |
|---|---|
| Local browsers with the Capacitor web bridge defaulted to production API | Require the actual native-runtime check; regression covers web and native cases. |
| Staging hosts without a build-time API URL defaulted to production | Staging web.app, firebaseapp.com, and staging preview hosts default to the documented staging backend. Explicit runtime/build settings still take precedence. |
| Failed Razorpay script load permanently cached a rejected promise | Remove the failed script and clear the loading promise so the next checkout can retry. |
| Cached Firebase/Supabase identities could outlive their JWT expiration | Firebase cache checks claim expiry; Supabase cache deadline is capped by expiry and requires `exp` and `sub`. |
| Payment verification accepted an order without a recorded owner | Missing/mismatched ownership fails closed before subscription activation. Unknown/zero order amounts also fail amount validation. |
| Replayed paid verification/webhooks could renew an old subscription | Only a local paid audit record marks activation as processed. Repeated requests do not activate again, including when the subscription has expired. A captured gateway order alone is not treated as local activation. |
| Retried attempts for migrated Supabase users used a different identity in lookup and insert | Lookup uses the same resolved Firebase identity as persistence. |
| Unrepresentable exam-session timestamps produced an internal error | Validate epoch milliseconds before timestamp conversion; invalid requests return 422. |
| Valid JSON containing null/arrays/primitives crashed bookmark actions | Reject those storage shapes and recover to an empty map. |
| Duplicate startup handler and invalid thread-pool settings could disrupt startup | Register the handler once and retain defaults for invalid/non-positive settings. |
| Unit tests inherited real service credentials | Bootstrap inert credentials explicitly; per-test mocks/overrides remain supported. |
| Frozen npm installs failed due to incomplete lock metadata | Repair lock metadata and verify actual `npm ci`; no previously locked package version changed. |
| New branch did not receive CI checks | Add staging-redesign to CI, use Node 22 and npm ci, and check both student and admin builds. Deployment workflows remain scoped to main/staging. |
| Referral rewards were advertised without a working redemption flow | Clearly disclose preview status and remove discount promises from share text. No reward or discount is granted by this UI. |
| Existing answer visibility regression depended on live subscription helpers | Provide free-paper/subscription fixtures and separately verify that premium answers remain excluded for free users. |

## Feature coverage

| Feature surface | Evidence reviewed/run | What remains unverified |
|---|---|---|
| Landing, exam pages, pricing, legal pages and SEO | Public view/navigation code, SEO build, actual browser sample and illustrations | Hosted redirects and SEO crawl behavior after deployment |
| Animation, mobile navigation and theme | Browser: scene transitions, pause, offscreen pause, reduced motion, mobile navigation, dark theme, viewport widths 320/390/768/1024/1440; no uncaught page errors | Actual low-end Android hardware performance |
| Google/Supabase login, session refresh, logout and legacy Firebase identity | AuthContext, JWT helpers, auth/admin tests, token-expiry regressions | Real Google OAuth, staging redirect allowlist and user migration records |
| User onboarding and installed-app welcome | Existing web/native components and App first-login/version wiring reviewed | New illustrated onboarding remains on the separate earlier feature branch; live first-login walkthrough not run |
| Catalog, commissions, exam detail, papers, search and filters | Public/meta-cache tests; frontend browse/exam-detail tests; backend publication/gating helpers | Real staging catalog contents and all commissions against the database |
| Practice, topic/pattern practice and question modal | Frontend interaction/utility tests, preparation/question-answer tests, public practice routes | Authenticated browser practice against staging data |
| Timed mocks, submit, results and question review | Mock/Results/ResultsQuestionReviewPage tests; session save/list/detail tests; bulk-attempt tests | Real offline recovery and saved mock round trip with a staging account |
| Answers, explanations, deleted/multiple accepted answers and reporting | QuestionAnswers/StructuredExplanation tests; public reveal/batch/flag tests | Real cached explanation coverage and admin flag triage |
| Saved attempts and attempt retry | Exam-session ownership/idempotency tests; migrated-identity retry regression | Migration constraints on the deployed staging schema |
| Bookmarks | Frontend limits/storage tests and backend bookmark routes in engagement suite | Cross-device reconciliation with a real account |
| Dashboard, stats, weakness reports, daily focus, streaks, XP and spaced revision | Preparation/stats tests, engagement stats/weakness/SRS tests; source wiring reviewed | Longitudinal correctness against real migrated attempt history |
| Leaderboard and badges | Leaderboard filtering/name/streak backend tests; local badge derivation reviewed | Real multi-user ranking, anti-abuse behavior and badge persistence |
| Profile | Profile sync/read backend tests; Supabase/Firebase mapping review | Real avatar/email changes and cross-provider account linking |
| Razorpay orders, verification, webhook and premium gating | Payment/subscription tests with provider/DB mocks; owner, amount and replay regressions | Real test-mode purchase; atomic activation/audit transaction; refund handling |
| Android premium/payment | Native view sends users to the website for Razorpay; source reviewed | Actual device purchase return path; no implemented Google Play verification endpoint. The separate Play billing helper is not a completed purchase integration. |
| Referral sharing/rewards | Source review and explicit availability regression | Signup attribution, redemption, reward accounting and coupon processing are not wired. UI is now labelled as a preview. |
| Current affairs, linked PYQs and micro-quizzes | Source review; new DB feed, outage fallback, filter/limit and admin-auth tests | Live ingestion, PDF parsing, scraping sources and publishing against staging |
| AI tutor/copilot and retrieval | AI layer, security, grounding, evidence, cache and query-decomposition tests | Vertex/Discovery Engine credentials, live retrieval and answer-quality evaluation |
| Notifications | Register/unregister/admin broadcast tests and foreground/PWA source review | Real FCM permission, delivery and invalid-device token cleanup |
| Admin ingestion, jobs, editing, taxonomy, publishing, repair and pattern-book tools | Admin router/helper tests and admin frontend build; all 79 registered admin routes require verify_admin | A real PDF through OCR/Vertex → database → publication → learner visibility; actual migrations/RLS/storage permissions |
| Backend assembly, health and startup | No duplicate-route tests, all-admin guard regression, Uvicorn stalled-cleanup regression, health/livez tests | Render cold starts/load and database-dependent readiness in deployed staging |
| PWA, service worker, Capacitor and app navigation | Platform tests, service worker/build config and App history/chunk recovery source review | Installed-app upgrades, offline caches and native plugin/device smoke test |

## Validation

- Actual clean dependency installation: `npm ci --no-audit --no-fund` passed.
- `npm run lint` passed.
- `npm test`: 318 passed across 32 test files.
- `python -m pytest -q` in backend: 528 passed.
- `npm run build` and `npm run build:admin` passed.
- Landing-page browser checks passed, including five viewport widths, reduced
  motion, dark mode, interactions, mobile navigation and no uncaught page errors.
- Backend startup test launches real Uvicorn with a deliberately stalled mock
  database and checks that `/livez` is reachable.
- Python tests ran on the available Python 3.12 environment; GitHub CI is
  configured for Python 3.13 and was not claimed as executed remotely.
- Build warnings remain for large client chunks. Tests produce known dependency
  deprecation warnings and jsdom canvas warnings; these are not suppressed.

## Remaining release limitations

1. **Payment activation is not transactional.** Sequential replay is now guarded,
   but subscription activation and the paid audit update remain separate writes.
   Concurrent callbacks, or an audit-write failure after activation, need a
   database transaction/unique fulfillment record. Existing behavior still allows
   premium activation to succeed if the audit update fails. Do not describe this
   as exactly-once financial fulfillment.
2. **Environment selection is still configuration-dependent.** API hostname
   fallback is safer, but an explicit incorrect VITE_API_URL wins. Supabase is
   selected by VITE_SUPABASE_URL and its matching public key; Git branch names do
   not select credentials. No Supabase project values were guessed or replaced.
3. **Referral rewards and Google Play verification are incomplete features.**
   They require actual backend/product integration, not more UI polish.
4. **Current-affairs fallback may show cached/sample content.** Source freshness
   and the authenticity of live news/PYQ linking require staging data checks.
5. **External end-to-end checks remain outstanding.** Real staging OAuth,
   payment provider, AI retrieval, email/FCM, ingestion and Android device flows
   were not executed. Missing provider setup is not treated as a passing test.
6. **Performance was not load-tested.** Some async public routes execute the
   synchronous Supabase client on the event loop, and several server caches/rate
   limits are process-local. Multi-worker behavior and Render resource limits
   need a measured staging load test before production release.

The branch has a passing local regression baseline after verified fixes. It is
not being declared production-release-ready for every external integration.
