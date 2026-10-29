# Magazine staging recovery

## Findings

- Fresh requests to hosted `release.json` still reported `c99a1a2`, built on
  October 28. Remote staging was `ca8ecdb` before this follow-up. The deployed
  website therefore lacked the previously tested public-loading repair,
  library integration and reader layout. This is a publication mismatch, not
  evidence that an upload or publication was lost.
- In this check the live catalogue returned the published 44-page issue in
  0.84 seconds. A 480px cover returned 54,224 bytes in 3.1 seconds, confirming
  that the thumbnail backend change is now deployed. These point measurements
  do not establish the user's network/session state or rule out intermittent
  hosting failures.
- The old browser can wait on session restoration before making even public
  catalogue/sample requests. This was reproduced with an expired fictional
  session and stalled auth refresh. The existing repair skips authentication
  for those public reads while retaining checks for full pages and invitations.
- Fresh guest access to the old hosted reader loaded successfully here. A
  successful fresh session does not establish signed-in reliability.
- GitHub Actions API calls returned Forbidden; Firebase deployment credentials
  were unavailable. No cause for the unpublished frontend is assumed. The
  authenticated failed workflow step remains necessary to resolve publication.

## Additional recovery changes

- GET requests retry once after a network failure or HTTP 502/503/504, waiting
  600ms within the original 20-second deadline. No automatic retry for referral
  POSTs, permission errors, missing pages or rate limits.
- Undecodable page images show a retry action and suggest Text view rather
  than leaving a broken image. Normal request cancellation/blob cleanup remains.
- Invitation errors stay beside invitation controls. Checking progress no
  longer refetches the catalogue or resets the preview's current page. Token
  refreshes that leave the account ID unchanged do not restart that check.
- The staging workflow supports manual runs only from `staging`, prints Firebase
  deployment output while preserving failure status, and verifies the hosted
  release identity before recording a successful publication. Production's
  workflow, hosting target and payment logic are unchanged.

## Verification

- 519 frontend tests passed, including recovery after transient failure,
  cancellation during retry, bounded retries, unchanged authentication,
  image decode failure, and invitation failure without interrupting preview.
- Type check, enabled website build and workflow YAML validation passed.
- Chromium at 360px and 1440px used the new local build with real public staging
  catalogue/page responses, a deliberately stalled fictional auth refresh,
  one injected catalogue 503 and one injected invalid page image. Catalogue
  retry, page retry and navigation to page 4 passed without overflow or page
  exceptions; no protected endpoints or Authorization headers were used.
  First-page timings were 6.4 and 5.2 seconds including the injected failure.
  These are local browser checks, not a claim of a fixed live frontend.
- Study Notes/library/browser checks use public page fixtures; real OAuth and
  two-account referral unlocking have not been repeated in this session.

The frontend is not considered deployed until hosted `release.json` matches
the intended staging commit. No re-upload or database migration is required.
