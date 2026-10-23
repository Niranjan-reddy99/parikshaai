# Mobile layout repair — 23 October 2026

Scope: the Home screen, preparation summary, app navigation and AI screen shown in the user's staging Android screenshots. Source branch: `staging-redesign`. This is a responsive bug fix, separate from the competitor-feature audit and its unapproved Phase 2 proposals.

## Changes

- Bottom navigation remains at the bottom with the same five destinations, but occupies its own space in the flex layout instead of covering the content scroller. Its existing Android stylesheet owns the sizing and safe-area rules. Removed the corresponding oversized overlay-clearance padding and double status-bar inset in that stylesheet.
- Disabled the app-wide floating AI launcher. The Home screen now has an in-flow AI shortcut, and the existing navigation menu still provides AI access. The drawer's optional launcher uses a native button when enabled by another caller.
- Home uses bounded heading wrapping, a compact practice card, 44px or larger exam/settings controls and a smaller companion illustration. The free-paper and continue-practice callbacks remain unchanged.
- The preparation summary keeps its values and goal action, but removes duplicate chips and the decorative badge on phones. Compact rows replace nested large cards. Existing progress data and empty-state calculations are unchanged.
- Mobile AI uses all four visible exam choices in a two-column grid, keeps the composer immediately after the empty-state introduction, provides larger input/action targets and improves placeholder contrast.
- Short-height screens collapse mode/model options into a keyboard-accessible native disclosure. Focusing the input collapses those options; draft and selected mode remain intact. Returning to a taller viewport restores the full controls. Active conversations retain a separate scroller above the composer.
- Existing colours, fonts, navigation destinations, question handling, AI request parameters and payment/subscription behaviour are preserved. No dependency or database changes.

## Verification

- `npm run lint`: passed.
- `npm test -- src/views/AICopilotView.mobile.test.tsx src/views/HomeDailyFocus.integration.test.tsx src/components/HomePrepSignals.test.tsx`: 12 tests passed.
- Full `npm test`: final repeated run passed all 449 tests in 61 files. The first full run passed 448/449 with a failure in the unchanged leaderboard avatar-fallback test; all three leaderboard tests passed in isolation, followed by the full-suite pass. No assertions were removed or weakened and no leaderboard implementation was changed. This initial instability should not be described as a fixed avatar defect.
- `npm run build` and `npm run build:admin`: passed.
- `git diff --check`: passed.
- Local Chromium/Playwright: 40 component-fixture layout scenarios passed, with no page errors. Cases combined 360×640, 393×800, 430×932, 844×390 and 360×400 viewports; light/dark themes; browser/native-style shells; Home and AI screens. Checks covered navigation/content separation, simulated 20px bottom safe-area clearance, visible exam choices, minimum touch sizes, goal action reachability, AI option switching, input/send reachability and usable conversation space after a mocked response.

Browser verification used actual learner components/styles inside a temporary shell with a simplified header. AI responses were intercepted and mocked; no live AI, payment or database operations were exercised. Native status/navigation safe areas were simulated. Short-height viewports are keyboard-layout approximations, not proof of actual Android/iOS keyboard behaviour or physical-device performance. Temporary fixture source files were removed after verification.

No backend suite was run because no backend code changed. No Lighthouse score, 60fps result, live authentication flow, full-app navigation certification or physical-phone verification is claimed.

## Release status

Saved on the source branch only. These changes have not been merged into `main` or `staging`, pushed or deployed by this repair. The installed staging app continues to show the previous design until a separate staging release is published. If that app is a packaged APK, its release path also needs confirmation; a website deployment alone must not be assumed to update bundled native assets.
