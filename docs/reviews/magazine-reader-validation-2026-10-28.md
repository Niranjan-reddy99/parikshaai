# Magazine reader validation — 28 October 2026

Implementation branch: `staging-redesign`. Production is unchanged. Both reader
flags default off. No hosted database migration, object upload or issue
publication was performed. No payment/membership data was read or changed.

## Completed checks

- TypeScript type check passed.
- 478 frontend tests passed across 66 files.
- 655 backend tests passed, including real transaction/concurrency tests against
  an isolated PostgreSQL 16 Docker database bound to local loopback only.
- Learner and private admin builds passed with `VITE_MAGAZINES_ENABLED=true`.
- Staging workflow YAML parsed; reader flag defaults to false.
- Original local PDF fixture → prepared ZIP → validated WebP/text succeeded.
- Six local browser cases passed: guest and mocked unlocked accounts at 360,
  393 and 1440 px. No page errors or outer horizontal overflow. Checked sample
  page boundaries, protected full-page requests, zoom, text view and absence of
  PDF/download links. Hosted auth/DB/analytics/payment calls were intercepted;
  this is not a live-account test. Test images contain original fixture content.

## Important verified boundaries

Unauthenticated/locked readers cannot fetch full page images or text. Samples
cannot request pages outside the configured sample limit. Unpublished issues
cannot be read. Public bucket configuration fails closed. Server images differ
by watermark identity. Browser roles cannot read private tables or call referral
mutation functions. Replays, duplicate identities, self-referrals, existing
accounts and concurrent competing invitations cannot add duplicate credits.
Malformed ZIPs, extra files/source PDFs and incomplete drafts are rejected.

## Required before live activation

Apply the staging migration and verify actual Supabase Storage policies deny
raw object downloads to anon/ordinary authenticated roles. Deploy/enable the
staging backend, then enable its frontend build flag. Test Google OAuth
attribution/return with two real new verified staging accounts, logout/account
switches, private-page caching and a real phone/Capacitor build. Load-test image
delivery before a large campaign. Import only the owner's reviewed magazine.

See [setup and rollback](../magazine-reader.md). The original PDF stays local;
screenshots and determined capture of delivered images/text remain possible.
