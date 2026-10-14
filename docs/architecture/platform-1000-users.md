# Architecture and cost plan for 1,000 users

Review date: 14 October 2026. Target: growth from about 120 to 1,000 users. This is a capacity target, not proof of 1,000 concurrent sessions. No production infrastructure or billing settings were changed by this review.

## Keep the platform simple

Keep Firebase Hosting for the static learner app, Firebase Auth for identities, FastAPI on Render for learner APIs, and the existing separate Supabase environments. Keep the admin portal/API private and separate from learner request serving. Retain the current local admin setup until unattended ingestion is actually needed. Adding Redis, Kubernetes, another frontend host or several microservices now would add fixed cost and operating work without demonstrated demand.

```mermaid
flowchart LR
    U[Phone / desktop] --> H[Firebase Hosting CDN]
    U --> F[Firebase Auth]
    U --> A[Public FastAPI service]
    A --> C[Bounded process caches]
    A --> D[Supabase: content / attempts / subscriptions]
    A --> R[Verified retrieval]
    R --> G[AI generation on cache miss]
    O[Private admin portal] --> I[Admin API / ingestion]
    I --> N[Source selection / extraction / review]
    N --> D
```

Published database rows are the source of truth. Files on an API host are caches or temporary inputs, not durable publication storage. Article saves currently retain IDs and local reading metadata in the browser; they do not copy the whole article. Cross-device article bookmarks remain a separate feature: a user-ID/article-ID join table, with unique(user_id, article_id), indexes and authorization, rather than article duplication.

## Findings and changes in this pass

| Area | Observed issue | Change / remaining boundary |
|---|---|---|
| Learner feed | Each Current Affairs request reread articles and linked questions | 60-second process cache; identical misses coalesce into one load; up to 32 variants / 4 MiB. No stale database-failure or local-draft fallback. Filter values are bounded and date validation happens before the query. |
| Concurrency | Current Affairs used async endpoints for synchronous Supabase, PDF and model work | Those endpoints now use FastAPI's worker thread pool. Long jobs still occupy a thread; this is not a durable background queue. |
| Publication | Cached content could hide a new approval | Confirmed approval/deletion clears the same-process feed cache; ingestion routes clear it too. Different processes converge within 60 seconds. |
| Admin ownership | Public API startup scanned/reset processing admin jobs | Public startup skips admin job cleanup. Multiple admin workers still require durable job ownership/leases before horizontal scaling. |
| Startup | Importing the feed initialized an ingestion AI client | The ingestion model client is lazy; feed import no longer needs AI credentials. This does not completely separate all admin dependencies from the public image. |
| Mobile bandwidth | PWA installed every lazy page, library and asset upfront | Only icons/manifest are precached; visited hashed assets are cached on demand (100 entries, 30 days). An unvisited page is not promised offline availability. Navigation remains network-first; API/auth responses are not added to this cache. |
| AI work | A large explicit output override bypassed the configured cap; model decomposition could produce many searches | Output overrides respect CHATBOT_MAX_OUTPUT_TOKENS (default 8192, preserving the existing long answer ceiling); paid retrieval fan-out is limited to four unique queries per explainer miss by default. |
| AI reporting | Old fixed rates were treated as current prices; a cached response reused historical generation usage | Exact model pricing is configured in AI_MODEL_PRICING_JSON. Unconfigured cost is unknown, not zero. Cache hits report zero new generation usage. Reported generation output includes reasoning tokens when the provider supplies them. |
| Metrics memory | Every distinct unknown URL created another metrics bucket | Unknown paths share one bucket. Existing valid routes retain their route-template metrics. |

## Capacity assumptions, not traffic measurements

Baseline scenario: 1,000 registered users, 30% daily active, two sessions per active user, eight reads per session. This gives 300 daily active users and 144,000 read requests in a 30-day month. A scenario-wide 80% cache-hit assumption gives 28,800 uncached reads; it is not a measurement and one uncached API call may issue several database queries.

AI scenario: 20% of daily active users make three AI requests a day = 5,400 monthly AI requests. At a hypothetical 30% answer-cache hit rate, that leaves 3,780 misses. Assuming two generation calls per miss gives 7,560 model calls; broad-topic decomposition, verification, retries and ingestion must be counted separately if they exceed this multiplier. A shared feed cache helps overlapping readers; it does not reduce unique user attempt writes.

Practice writes also matter: if those 300 daily active users answer 20 questions per day, that is 180,000 new attempt events per month. At an illustrative 1 KiB per event, raw rows alone grow about 176 MiB/month, before indexes, JSON payloads and retained versions. Measure actual row/table/index sizes in Supabase; this is not a measured row size. Keep aggregate progress separately from raw events and define retention/export rules before a small database tier fills up. A thousand user profiles or article bookmark IDs are much smaller than repeated attempt records and indexed AI documents.

Use `python scripts/estimate-platform-cost.py` to change these assumptions. The default prints unknown rupee costs until verified rates are supplied. Example flags are `--input-inr-per-million RATE --output-inr-per-million RATE --fixed-inr-per-month HOSTING_TOTAL`; substitute billing-account prices, not example rates from an old comment.

Monthly cost = fixed hosting/database + generated token cost + retrieval/indexed-library cost + ingestion/embedding cost + storage/egress overages + taxes. The calculator's subtotal includes only explicitly supplied fixed cost and generation estimates. Gemini free-tier availability does not make Vertex/Search free. Provider budgets often alert rather than stop requests; an alert is not a hard application spend cap.

## Runtime configuration

- Public Render service: APP_ROLE=public. Start with one Uvicorn worker per small instance so caches are not duplicated. Worker count is a load-test outcome, not the number of users. The existing Docker command already defaults to one worker; `run_public.sh` should match it.
- Private local admin: APP_ROLE=admin, loopback binding, one process/reloader as currently used. Do not run ingestion on the learner service.
- CHATBOT_MAX_OUTPUT_TOKENS: optional hard generation ceiling; 8192 default preserves current long explainers. Try 4000 only after answer-quality review.
- AI_MAX_RETRIEVAL_QUERIES: four by default. This bounds search fan-out per miss, not simultaneous AI requests across users.
- Existing AI_RATE_LIMIT_PER_MINUTE / AI_RATE_LIMIT_PER_DAY remain process-local user limits. They are not durable across restarts or shared between replicas. A larger deployment needs atomic shared quotas before adding workers/replicas.
- AI_MODEL_PRICING_JSON maps exact returned model IDs to nonnegative input_inr_per_million and output_inr_per_million. Missing/invalid entries omit cost fields in response usage and count as unpriced in admin telemetry. Maintain current provider rates and any model-version aliases explicitly; no automatic external price lookup.
- This pass adds no secret, third-party service, database migration or dependency. Price settings contain rates, not credentials.

## Rollout and acceptance

Deploy frontend optimization to staging after tests and inspect its generated service worker. Backend changes are a coordinated release: ship response_cache.py and ai_engine/costs.py with the changed routes/pipeline/telemetry/main together, and restart the staging backend. No SQL is required for these changes. Test publishing then feed refresh within one minute, AI both engines, cache hits, PDF upload, and public health responsiveness while a separate admin ingestion runs. Keep the known working backend release available for rollback.

Before claiming the system serves 1,000 users, measure staging with synthetic read traffic and representative authenticated flows: 10, then 25, then 50 simultaneous readers for 10 minutes, gradually, without paid AI generation in a load test. Targets: cache-hit read p95 under 500 ms, uncached content reads p95 under 2 seconds, 5xx under 1%, no growing memory/connection queue. These are proposed acceptance thresholds, not observed production results. Real AI calls need a separately budgeted small smoke test and latency targets appropriate to the model.

Measure CPU/RAM, p50/p95/p99, requests per route, cache hit ratio, Supabase query time/egress, model/token/retrieval counts, and cost per active learner. Existing admin metrics and AI telemetry are per-process snapshots, not durable billing analytics. Authentication, subscription checks and exam/attempt writes must never share a public response cache.

## Next work, ordered by actual trigger

1. **Measure the bottleneck:** obtain current Render/Supabase/Google billing tiers, instance memory and representative usage. The main frontend entry is still about 1.1 MB uncompressed; inspect imports and loading coverage before changing manual chunk boundaries. No honest total monthly quote is possible from this checkout alone.
2. **Durable AI quotas and a global concurrency ceiling:** before more API replicas or wider AI access, use an atomic database usage/reservation ledger with expiry, authenticated user IDs and idempotency. Reconcile reservations against provider usage. Current local rate limits can reset or multiply with replicas; they are not sufficient as a spending guarantee.
3. **Durable ingestion jobs:** move beyond synchronous scraping only when automatic scheduling or long jobs require it. A jobs table + one worker with transactional claim/lease, attempts, backoff and dead-letter state is enough initially; use existing Postgres rather than buying a queue by default. Store original uploads in object storage; resumes and publication should be idempotent and admin-reviewed.
4. **Data performance:** the repo already has attempt/user/exam indexes and Current Affairs date/review indexes. Inspect EXPLAIN ANALYZE and real cardinality before adding more. Introduce cursor pagination/date archives when more than 200 published articles must be browsed; the existing feed ceiling is not a complete archive. Review raw attempt retention and aggregate progress without losing exam audit history.
5. **Duplicate ingestion prevention:** exact source URL lookup and vector dedup already exist, but concurrent admin imports need a database uniqueness/idempotency strategy after checking existing duplicates. Do not add a unique constraint blindly to a live table.
6. **Separate dependencies and ownership:** public startup still imports admin modules; the image installs OCR/extraction tooling and the broad Google SDK stack. Split public/admin requirement sets only after import-graph and image smoke tests; simply removing packages now breaks imports. Public metadata warm-up still materializes database summaries; designate one writer before replicating it.
7. **Recovery and observability:** verify backups and restoration, durable uploaded PDFs, least-privilege database access, billing alerts, failure/latency alerts and release health checks. Credentials and tier settings are external to this repository review. Two environments must stay isolated.
8. **Scale only after measurements:** add RAM/CPU when saturation appears; add shared cache or replicas when a single measured instance no longer meets targets. Shared quota/job ownership must precede replicas. No benefit is established for a Kubernetes/microservice migration at 1,000 registered users.

## Verification record

Record final test and browser results with the implementation commit. Unit and fixture traffic use inert/mock data. They validate behavior and bounds; they do not establish real Render capacity, production SQL plans, provider charges, backup recovery or authenticated device performance.

Validation completed: frontend type check, 419 frontend tests, learner and admin builds; 589 backend tests including new concurrency/cost tests. Chromium tested the built app on a local fixture hostname with external APIs mocked: only icon/manifest files were precached, ten visited bundles were cached after landing-page use, no API data entered those caches, and offline reload passed with no page errors. The previous build's Workbox manifest reported 143 entries / 17,782.15 KiB; the new precache contains only three files. This measures removal of automatic installation downloads, not a promise that normal page loads save the entire 17.4 MiB.

Deployment boundary: the verified backend baseline on remote staging differs from the current source's repaired ingestion pipeline. Ship the complete repaired backend and this optimization together; do not cherry-pick only its router into the older backend. The complete backend source has been integrated into staging together. Render deployment credentials/access are unavailable in this workspace, so source integration does not establish that Render deployed it. Frontend service-worker improvements are published through the existing Firebase staging workflow. Real backend capacity and actual provider spending remain unverified.
