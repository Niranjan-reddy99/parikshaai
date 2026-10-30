# Private R2 booklet downloads — 2026-10-30

The requested launch model is INR49 per book, downloadable original PDFs without
buyer watermarks. Implemented behind the existing disabled sales flags. No live
bucket, credential, purchase, webhook or migration was changed by this work.

## Validation

- Full backend suite against disposable loopback PostgreSQL: **749 passed**.
  Includes real transaction tests for optional phone, concurrent checkout,
  shared original/no per-buyer storage reservation, idempotent payments,
  private asset-table/RPC permissions and staging/live separation.
- Full sales-enabled frontend suite: **528 passed**. Two further admin upload/
  cancelled-review tests were added and passed in the targeted admin suite.
- Learner build, admin build and TypeScript checks passed. boto3 1.40.6 is the
  only new direct dependency; no new frontend package.
- Mocked browser flow at 360px and 1440px: free preview, optional phone left blank,
  one server-priced checkout, injected confirmation outage, saved-receipt recovery,
  one immediate R2 link request and downloaded original. No horizontal overflow
  or browser exceptions. The existing Premium recovery key stayed unchanged.
- Both downloaded fixtures have the exact original PDF SHA256:
  `90ec2030f0432a9d6c3dda5aa591a84e85e2425467172adc96850d3e091e7bb1`.
  This proves fixture delivery/content, not a live Cloudflare connection.
- SDK signing test uses real SigV4 generation with inert credentials and a stubbed
  HEAD response, asserts HTTPS R2 endpoint, attachment filename and 120-second
  expiry. Cross-book/environment paths and modified object metadata fail closed.
- Local admin sends exact original bytes once; invalid/mismatched PDFs and hosted
  original-PDF upload routes are blocked. Operator review precedes upload.

## Operator setup and remaining live checks

Follow [booklet-sales.md](../booklet-sales.md). Create Standard R2 storage with
public r2.dev/custom-domain access disabled. Keep credentials backend-only and
bucket-scoped. Apply the additive staging migration after previous purchase
migrations, attach the original to each existing issue and test provider callbacks,
webhooks, expired links, anonymous access and account isolation before launch.

The SDK cannot audit public Cloudflare bucket settings. These require dashboard
review and an anonymous-access check. Signed links are reusable bearer links until
expiry; downloaded files can be forwarded. Old object versions/orphans require
manual reconciliation. R2 does not hold the preview pages in this change.

Source integration into staging is distinct from a hosted release. No Firebase
publish or live checkout success is claimed. Main production remains untouched.
