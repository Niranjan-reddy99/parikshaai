# Illustrated study-club website — 23 October 2026

## Scope and release boundary

The user requested a substantial website redesign, selected the **expressive, illustrated study-club** direction and confirmed that production must retain its existing question mode. Source work stays on `staging-redesign`; selectively publish the design to `staging`. **Do not merge staging's AI chat or Explainer Mode into main.** This release does not modify main, API routes, AI generation, authentication, payments, premium entitlements or database schema. It introduces no project dependency.

This release covers the public website and signed-in **desktop Home** workspace. The public website is responsive at phone/tablet sizes. The recently agreed native/mobile Home layout and its floating AI capsule are preserved. Other authenticated pages keep their existing layouts and behaviour; this is not a claim that every platform screen was rebuilt.

## Public website

- Rebuilt the page around one standalone visual system (`website-redesign.css`), replacing its dependency on four overlapping landing CSS layers. Warm paper tones, teal accents, Manrope typography, notebook details and a coherent dark theme.
- New original inline SVG aspirant characters, avatars, stationery, study illustrations, notebook covers and revision graphics. No competitor assets or external illustration requests.
- New hero with a working, explicitly illustrative Polity question. Answers reveal original reasoning, identify the correct choice and can be reset. It never calls AI, stores an attempt or invents learner progress.
- Rebuilt the practice/review/revision journey, feature cards, keyboard-operable exam explorer, revision library, walkthrough, pricing, FAQ, closing invitation and footer.
- Preserved existing public route metadata, schema/canonicals, catalog-supplied counts, legal/study-material links, sign-in/upgrade callbacks and lazy video playback. Unknown catalog counts remain absent. Pricing still comes from the existing shared plan definitions.
- Native IntersectionObserver reveals, finite pencil/sparkle effects, chart drawing, interactive answer feedback and hover/press effects. The public components use CSS/SVG and React rather than pulling in the larger animation engine. Animations respect reduced motion, and the critical heading is visible immediately.

## Desktop Home

- Replaced the fragmented presentation with an illustrated daily-focus card, actual goal progress, six keyboard-accessible subject cards, commission library and compact progress/week/news sidebar.
- Preserved daily goal storage, remaining-question session sizing, completion routing, catalog data and library fallbacks. Accuracy is weighted from actual attempts; expired streaks display zero. No invented activity or guessed question weightage is displayed.
- Improved settings dialog focus, Escape handling, focus restoration, focus wrapping, touch targets and small-height scrolling.

## Verification

- **462 frontend tests passed in 63 files.** Includes new sample-answer/reset logic, keyboard exam selection, authentication-loading guard and settings persistence/focus tests; existing daily-goal tests continue to pass.
- Type checking, learner production build and admin build passed after removing temporary review fixtures. No package/lockfile changes.
- **20 paired website/Home scenarios** in local Chromium: 360×800, 393×852, 768×1024, 1024×768, 1440×1000; light/dark; normal/reduced motion. Checked no horizontal overflow/page errors, sample answers, exam keyboard controls, mobile-menu Escape/focus, FAQ, theme, sign-in callbacks, goal settings, subject and current-affairs routing.
- Axe automated WCAG 2 A/AA and 2.1 AA checks: **zero reported violations** across public website and Home in light/dark mobile previews. Automated checks do not replace manual screen-reader testing.

### Local mobile Lighthouse comparison

| Metric | Previous public page | Redesigned public page |
| --- | ---: | ---: |
| Performance | 63 | 97 |
| Accessibility | 95 | 100 |
| Best practices | 100 | 100 |
| SEO | 100 | 100 |
| First contentful paint | 2.7 s | 2.0 s |
| Largest contentful paint | 3.5 s | 2.3 s |
| Total blocking time | 1,180 ms | 0 ms |
| Cumulative layout shift | 0 | 0 |

Lighthouse 12.8.2, local **production-built isolated previews**, same Chromium/mobile simulation and compressed static server, sequential runs. External Google font and YouTube thumbnail requests were blocked consistently for both pages. The before preview uses the prior committed LandingPage. These numbers are a controlled design comparison, **not a live-site, authenticated API, physical-device or 60fps certification**. Actual hosting/network/font delivery can differ. Temporary audit tools were installed under `/tmp`, not added to the app.

## Publication and rollback

Prepare separate public-site and desktop-Home source commits, then selectively integrate those changes into staging. Verify Firebase's recorded release commit before reporting publication. Main and existing customer memberships remain untouched. The release is enabled by the staging branch deployment; reversing these design commits restores the prior presentation without a database migration or payment setting change.
