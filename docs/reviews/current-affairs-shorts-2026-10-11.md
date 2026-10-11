# Current affairs: edition list and shorts

Scope: `staging-redesign` only. Production and existing staging deployments,
database content, subscription checks and practice callbacks are unchanged.

The reading experience combines a compact edition list, one-story shorts and
the existing detailed reader. Subject-specific line illustrations distinguish
economy, polity, science, environment and defence without implying that an
illustration is a photograph of the reported event.

Shorts support horizontal swipes, explicit Previous/Next controls and keyboard
arrows when the shorts region is focused. Vertical gestures retain scrolling.
Long content remains available without clipping. Filters reset to the first
matching story; returning from a full briefing preserves the selected short.
Read credit requires an explicit action, is reversible and stored locally on
the device. Reading does not modify an exam result or imply mastery.

No sample articles are substituted for an empty or failed feed. The staging
endpoint returned zero articles during the preceding redesign review.
Screenshots use clearly identified browser fixtures and are not published news.
Source links remain restricted to HTTP/HTTPS. Only quizzes and linked PYQ IDs
actually supplied by the API are available in the reader.

## Content sourcing blocker

The user authorized retrieving stories from PIB, The Hindu and The Indian
Express. Read-only requests to each were rejected by the environment's egress
proxy (CONNECT 403), before receiving a publisher response. This is not evidence
of a publisher paywall, scraper restriction or missing articles.

The cloud configuration draft now preserves both existing staging domains and
adds `pib.gov.in`, `www.pib.gov.in`, `thehindu.com`, `www.thehindu.com`,
`indianexpress.com` and `www.indianexpress.com`. Saving this draft does not
activate it: environment settings must be saved and the environment published.
No credentials or setup scripts were changed. Retrieve original public reports
after activation, verify their dates and facts, and prepare original concise
briefings with attribution. Respect publisher access controls; do not bypass
paywalls or copy complete articles. Screenshot headlines remain unverified.

## Validation and rollback

- 336 frontend tests pass across 36 files, including nine current-affairs tests.
- TypeScript validation and student production build pass.
- Mocked browser checks cover 320, 390, 768, 1024 and 1440 px, light/dark modes,
  list/shorts/reader overflow, read actions, back-navigation focus, story
  retention, supplied quizzes and linked practice callbacks.
- Live source retrieval, authenticated device testing and database publishing
  are not covered by these fixtures.

Rollback: revert the shorts source commit on `staging-redesign` and rerun its
existing preview workflow. No migration or data rollback is needed. Locally
stored read IDs are inert if the interface is rolled back.
