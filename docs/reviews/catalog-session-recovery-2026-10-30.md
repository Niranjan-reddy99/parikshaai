# Public exam catalogue session dependency — 2026-10-30

The reported message is emitted by CatalogContext after repeated failed metadata
refreshes while a cached/shell catalogue remains visible. It is not a payment or
R2-specific error. Exact cause in the reporting browser is not observable here.

## Live checks

The staging `/health`, `/meta/catalog`, TSPSC and UPSC commission endpoints all
returned HTTP 200. Catalogue requests completed in approximately 0.2 seconds with
valid counts/exam maps and the correct staging Access-Control-Allow-Origin header.
The catalogue reported 10,334 questions. This is a point-in-time check, not a claim
that intermittent outages cannot occur.

The hosted staging `release.json` still reported commit
`c99a1a29eda55e1a6cdb7340a8e787943e6092fb`, built 2026-10-28T13:18:16.524Z.
The working source/staging branch has newer changes. Publication remains unverified.
A read-only GitHub Actions run-list request returned Forbidden; the failed workflow
step cannot be inspected from this session. The user was asked for its error text.

## Reproduced failure and fix

Both catalogue summary and commission requests used apiFetch's default session
lookup even though the backend routes are public. If session restoration never
resolves, no network request reaches the catalogue API before the timeout.

Added integration tests using the real apiFetch and an indefinitely pending
Supabase session lookup. Before the change, both public requests failed to load;
the protected-feed test passed. After opting only those two public reads out of
session lookup, all three pass. No login credentials are attached to public
catalogue requests. The feed still obtains its bearer token and preserves Premium
403 handling. Existing cache visibility, cancellation/deadlines and bounded
background retries are retained.

Focused tests: 29 passed across catalogue recovery/request and API modules.
Full frontend suite: 533 passed across 74 files. TypeScript and the production
build also passed.
No backend/schema/payment/storage changes are included in this fix. Main remains
unchanged. A source push is not evidence of a hosted Firebase deployment.
