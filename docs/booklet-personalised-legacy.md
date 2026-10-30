# Historical personalised delivery — not the current launch plan

# ₹49 booklet purchases and personalised PDF delivery

Booklets use separate purchase records. They do not grant, revoke or renew
Premium. Existing subscriptions, membership payments and the Premium checkout
routes are unchanged. The shared signed webhook dispatches recognised booklet
orders to their own confirmation transaction; an optional booklet lookup failure
must not intercept a Premium event.

```mermaid
flowchart LR
  A[Free sample in Study Notes] --> B[Signed-in buyer enters name and phone]
  B --> C[Server reserves storage and creates ₹49 Razorpay order]
  C --> D[Captured payment verified by server]
  D --> E[Booklet purchase recorded atomically]
  E --> F[Render generates watermarked page images into PDF once]
  F --> G[Private Supabase personalised copy]
  G --> H[Short-lived download link for the buyer]
  H --> I[Offline reading: no further API requests]
```

## What uses which resource

- Supabase **database/compute**: account, purchase, delivery state and metadata
  queries. PDFs are not stored in database rows.
- Supabase **file storage**: prepared source page images plus each buyer's saved
  personalised PDF. These share the project's allowance with other uploads.
- Supabase **egress**: source images fetched by Render during generation and PDFs
  downloaded by buyers. Offline rereading uses no platform bandwidth.
- Render **CPU/memory**: payment handling and PDF generation, bounded to one local
  generation at a time. Repeat downloads of a ready copy use a signed Storage
  link; Render does not stream the full file or regenerate it.

The account owner confirmed a Free plan, but current usage and billing quotas
were unavailable to this session. The pricing page could not be fetched from the
execution network. Check [Supabase pricing](https://supabase.com/pricing) and the
project's Billing/Usage screens before a campaign. Do not treat example budgets
as a live remaining-space measurement or a guarantee of free hosting.

A local trial of the supplied 44-page issue produced **17,653,757 bytes**, about
16.8 MiB, in roughly 13 seconds. It used fictional reader details and is not a
live service benchmark. The prepared sources are roughly 9 MB. A completely empty
1 GB allowance would therefore hold only around 50–60 personalised copies of
this issue, after allowing for its source files and some headroom. Existing files
and multiple titles reduce capacity. One hundred 17.7 MB downloads transfer about
1.77 GB just for the delivered files; source-page fetches add traffic.

The admin portal displays recorded project bytes, booklet bytes, copy count and
space reserved for pending copies. The default sales budget is a conservative
**900 MiB**, configurable through `MAGAZINE_STORAGE_BUDGET_MB`. This is an internal
budget, not an assertion of the account's actual quota. Before checkout, a
transaction reserves the estimated copy size plus 1 MiB. Concurrent buyers cannot
reserve the same remaining space. Existing pending orders are reused, including
failed payment attempts that can still be retried at Razorpay. Such reservations
remain until delivery; they can pause sales earlier than actual disk usage alone.
Other uploads can still consume project space; compare this budget with Billing.
Do not delete paid purchases to release capacity. Expand storage when necessary.
No automatic paid-copy deletion or retention expiry is introduced.

## Staging setup

1. Apply `backend/migrations/20261029_magazine_purchases.sql` to **staging only**,
   after the existing magazine reader/storage migrations. It is additive and
   service-only. It creates a private `magazine-downloads` bucket and a restrictive
   read policy alongside any broader existing storage policy.
2. Backend: keep `MAGAZINES_ENABLED=true`, set `APP_ENV=staging`,
   `MAGAZINE_SALES_ENABLED=true`, `MAGAZINE_STORAGE_BUDGET_MB=900`, and configure
   **Razorpay test** `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` and
   `RAZORPAY_WEBHOOK_SECRET`. Staging rejects live keys. The existing webhook
   URL `/payment/webhook` handles captured/failed events. Never replace production
   keys or webhook settings to test this feature.
3. In the private local admin portal, import the booklet if needed, then choose
   **Prepare ₹49 download**. This checks every page and a complete personalised
   PDF locally before marking the issue sale-ready. Existing imported pages do
   not need re-uploading. A checked copy must stay below 44 MiB, leaving room under
   the 45 MiB delivery cap. The original PDF stays local.
4. Set repository variable `STAGING_MAGAZINE_SALES_ENABLED=true` and publish the
   staging frontend. Local builds use `VITE_MAGAZINE_SALES_ENABLED=true` alongside
   `VITE_MAGAZINES_ENABLED=true`. The workflow defaults sales **off** until setup.
5. Verify hosted `release.json`, then perform test checkout, close-before-callback
   recovery, webhook-first confirmation, wrong-account rejection, generation
   failure/retry, and a second download of the same copy. Check private raw-object
   reads with real anonymous and signed-in credentials. These live checks cannot
   be replaced by local mocks.

No live payment processing or production rollout is enabled by these changes.
`MAGAZINE_ALLOW_LIVE_PAYMENTS` defaults false. A separate production review and
schema/provider verification are required before enabling live payments.

To pause new sales, set backend `MAGAZINE_SALES_ENABLED=false`; already-paid
confirmation and download routes remain available while `MAGAZINES_ENABLED`
remains true. Keep the sales UI enabled so buyers can reach their downloads.
Before launch only, leave the frontend sales flag false to retain the old reader.
Old invitation records are preserved for rollback; new claims are stopped when
sales are enabled. Previously earned online-reader access is not deleted.

## Payment and delivery guarantees

- Price is 4,900 paise in INR, checked on the server and in SQL. Browser prices,
  product notes, names and phone fields cannot authorise payment or Premium.
- Purchase ownership uses the existing canonical account mapping and verified
  email lookup. Buyer-entered name/mobile are immutable snapshots for that order;
  a phone OTP flow is not implemented and the phone is not described as verified.
- Only a captured payment with matching order, amount and currency can confirm a
  purchase. Duplicate webhooks/callbacks are idempotent; one gateway payment ID
  cannot buy another order. Late capture after a failed attempt is recoverable.
- Browser receipt recovery uses separate account/book keys from Premium. An
  authenticated recovery endpoint also checks Razorpay when the browser receipt
  was lost. Confirmation failures instruct the buyer not to pay again.
- PDF generation uses a database lease plus a bounded worker slot. A restart can
  be retried after the lease expires (10 minutes); payment remains saved. The
  client stops polling after three minutes and offers a later retry. A failed
  generation is not repeatedly regenerated by polling.
- Watermarked images are embedded in the PDF: there is no separate editable
  watermark/text layer. Name, mobile and purchase ID are repeated across the page
  and printed in an appended footer. Telugu/Latin fonts are bundled under OFL;
  no new Python/npm dependencies or paid watermark service is added.
- A determined recipient can still edit images or use OCR. Flattening discourages
  simple watermark deletion; it is not DRM. The delivered image PDF has no text
  search/copy layer. The free preview retains its accessible text view.
- Personalised copies are private. A fresh owner/payment/publication check precedes
  each 120-second signed download link. A ready copy remains downloadable without
  contacting Razorpay again. No original PDF URL is exposed.
- Private-copy storage requires capacity planning. A quota error leaves the
  purchase paid and the delivery retryable; it never asks for another payment.

The local source PDF limit is now 100 MiB / 200 pages, one conversion at a time.
The local launcher allows 105 MiB request envelopes for multipart overhead.
Prepared ZIPs remain limited to 75 MiB; delivery PDFs to 45 MiB. Scanned pages
still need text alternatives. No promise is made that every 100 MiB source will
compress into the delivery limit; the prepare-sale check must pass before sale.
