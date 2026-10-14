# Staging payment and progress repair — 14 October 2026

Staging already had authenticated AI/search routes, admin-only diagnostics, frontend test gates, environment isolation and the public startup guard. The remaining repaired failures were concurrent payment activation/audit consistency, the wrong bulk-attempt retry key and silent failed learner attempt writes.

## Changes

- A service-role-only PostgreSQL RPC activates membership and records the payment in one transaction. Every API worker uses the same database locks. Concurrent verification/webhook requests get one activation; failed audit writes roll back membership too. Paid legacy rows do not reactivate an expired subscription. A real new order retains the existing duration-from-processing policy; this change does not invent a new renewal policy.
- New checkout verification confirms the provider payment is captured and matches order, amount and INR currency. A signed HMAC alone does not activate a still-pending capture. Webhook database work runs outside the event loop. A missing function/database failure returns a retryable 503 rather than a false success or a fallback to the unsafe two-write activation.
- Bulk retries use (firebase_uid, client_attempt_id), ignore existing attempts and acknowledge failures as 503. The existing inserted response counts accepted rows, including previously saved duplicates; it is not an assertion that every row is newly inserted.
- Attempts and exam-attempt batches enter a bounded device-local, per-account queue before network submission. IDs remain stable on retry. Only a confirmed recorded result removes a single attempt; a zero/partial bulk acknowledgment keeps the batch. Requests retry on login, reconnect, every 30 seconds and manual retry, at most 20 queued writes per pass. Authentication explicitly checks the account that owns the queued write. Tokens are not persisted in the queue.
- A small waiting-to-sync notice appears outside exam/practice/chat focus layouts. Storage errors are surfaced instead of erasing unreadable data. This queue supports attempts, not full exam-session snapshot retries or cross-device bookmark synchronization. Browser storage can still be cleared by the user; a local queue is not a substitute for a confirmed database save.
- CI runs the payment transaction tests against a dedicated PostgreSQL 16 service. The PostgreSQL driver is a development-only dependency, not a new product service.

## Validation

602 backend tests passed with a disposable local PostgreSQL database, including repeatable migration, 20 concurrent payment calls, expired replay, audit-write rollback, execution denied to anon/authenticated roles, different-order payment reuse and gateway fallback audit creation. 429 frontend tests, type check, learner build and admin build passed. The actual retry notice/queue fixture was checked at 320px, 390px and 1440px: retry cleared only its owning account's records, no horizontal overflow or page errors. These are local/mock checks, not real provider payments or live authenticated device tests.

## Payment rollout only when enabled

The user clarified that payments are not needed in staging. Skip the payment SQL and provider checks for nonpayment staging use. Current Affairs, uploads, progress and existing membership reads do not depend on the activation function. Deploying their backend fixes does not require payment setup.

For a future environment where payments will actually be processed:

1. In the staging Supabase project `ozjmwotmmkaaervuyqry`, run `backend/migrations/20261014_atomic_payment_activation.sql`. It adds an expiry column/index and the restricted transaction function; it does not delete rows or activate subscriptions by itself. Do not run it in production as part of this staging task.
2. Deploy the backend on Render after the payment migration when enabling payment processing. The new payment code deliberately refuses unconfirmed activation if the migration is absent. Existing membership reads remain independent of that function.
3. Use Razorpay test mode to confirm one checkout and resend its notification; membership expiry should stay unchanged. Interrupt a progress save, reconnect and verify the queue clears after database acknowledgment.

This workspace has Git access but no staging SQL execution or Render deployment access. The migration and backend code are prepared/tested/pushed; applying the live migration and verifying the Render release remain external actions. Legacy unconfirmed payment records can require operator reconciliation; do not infer historical activations from a gateway capture alone. Production is unchanged.

## Remaining work

Cross-device question/article bookmarks, durable shared AI spend quotas, full exam-session save retries, activity-day alignment and ingestion job leases remain separate follow-ups. This repair does not claim all future 1,000-user scaling work is complete.


## Additional paid-member protections

See [main safety fixes](main-safety-fixes-2026-10-14.md) for the subsequent membership-read, renewal-expiry, confirmation-retry and release-gate protections. These extend the original repair; main and production data remain unchanged.
