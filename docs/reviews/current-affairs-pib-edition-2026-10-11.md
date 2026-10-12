# Verified PIB edition for the redesign preview

The staging API still returns zero published items. The redesign workflow now
explicitly enables `VITE_CURRENT_AFFAIRS_CURATED_PREVIEW=true`. That flag adds
five dated, attributed briefings to a successful API response, with a visible
curated-edition label. Ordinary builds keep their existing published feed and
empty/error handling. Failed API requests still display a retryable error.
Published records take precedence over a curated item with the same ID or source
URL; shared publication dates filter the snapshot. This does not populate the
database or set up automatic daily ingestion.

PIB sources retrieved and read on 11 October 2026; every release below explicitly
states the same publication date. Original concise summaries and editorial
revision pointers/quick checks were prepared from these releases:

| Release | Subject | Publication time (IST) | Source |
| --- | --- | --- | --- |
| 2321915 | KONKAN-26, INS Trishul at Plymouth | 1:34 PM | https://www.pib.gov.in/PressReleasePage.aspx?PRID=2321915 |
| 2321926 | INDRA-2026, INS Sahyadri at Vladivostok | 3:12 PM | https://www.pib.gov.in/PressReleasePage.aspx?PRID=2321926 |
| 2321892 | Mission for Aatmanirbharta in Pulses | 12:33 PM | https://www.pib.gov.in/PressReleasePage.aspx?PRID=2321892 |
| 2321924 | Planned ICMR high-altitude medicine centre at Keylong | 2:43 PM | https://www.pib.gov.in/PressReleasePage.aspx?PRID=2321924 |
| 2321986 | IITM APARC early-career workshop | 5:58 PM | https://www.pib.gov.in/PressReleasePage.aspx?PRID=2321986 |

Source reporting is distinguished from editorial study advice. The health
ceremony is scheduled for 12 October, not already completed. The INDRA exercise
is scheduled for 13–18 October, although the ship arrived on 10 October. The
pulses mission began in 2025; its 2030–31 targets are not achieved output. The
backgrounder's internally difficult procurement totals were not reproduced.
No invented PYQ links, copyrighted publisher articles, or production writes.

PIB became accessible after the preceding network-draft update. Some homepage
redirects returned 403, while explicit public English homepage and release-page
URLs succeeded. The Hindu and Indian Express still return access errors; no
workaround or paywall bypass was attempted.

Rollback: disable the preview flag in its workflow or revert this source commit
on `staging-redesign` and redeploy that preview. No data migration is involved.

Validation: 338 frontend tests across 36 files pass, including 11 current-affairs
tests. TypeScript and the student build pass. Browser checks at 320, 390, 768,
1024 and 1440 px verify five articles from the actual bundled source edition,
source links, shorts navigation, a fact-based quick check and return position.
Browser authentication and the empty API response are mocked; sourced story
content is real. Live authenticated-device checks and automatic ingestion are
not covered.
