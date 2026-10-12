# My Progress: compact dashboard layout

## Final experience

- Replaced the oversized headline and accuracy hero with four compact metric cards: answered questions, measured accuracy, current streak and recent timed-answer pace.
- Overview and Recent answers tabs keep the default page shorter. Tabs support arrow keys, Home and End, and expose the selected panel accessibly.
- Added an SVG trend from the most recent supplied answers in chronological answer order. Every point reports a rolling window of up to five actual answers. Pointer selection and 44px previous/next controls expose the measured count and percentage; sparse histories show an empty state instead of a fabricated trend.
- The trend measures its container width, preserving readable labels and using available space on desktop and mobile.
- One revision focus uses the existing measured topic/subject selection and opens the subject library through existing access rules.
- Compact illustrated subject rows retain sample sizes, early-sample labels, sorting and expansion.
- Real seven-day local-calendar activity and optional topic/pattern details remain available.
- The separate recent-answer panel retains mistake filtering and history expansion. Its links explicitly open subject libraries, not exact-question replays.
- Matched the loading skeleton, retained reduced-motion support and independently readable light/dark artwork and text colors.

## Scope and checks

No backend, persistence, subscriptions, access rules, scoring or navigation-placement changes. No estimated readiness or fabricated improvement score was introduced.

TypeScript lint and student build passed. All 396 frontend tests in 48 files passed, including actual rolling-window calculations, unknown/sparse data, keyboard trend inspection and keyboard tabs. Component browser checks passed at 320, 390, 768, 1024 and 1440px in both themes, without horizontal overflow or uncaught JavaScript errors. Built full-app checks passed at 390 and 1440px in both themes, including refresh and mobile bottom-navigation clearance. Desktop light and mobile dark screenshots were visually reviewed, with a second review after the chart-width correction.

Browser checks used synthetic activity and mocked sessions/API responses; live account data, OAuth and physical devices were not tested. Publish only on the isolated staging-redesign preview. Revert this source commit and republish that preview for rollback.
