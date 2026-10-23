# Staging mobile Home aligned with main — 23 October 2026

Reference: production `main` commit `ebfd9845163f801c2cbbc4cf914f730f9745d7f5`, specifically `src/views/HomeView.android.tsx` and its Android Home styles. Implementation is prepared on `staging-redesign` for selective integration into `staging`; this is not a production rollout or competitor-feature implementation.

## Result

- Restored main's mobile Home structure: greeting and exam selection, text-only practice card, compact Today/Accuracy/Streak strip for returning learners, subject shortcuts, and the selected commission's free-paper row.
- Removed the staging Home companion illustration and the additional preparation/progress panels. Desktop Home and its panels are unchanged.
- Scoped main's Manrope-first font family to mobile Home. Other screens keep their existing fonts. Existing Google font delivery remains unchanged; no new dependency or font asset was added.
- Kept staging's validated goals, local calendar-day activity, remaining-question session size, completed-goal behaviour, dynamic catalog counts and library fallback. Expired streaks remain zero rather than showing old stored streaks as current.
- Added a clearly labelled **Ask Pariksha** button within the normal page flow. It opens the existing AI screen and does not overlap content or bottom navigation.
- Its entrance, shimmer and sparkle start when the button first enters view. Each animation uses opacity/transforms and finishes within five seconds. `prefers-reduced-motion` disables all three. The observer disconnects after visibility and on unmount.
- Retained the previous mobile navigation/safe-area repairs and the AI-screen fixes. No backend, authentication, subscription, payment or database changes.

## Verification

- Focused Home integration suite: 8 tests passed, including the AI action, free-paper routing with the correct year, weighted accuracy, expired streak handling and visibility-triggered animation state.
- Full frontend suite: 452 tests passed in 61 files.
- `npm run lint`, `npm run build` and `npm run build:admin`: passed. No dependency changes.
- Local Chromium/Playwright: 64 layout/motion combinations passed across 360×640, 393×800, 430×932 and 844×390, new/returning learners, light/dark themes, reduced/normal motion, and browser/native-style shells. Also verified long-name wrapping and that animations stop. No page errors.
- Browser assertions covered content/navigation separation, simulated bottom safe areas, the in-flow AI action and keyboard activation, the restored Home sections, settings reachability and reduced-motion styles.

Browser checks used actual Home components and styles in a temporary fixture with a simplified shell/header. Native insets were simulated. No live login, AI requests, database writes, physical-device keyboard or 60fps measurement was performed. External font downloading was not certified by these local checks. The temporary fixture was removed before the final build checks.

The source change is limited to mobile Home, its existing stylesheet, tests and this record. Staging publication must be confirmed separately through the Firebase workflow's recorded commit; a branch push alone does not establish that the website or an installed APK has updated.
