# Magazine public loading repair

The published magazine list and sample pages used the shared authenticated
request helper. If Supabase session restoration stalled, these public reads
waited for the session and failed at the reader's 20-second deadline before
making an API request.

The request helper now supports explicitly anonymous requests. Only magazine
catalogue GETs and sample image/text GETs select that option. Full pages, access
checks and referral claims retain session authentication, cancellation and
the existing deadline. No backend, storage policy, payment or premium changes.

Verification:

- Reproduced the old behavior in Chromium against staging with a fictional
  expired session and deliberately stalled auth refresh: no magazine request
  was sent, and the timeout appeared after about 20 seconds.
- With the new learner build and the same stalled auth scenario, the real
  staging list and sample image loaded in about 4.5 seconds at 360px and 4.3
  seconds at 1440px, without page errors or outer horizontal overflow. Test
  tokens were fictional and auth calls were intercepted; no real login occurred.
- 494 frontend tests passed, including public loading with stalled auth,
  authenticated protected requests, late-session cancellation and navigation
  cancellation. Type check and magazine-enabled learner build passed.
- Live staging API returned the 44-page published issue and its sample image;
  sample page 6 returned 403 and full page 6 without login returned 401. The
  current issue has five public sample pages as configured during import.

The user confirmed the storage guard SQL and publication. Real referral
signups and personalised unlocked-page delivery still need end-to-end review.
This fix does not guarantee Render availability or fix unrelated auth-provider
outages; it removes the unnecessary auth dependency from public magazine reads.
