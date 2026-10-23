# AI study welcome and Home shortcut — 23 October 2026

Prepared on `staging-redesign` for selective staging publication, following the user's mobile screenshots and request. ParikshaGPT retains its own colours, navigation and identity. No competitor assets, book covers, copy or code were used.

## Changes

- Replaced the empty AI screen's prominent exam/model controls with three study actions: understand a concept, practise questions and revise a topic. These are shortcuts into existing modes, not new backend capabilities.
- Each action selects the existing mode, prepares an editable example prompt and focuses the composer. Nothing is sent until the learner submits. The selected exam remains unchanged.
- Moved exam selection into an accessible Study settings disclosure alongside the existing mode/model controls. It starts collapsed on phones, remains available during conversations, and reports the selected exam/mode in the summary.
- Reduced the welcome branding, shortened the placeholder, used Manrope and clearer type hierarchy, and added three original inline SVG study illustrations. Light/dark colours, keyboard focus, responsive layout and reduced motion are supported.
- Changed the mobile Home shortcut to a centred filled teal pill. Existing visibility-triggered entrance, shimmer and sparkle finish within five seconds; reduced motion disables them. It remains in document flow, avoiding content/navigation overlays.
- Removed unverified per-query prices from model tooltips. Provider selection and request handling are unchanged. No dependency, backend, database, payment, premium entitlement or production changes.

## Validation

- 455 frontend tests passed in 61 files. New tests cover preparing prompts without sending requests, mode switching, exam preservation and input focus.
- Type check, learner build and admin build passed; diff whitespace check passed.
- Local Chromium tested the actual AI component in an isolated fixture: 20 combinations of 360×640, 393×852, 430×932, 844×390 and 1280×800, both themes and normal/reduced motion. Verified no horizontal overflow/page errors, mobile settings initially collapsed, exam/mode selection, editable prompt actions and reachable input.
- Separate Home fixture verified the pill's target size, AI navigation, shimmer, animation completion and reduced motion.
- Temporary fixtures were removed before final type checking/builds. These checks do not certify physical-device keyboard behaviour, live AI responses, external font delivery, authenticated full-app flows or measured 60fps. No live AI requests were made. Staging publication is verified separately from a Git push.
