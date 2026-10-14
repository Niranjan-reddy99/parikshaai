# Main audit safety fixes — 14 October 2026

Prepared on staging-redesign for staging validation and a future selective production promotion. The live main branch and live paid membership/payment rows were not changed. No real charges, refunds, membership edits or production migration were performed. Payments remain optional in staging; the user does not need to configure them to test current affairs or progress.

## What this repair changes

| Before | Now |
|---|---|
| Checking an expired subscription wrote free/expired to its database row; a concurrent renewal could be overwritten. | Membership reads calculate expiry without writing. Existing paid records and legacy plan names stay intact. |
| Failed membership reads returned free and cached that false result. | A retryable 503 reports that membership could not be checked. It does not downgrade the account or cache false-free status. Frontend retains a valid same-account premium hint; protected requests still need server verification. |
| A new shorter purchase could replace a later paid expiry with an earlier one. | The transaction preserves the later of the existing expiry and the normal new purchase expiry. It does not invent automatic renewal or stack durations. Existing unlimited membership is preserved and requires manual reconciliation rather than conversion to a finite term. |
| A delayed old response could overwrite a newer premium refresh or another account's state. | Owner and request sequence guards discard stale responses. Each membership refresh reads the database, bypassing worker cache; ordinary questions retain bounded caching. Payment invalidation evicts both known Supabase and legacy Firebase identity caches, and an in-flight old read cannot refill them. |
| An unresolved new-login/legacy-account mapping could attach a purchase to a guessed ID. | Checkout and verification now require a resolved Supabase account identity. An unavailable lookup pauses before creating an order rather than separating a customer's payment from historical premium. |
| A confirmation failure displayed Verification failed and offered another purchase. | Desktop and mobile web retain a per-account receipt and offer Retry payment confirmation. That button verifies the original payment; it never creates another order. Confirmation succeeds only with a server activation result. Old expired receipts are acknowledged without claiming active premium or blocking a genuine renewal. |
| Question reports trusted the body's user ID and automatically hid content after three reports. | The authenticated identity owns the report. Counts and admin reports remain, while content publication flags are left unchanged. Blocking report queries run in FastAPI's thread pool. |
| Main's production frontend workflow could deploy independently of failed tests and used Node20/npm install/unpinned Firebase tooling. | The prepared production workflow requires the reusable frontend/backend CI jobs at the same revision, uses Node22/npm ci and pins Firebase tooling. It has not run on main. |

The earlier atomic payment repair still verifies signature, account ownership, server plan/price, captured provider state and INR currency. Database activation and payment audit commit together. Concurrent notifications activate once; replay does not grant again; failed notification updates exclude already-paid orders. Missing migration/database failure refuses false activation and asks to retry the same payment. This repair adds customer-preservation tests rather than deleting existing memberships.

## Local verification

- Full backend suite: 619 passed, including real transactions against a disposable local PostgreSQL database. Tests cover 20 simultaneous notifications, existing legacy paid rows, migration repeatability without modifying existing subscription/payment data, rollback on failed renewal audit, shorter-plan expiry preservation, unlimited-member preservation, expired replay, wrong payment reuse, denied user-role execution, captured-payment checks, identity cache invalidation and unavailable membership reads.
- Frontend: 445 passed, including desktop/mobile confirmation recovery, avoiding duplicate purchases, account switching, old-response races and expired-receipt recovery. Type check, learner build and admin build passed.
- Fresh frozen npm installation succeeded in /tmp with its own writable npm cache. Workflow YAML parsed; deployment depends on the shared CI workflow. CI's Node22/Python3.13/PostgreSQL16 execution and actual live payment callbacks remain to be verified remotely; local Python is 3.12.
- Main remains at the inspected production commit. No live payment credentials or database contents were printed, no live SQL executed and no production deployment started.

## Main audit status

Already implemented in the staging/redesign source, but not promoted to main: authenticated AI/search, admin-only diagnostics, environment isolation, declared retrieval dependencies, public startup/job protection, bounded AI output/search/cost accounting, corrected bulk-attempt retry key and durable per-account attempt retry queue. This repair prepares the remaining payment/membership and production release-gate protections.

Still separate work: cross-device question/article bookmarks; durable shared AI spending reservations; full exam-session snapshot retry and authoritative ranking scores; a common India activity-day policy; durable PDF storage and leased ingestion jobs; date archive access beyond the 200-row news feed; production backup/restore exercise; measured concurrency/load and invoice review. These are not claimed complete by this safety repair.

## Release boundaries

The staging frontend can publish the prepared recovery UI. Backend behavior requires a Render deployment; this environment has no usable Render deployment or production SQL execution access.

No payment migration is needed for nonpayment staging features. Before actual payment processing is enabled in any environment, the compatible service-role-only activation function must be applied there before the router is released. Re-running the latest migration preserves existing rows; its body is tested, but its live applied state is unverified. For a future production rollout, inventory existing memberships/payment audit mappings, preserve a recoverable database snapshot, apply the additive function migration, deploy the compatible backend and verify captured/duplicate/failed callbacks using provider test mode in an isolated environment. Do not overwrite paid membership rows or migrate user identities wholesale. Promote coherent dependencies from staging selectively, not the entire redesign history.

A local receipt survives ordinary reloads when browser storage works; it is not recoverable if the browser clears it. Gateway webhooks provide the independent server confirmation path. Missing historical subscription records, unlimited membership renewal or mismatched legacy identities require explicit operator reconciliation rather than guessing who should receive premium. Across multiple backend workers, ordinary question caches can still briefly lag a change; the explicit membership refresh is always fresh. No claim of zero possible provider/network outage is made.
