# Working agreement

- The user designated `staging-redesign` as the branch for all ongoing changes.
  Keep source, configuration, tests, and documentation changes on this branch.
- `main` is live production; `staging` is the existing testing deployment.
  Do not merge into, push to, or deploy either branch unless the user explicitly
  changes this scope. Do not switch working branches without a user request.
- Preserve the existing colors and app typography during visual work. The user
  explicitly requested refining the public hero heading/font on 2026-10-11;
  heading typography changes scoped to that hero are authorized. Focus other
  visual improvements on illustrations, animations, transitions, and interactions.
- The user selected a playful study club direction: expressive aspirant avatars,
  notebook stickers, doodles, and interactive reactions. Preserve colors and
  app fonts; the public hero typography may be refined as requested above.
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
