# Online-only magazine reader

Status: implemented behind feature flags. Staging database/storage setup and
publication were confirmed by the user. The staging API returned the published
44-page January–September issue with five sample pages on 29 October 2026.
Production remains disabled. Real-account referral unlock checks remain pending.

## Scope

Visitors preview 1–5 pages without login. A signed-in, verified reader gets a
per-issue invitation link. Two genuinely new verified accounts unlock that
issue's full reader. Sharing/clicking alone never counts. The original PDF is
kept on the administrator's computer, outside the repository and public folders.
The local admin portal accepts the PDF directly: it sends the file only to the
loopback backend on that same computer, prepares pages there, uploads only WebP
pages/text to Supabase and deletes its temporary PDF and ZIP. Hosted backends
reject this conversion route, even for an authenticated administrator.

Full images have the reader name (ASCII fallback), masked verified email and a
stable PG reader identifier baked into their pixels on the server. No download,
PDF URL, raw image URL or bulk export is returned. Page responses require fresh
access checks and use `private, no-store` and `Vary: Authorization`. Samples are
stamped as samples. Only one page is loaded at a time; browser blobs are revoked
on page/account changes. Accessible text uses exactly the same access checks.
The readability update uses two faint marks within the page and a readable
identification footer appended below it. The footer never covers original
content. Watermarks are generated on delivery, so this update needs a backend
deployment but no re-import or change to existing magazine records.

Images/text can still be captured from the browser. Context-menu/print blocking
only discourages casual copying. This is not DRM or a screenshot guarantee.
No phone is collected just for watermarking. No payment, premium or general
referral preview rules are changed. No automatic access expiry or device cap is
included in this first referral-only release.

## Finding magazines in the website

Published issues appear as book cards alongside the existing resources in the
landing page's Study Notes shelf and in Study Material's carousel/overview.
Both use the public database catalogue and show the actual title, cover and
page count. The landing shelf requests magazine metadata only as it approaches
the viewport. Existing handbooks remain usable if that request fails.

The shelf shows the latest three issues. Its links open the corresponding
Study Material card, whose sample/reading actions lead to the online reader.
Older published deep links still open the matching card. “Browse all magazines”
opens the full issue selector. Only the public first sample page is used as a
cover, loaded lazily with anonymous CORS; `?thumbnail=true` requests a 480px
watermarked thumbnail rather than a full-resolution reading page. An original
SVG is the failure fallback.
Magazine cards never use the handbook PDF-download path. Existing handbook
downloads and all navigation positions remain in place.

## Data and delivery

- `magazines`: issue metadata, sample limit and draft/publication switch.
- `magazine_pages`: private object keys and per-page accessible text.
- `magazine_invites`: cryptographically random UUID codes per issue/owner.
- `magazine_referrals`: one credit per verified email hash and canonical account
  across all magazine invitations. No new credit for subsequent issues.
- Private Supabase bucket `magazine-pages`: only WebP pages, no PDF/ZIP objects.
- FastAPI: account verification, canonical identity mapping, access, watermarking.

This initial delivery path serves images through FastAPI. At the current small
audience this keeps entitlement enforcement in one place and adds no new vendor.
Only one image render runs per API process; waiting is bounded to two seconds
before returning a retryable busy response, so reader bursts cannot allocate
many decoded pages concurrently.
Up to 12 source page images can be reused in server memory for two minutes,
with a combined 4 MB limit. They remain private process data: publication,
entitlement and bucket checks run again before use, and personalised output is
always rendered separately. Error responses and invalid downloads are not
retained. Full reader images keep their original resolution and no-store headers.
It still consumes Render bandwidth/CPU and Supabase egress; do not assume zero
cost. Measure page sizes, latency and concurrency before expanding readership.
An authenticated edge image service can replace delivery later. Do not cache
personalised pages publicly or add public/signed clean source URLs.

## Staging enablement

1. Deploy backend code with `MAGAZINES_ENABLED=false` initially.
2. Apply `backend/migrations/20261028_magazine_reader.sql` to **staging** Supabase.
   It creates separate tables/functions, seals browser access and creates the
   private page bucket. It never changes payment/subscription tables.
3. Apply `backend/migrations/20261028_magazine_storage_guard.sql`. It adds a
   restrictive read rule specifically for `magazine-pages`, so an older broad
   Storage read policy cannot expose clean pages. Other buckets keep their
   existing rules and the server's service role retains access. Direct public,
   anonymous and ordinary logged-in object downloads must fail. Test Storage
   itself, not just these API routes.
4. Set `MAGAZINES_ENABLED=true` on staging learner and private admin backends.
5. Build learner/admin with `VITE_MAGAZINES_ENABLED=true`; the flag defaults off.
   Staging Hosting CI reads the GitHub repository variable
   `STAGING_MAGAZINES_ENABLED` (default `true` after the staging readiness check
   on 28 October 2026). Set it to `false` and rebuild for a UI rollback. Production
   and local builds remain off unless explicitly enabled; local admin builds use
   the `VITE_MAGAZINES_ENABLED` variable directly.
6. Perform the real-account release checks below before production promotion.

Do not copy a production service key into the frontend. Use the existing admin
allowlist and authentication; the learner build receives no admin credentials.
Both environments must keep their own database, assets and referral records.

## Preparing and importing your issue

### Direct PDF import (recommended on the Mac)

Start the UI and private backend together using the existing backend virtual
environment's Python:

```bash
/path/to/backend/venv/bin/python scripts/run_magazine_admin.py
```

The launcher reads `.env.staging.local` in this checkout, requires the staging
project to match the current deployed staging reference and starts both servers
on loopback ports 8000/4001. It refuses occupied ports and missing/mismatched
settings; it does not overwrite files or install dependencies. Stop old admin
server terminals first. Leave this one terminal open; Ctrl+C stops both servers.
Use `--env-file` or `--project-ref` only for an intentional staging configuration
change, never to point this launcher at production.

Open Upload → Monthly magazines → choose the PDF → fill in its title and issue
month → select the free sample count → Prepare PDF & import draft. Review the
original booklet, then publish the reviewed issue separately. For the uploaded
January–September booklet use September 2026 and four sample pages.

PDF conversion requires `APP_ROLE=admin`, an actual loopback peer and a loopback
request hostname. Limits: 100 MB, 200 pages, one conversion at a time. Password-
protected PDFs and pages without readable text are rejected. No new dependencies
are added: PyMuPDF and Pillow are already installed. If a confirmed import's list
refresh fails, refresh issues rather than uploading it again.

### Prepared ZIP import (alternative)

Run from `backend` with the existing Python environment (PyMuPDF/Pillow already
in requirements):

```bash
python scripts/prepare_magazine.py /private/path/my-magazine.pdf \
  --output /private/path/october-2026.zip \
  --slug october-2026 --title "October 2026 Current Affairs" \
  --month 2026-10 --sample-pages 3
```

The tool renders pages once, extracts text, validates the package and sets owner-
only permissions. It refuses existing output files and PDFs with over 200 pages.
Scanned pages require an OCR text layer first. Review the actual output images,
their text alternatives and sample selection before upload. Only publish material
you have rights to distribute. No third-party sample document is bundled here.

Open the private admin Upload tab → Monthly magazines → choose the prepared
ZIP → Import draft → Publish reviewed issue. ZIPs are bounded to 75 MB, 150 MB
unpacked, 200 still WebP pages of at most 8 megapixels each. Imports cannot replace
existing issues. Use a new slug for corrected editions. An interrupted import
can leave an unpublished draft; inspect it before retrying. A draft must have
every page before publication. Unpublish stops new page requests immediately;
already displayed pixels cannot be remotely erased.

Students find the reader through Study Material → Monthly magazines, or
`/magazines?issue=october-2026`. Public samples appear before login. OAuth uses
the existing callback; a validated session-storage return path restores the
reader afterward. An invitation is stored locally for seven days, first-touch.
Private browsing/storage restrictions can interrupt attribution; test real devices.

## Referral integrity and limits

FastAPI gets verified email and account creation time directly from Supabase Auth
Admin, never client metadata. The database checks publication, self-referrals,
account age and duplicate email/account identities. Accounts must have been
created after the invitation was issued. SQL uniqueness/transactions prevent
concurrent/replayed claims from crediting twice. SQL functions and tables are
service-role-only. Legacy account mapping must resolve before recording access.

This blocks straightforward duplicate/self/existing-account referrals, not all
abuse: a person can still create multiple genuinely verified email accounts.
No fingerprinting or phone OTP is implemented. Track abuse before adding friction.
Deleting/recreating identities and email aliases require operational review.
The offer is for new signups; a friend already registered cannot qualify.
Existing general referral rewards remain a separate, inactive preview.

## Release checks

- Run `npm run lint`, `npm test`, flagged learner/admin builds and backend tests.
- SQL tests use `TEST_POSTGRES_DSN` pointing only at local `pariksha_test`.
- Use two real *new* staging accounts: confirm zero → one → two and full-page
  access only at two. Existing accounts, self-referrals, replay and a competing
  inviter must not add extra credit. Test Google OAuth return across browsers.
- Confirm anon/raw Storage access fails, another account cannot read full pages,
  unpublishing revokes access and all full page/text responses are non-cacheable.
- Confirm private signed-in page traffic never enters service-worker/public CDN
  caches; test logout/account switching, slow connection, 360 px layouts, zoom,
  keyboard navigation, accessible text and a real Capacitor device.
- Load-test image rendering before a wide promotion. Payment and membership
  regression tests should pass; this feature does not activate paid access.

Rollback: set `MAGAZINES_ENABLED=false` first and rebuild clients with
`VITE_MAGAZINES_ENABLED=false`. Preserve referral/content rows; do not drop data.

## Optional paid PDF delivery

The original online-reader/referral flow remains available behind its existing flag.
For the approved ₹49 personalised download flow, separate flags, migration, capacity
budget and staging checks are documented in [booklet-sales.md](booklet-sales.md).
With sales enabled, Study Notes and the reader replace invitation prompts with free
samples and a one-time purchase. The original unwatermarked PDF stays private.
