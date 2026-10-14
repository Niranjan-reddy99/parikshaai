# Working agreement

- The user designated `staging-redesign` as the branch for all ongoing changes.
  Keep source, configuration, tests, and documentation changes on this branch.
- `main` is live production; `staging` is the existing testing deployment.
  Do not merge into, push to, or deploy either branch unless the user explicitly
  changes this scope. Do not switch working branches without a user request.
- On 2026-10-12 the user authorized incremental integration of staging-redesign
  into staging, stabilization and a staging push. This authorization excludes
  production. Ongoing redesign work remains on staging-redesign unless requested.
- On 2026-10-14 the user authorized gradual, one-feature-at-a-time fixes and direct pushes to main.
  Prepare and verify each main-based release independently. This excludes the new
  AI Chat/Explainer Mode and does not authorize bundling the whole redesign. Keep
  existing paid memberships intact; do not enable live payment processing without
  compatible schema/provider verification. Source work remains on staging-redesign.
- Preserve existing brand colors. On 2026-10-11 the user explicitly authorized
  changing app fonts and redesigning cards throughout the app in a playful,
  professional style. Keep bottom navigation and question/session navigators
  in their existing positions and preserve their behavior.
- The user selected a playful study club direction: expressive aspirant avatars,
  notebook stickers, doodles, and interactive reactions.
- Keep imagery suitable for adult exam aspirants. Distinguish practice with
  notebook/explanation cues and exams with timers. Avoid childish decoration
  and invented progress, streaks, or achievements.
- Do not silently merge the earlier `design/animated-onboarding` work into this
  branch; it is a separate saved feature.
- Verify changes with the relevant frontend/backend checks. Report local/mocked
  verification separately from live OAuth, payment, AI, database, and device tests.
- Backend unit tests use inert credentials and mocks. Never substitute live
  staging/production credentials into that suite.

Validation commands: `npm ci`, `npm run lint`, `npm test`, `npm run build`,
`npm run build:admin`, and `python -m pytest -q` from `backend`.

The current feature review and outstanding integration work are recorded in
`docs/reviews/staging-redesign-stability-2026-10-11.md`.
