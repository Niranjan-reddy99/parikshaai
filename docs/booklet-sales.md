# ₹49 booklets: private R2 PDFs without buyer watermarks

The current launch plan is a one-time ₹49 purchase per book, followed by a download
of the original PDF without a buyer watermark. Existing study-note cards,
free downloads, Premium memberships and referral records are preserved.
Sales stay disabled by default. This is source functionality, not confirmation
that the hosted frontend, database migration or payment provider is ready.

```mermaid
flowchart LR
  A[Free sample in existing Study Notes] --> B[Sign in and confirm buyer name]
  B --> C[Server checks private R2 file and creates INR49 order]
  C --> D[Captured payment verified and purchase recorded in Supabase]
  D --> E[Buyer requests download]
  E --> F[Backend checks account, book, purchase and publication]
  F --> G[Two-minute signed R2 attachment link]
  G --> H[Original PDF downloaded directly from R2]
```

## Resource use and limitations

- Supabase continues handling login, per-book purchases and free-preview WebP pages.
  The downloadable original is in R2, not a database row or Supabase Storage.
- Render checks ownership/payment and signs download links. It does not rasterise,
  watermark, store or stream a separate PDF for each new R2 buyer.
- Download bandwidth comes directly from R2. Each checkout/download also makes a
  small R2 metadata request to check size, MIME type and the recorded SHA256 tag.
- One 25 MB original uses 25 MB of R2 storage regardless of buyer count. Replacing
  it creates an immutable new version; old versions are not automatically deleted.
  A failed upload acknowledgement may leave an unreferenced object. Reconcile such
  objects manually; never delete a file on an ambiguous database acknowledgement.
- Free-preview pages still use the existing Supabase/Render reading path. Moving
  paid downloads to R2 does not move all website traffic there.
- A signed link is a temporary bearer link, not a login-protected URL once issued.
  Anyone who obtains it can use it until expiry. It is reusable for two minutes;
  expiry does not remove an already-downloaded copy or necessarily interrupt a
  transfer that has already started. Unwatermarked PDFs can be forwarded.
- No new dedicated My purchases page is introduced: revisit the purchased book
  in Study Notes while signed in to get another download link.

## Staging configuration

1. In Cloudflare, activate R2 only after reviewing billing. Create a **Standard**
   private staging bucket, for example `pariksha-booklets-staging`. Keep both
   **Public Development URL / r2.dev** and **public custom domains disabled**.
   Do not make the bucket public or add public download URLs to website source.
   The S3 API client cannot audit these Cloudflare dashboard settings: verify
   them manually and test anonymous access before launching.
2. Create bucket-scoped R2 credentials. The local admin needs Object Read & Write;
   the hosted backend needs only Object Read. Use separate credentials if
   available. Never put keys into `VITE_*`, commit them or paste them into chat.
3. Set these **backend-only** settings in staging Render and the local ignored
   `.env.staging.local` file (the local admin uses the staging configuration):

   ```dotenv
   APP_ENV=staging
   MAGAZINES_ENABLED=true
   MAGAZINE_DELIVERY_MODE=r2
   MAGAZINE_SALES_ENABLED=false
   R2_ACCOUNT_ID=<Cloudflare account ID, 32 lowercase hex characters>
   R2_BOOKLET_BUCKET=pariksha-booklets-staging
   R2_ACCESS_KEY_ID=<bucket-scoped S3 access key>
   R2_SECRET_ACCESS_KEY=<S3 secret access key>
   ```

   Install the updated backend requirements, including `boto3==1.40.6`, in the
   local Python environment and Render. No new frontend dependency is required.
4. Apply migrations **to staging only**, in order:
   - `20261028_magazine_reader.sql`
   - `20261028_magazine_storage_guard.sql`
   - `20261029_magazine_purchases.sql`
   - `20261030_magazine_r2_downloads.sql`

   The new migration adds a service-only asset table, optional buyer phone and
   an isolated R2 purchase RPC. Existing personalised delivery remains supported
   for older purchase records; new R2 orders reserve no per-buyer Supabase storage.
5. Start the updated private admin. If the issue is already imported, do not
   import it again. Use **Attach original PDF for ₹49 download** beside the issue.
   Confirm that its contents match the free preview and you have distribution
   rights. The original is uploaded once to R2, unchanged, and must have the same
   page count as the imported issue. Limits: 100 MiB and 200 pages. Password-locked,
   invalid, mismatched or oversized PDFs are rejected. PDF attachment requires
   an authenticated admin on the actual loopback-only admin backend.
6. Publish the reviewed preview issue if not already published. Use Razorpay
   **test keys** and the existing signed webhook `/payment/webhook`. Only when
   configuration/file checks pass, set `MAGAZINE_SALES_ENABLED=true` for staging
   test checkout and repository variable `STAGING_MAGAZINE_SALES_ENABLED=true`.
   Local frontend builds use `VITE_MAGAZINE_SALES_ENABLED=true` with
   `VITE_MAGAZINES_ENABLED=true`. Verify the hosted `release.json` matches the
   intended staging commit; a successful source push is not a hosted deployment.
7. Verify test payment, callback failure/recovery, signed webhook confirmation,
   direct R2 download, a later repeated download, unpaid/other-account rejection,
   expired link rejection and an anonymous request without a signature. Check
   both 360px mobile and desktop. Check actual PDF bytes contain no buyer marks.

No bucket, secrets, database migration or live payment is configured automatically.
The test gateway must not issue live payments: staging rejects live keys.
Production remains a separate rollout after schema/provider verification and user
approval. `MAGAZINE_ALLOW_LIVE_PAYMENTS` remains false by default.

## Buyer details and payments

Checkout uses the existing verified account email, prefilled buyer name and an
optional Indian mobile number for gateway prefill/payment support. It does not
require an address or save card/UPI credentials. There is no phone OTP verification.
Buyer-entered name/phone snapshots remain private to the service role and buyer's
own status response. If a payment provider requires contact details, its checkout
may still request them. No extra convenience fee is added by this booklet code;
provider-account fees and taxes must be checked separately.

Price remains server-owned at 4,900 paise INR. Existing signed callback and webhook
verification, captured amount/currency/order checks, concurrent-order reuse,
idempotent confirmation and browser/server recovery are unchanged. Booklet access
never activates Premium. File failures keep a paid purchase intact and retryable,
without asking for another payment. The buyer must request a fresh link after
expiry; no link is saved in localStorage or purchase records.

## Flags and rollback

- `MAGAZINE_SALES_ENABLED=false`: pause new orders. Keep the frontend sales UI on
  and `MAGAZINES_ENABLED=true` so existing buyers can download/recover payments.
- `VITE_MAGAZINE_SALES_ENABLED=false`: retain the original referral reader UI;
  use before launch, not to hide purchases from existing paid buyers.
- `MAGAZINE_DELIVERY_MODE=r2` (default): new unwatermarked original-PDF sales.
- `MAGAZINE_DELIVERY_MODE=personalised`: explicitly opt into the older generator
  for new orders. Existing purchase `delivery_kind` determines download handling,
  so changing a flag cannot silently replace an older buyer's personalised copy.

Historical generator details are retained in
[booklet-personalised-legacy.md](booklet-personalised-legacy.md). They are not
capacity estimates for the current R2 plan. The old Supabase storage-usage panel
excludes R2 objects; consult each provider's actual account usage separately.
