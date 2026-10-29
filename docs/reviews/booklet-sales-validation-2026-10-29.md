# Booklet sales validation

Source work is on `staging-redesign`; only the reviewed feature patch is intended
for staging. Main/production is excluded. Sales default off until the staging SQL,
Razorpay test configuration, source preflight and hosted release are verified.

- Full backend run against disposable local PostgreSQL: **725 passed**, including
  actual concurrent checkout/confirmation/lease transactions, payment mismatch
  rejection, private-storage RLS despite broad policies, and >25 MiB local input.
- After the final optional gateway timeouts and ambiguous-finish recovery change,
  **79 related purchase/Premium payment tests passed**. A timed-out finish never
  deletes an uploaded copy that could already be referenced by a paid ready row.
- Full sales-enabled frontend suite: **526 passed**; type check, learner build and
  private-admin build passed. The final component recheck passed 10 tests.
- Chromium at 360px and 1440px: original Study Notes shelf → existing library →
  free preview passed with original book cards preserved. Separate signed-in
  fixtures exercised ₹49 checkout, injected confirmation outage, retained receipt,
  confirmation retry using the same order, asynchronous preparation, and a real
  PDF browser download. Premium recovery storage stayed unchanged. No horizontal
  overflow or page exceptions were found.
- The supplied 44-page issue produced a fictional personalised 17,653,757-byte
  PDF in 12.96 seconds locally. Page 4 was visually inspected, including mixed
  Telugu/Latin watermark text, phone, purchase ID and readable original content.
  Generated PDFs contain baked page images with no editable watermark/text layer.
- No npm/Python dependencies were added. Two OFL Noto fonts are bundled for
  correct Telugu/Latin names; fonts are not embedded as editable PDF text.
- No live OAuth, Razorpay capture/webhook, real private-object credential test,
  Supabase migration, or hosted paid-download test was performed. The session has
  no Supabase management/payment deployment credentials. A read-only attempt to
  inspect staging Storage usage was blocked by the network proxy (403); current
  account usage could not be confirmed. Unit tests used inert
  credentials; SQL tests used only the loopback `pariksha_test` database.

See [booklet-sales.md](../booklet-sales.md) for setup, feature flags, sizing,
background-worker lease recovery, capacity reservations and watermark limits.
