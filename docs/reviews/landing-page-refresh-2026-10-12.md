# Complete landing-page refresh

Scope: the user's request to improve the whole public landing page on
`staging-redesign`. Existing brand palette and approved fonts are retained.

## Changes

- A clearer exam-paper headline and one interactive sample replace the crowded
  hero composition. Companions retain natural navy hair and readable paper in
  dark mode; repeated avatar selectors and tilted stickers are removed.
- One interactive preparation walkthrough replaces duplicated benefit sections.
  Separate notebook and timer illustrations distinguish practice and exam modes.
- Pattern Intelligence has a clearly labelled illustrative sample, corrected
  exchange-rate statements, and qualified coverage claims.
- Unsupported testimonials and hardcoded catalog-count fallbacks are removed.
  Coverage counts appear only when catalog data is available.
- The existing product video loads only after Play. The revision shelf links
  directly to the selected handbook through an allowlisted material query.
- Pricing amounts, checkout callbacks, all public FAQs and structured metadata
  are preserved. Pricing and FAQ layouts are simplified.
- Responsive grids, keyboard focus and reduced-motion support are retained.
  The mobile install banner now uses the current theme's background.

## Validation

- Type checking passed; 367 tests passed across 42 files; student build passed,
  including generation of eight static SEO pages.
- Chromium with mocked network services checked widths 320, 390, 768, 1024 and
  1440 in both themes: all sections, horizontal overflow, sample answers,
  walkthrough switches, FAQs, mobile menu, on-demand iframe and handbook links.
- Actual video playback, live OAuth, checkout and PDF downloads are not verified
  by these mocks. The previously identified staging PDF backend deployment gap
  remains outside this frontend task.

## Publication and rollback

Push only `staging-redesign`; its existing workflow publishes the isolated
Firebase redesign channel with staging settings. Check the recorded source SHA
in `docs/previews/staging-redesign.json` before claiming publication. Neither
production nor the ordinary staging hosting release is changed. Revert this
source commit on the same branch and publish again to roll back.
