# Public website redesign — 2026-11-02

## Scope and reference

The user requested a substantial, professional website redesign, first on staging, using Selectionway as a quality reference. Both Selectionway public host variants returned a proxy CONNECT 403 in this environment. Its layout could not be verified; no claim is made that it was inspected successfully. No competitor content, artwork or implementation was copied.

This release replaces the public landing composition, retaining ParikshaGPT's teal brand and the existing app entry points. Signed-in Home, bottom navigation, practice/exam navigators, authentication, payment processing and backend contracts are not redesigned here. The only shared styling change darkens the install button's default/hover teal to meet text contrast requirements on desktop and mobile.

## Result

- Consistent typography, restrained borders and spacing, responsive header and clearer hero with primary free-paper action.
- Original interactive inflation concept sample: real radio controls, practice/exam preview states, answer explanation, correct/incorrect feedback and reset. Explicitly illustrative; no invented learner results or official question provenance. Runs locally without AI/API costs.
- Searchable exam cards for existing public UPSC, APPSC, Telangana and police routes, including empty search recovery.
- Original inline SVG practice and exam illustrations, three-step preparation routine, and lightweight motion with reduced-motion support.
- Existing six study-note resources and up to three published magazines in the same library; coming-soon state respected. Magazine metadata loads near the viewport and failures preserve the static notes.
- Existing click-to-load video, free and paid plan actions, FAQs and useful footer destinations.
- Fresh supplied catalogue evidence only. Bundled stale counts do not become marketing statistics. No fabricated testimonials or social proof.
- Scoped `pw-` CSS avoids existing progress-page class collisions. Light/dark themes, visible focus, skip link, native FAQ controls and labelled form elements included.

## Verification

- `npm run lint`: passed (TypeScript).
- `npm test`: 75 files, **540 tests passed**.
- `npm run build`: passed, including 8 static SEO pages. Inert Supabase placeholder configuration; magazines enabled and paid magazine sales disabled for local integration checks.
- Mocked Playwright integration at **320, 360, 768 and 1440 px**: correct/incorrect sample answers and reset, exam search and clearing, mobile menu Escape/focus, lazy magazine list, all six notes plus a magazine, study-material deep link, pricing intent/sign-in modal, FAQ, light/dark rendering, no horizontal overflow and no uncaught page errors.
- Production-build visual review completed for desktop/mobile and light/dark. Final accessibility audit corrected muted label contrast, link accessible names and shared install-button contrast.
- Tests do not establish live OAuth, payment success, AI generation, live catalogue/database or Render availability. No real purchase or login was performed.

### Lighthouse before and after

Lighthouse 12.8.2, Chromium, default simulated mobile throttling, localhost production builds, same CLI settings, sequential runs. Google Fonts, YouTube/thumbnail and Supabase/Render endpoints were blocked for both runs; this isolates the frontend and does **not** represent hosted-network measurements. Before served from a saved original build via Python's static server; after via Vite preview. Both are local uncompressed responses; server differences and normal run variance limit precision.

| Category | Before | After |
| --- | ---: | ---: |
| Performance | 46 | 60 |
| Accessibility | 94 | 100 |
| Best practices | 100 | 100 |
| SEO | 100 | 100 |

- Largest contentful paint: 18.8 s → 9.1 s.
- Total blocking time: 370 ms → 60 ms.
- Layout shift: 0.015 → 0.
- Landing JS + CSS: **120,949 → 73,916 bytes raw**, **28,548 → 18,525 bytes gzip**. These are landing chunks, not the entire application transfer.

Performance is improved but still below a good mobile target. The existing shared application boot and mobile stylesheets remain substantial; this release does not claim the whole application's loading problem is solved. Automated accessibility 100 is not a substitute for assistive-technology/manual testing.

## Configuration and publication

No new dependencies, paid services, database migration or new payment activation. This is the default public layout once this source is deployed. Existing `VITE_MAGAZINES_ENABLED` and `VITE_MAGAZINE_SALES_ENABLED` continue to control magazine listing and paid PDF calls to action. No new feature-flag switch is required for the public composition.

Source remains on `staging-redesign`; only this release's files are selectively integrated into `staging`. Production `main` is excluded. At pre-publication verification, hosted staging's `release.json` still identified **c99a1a29eda55e1a6cdb7340a8e787943e6092fb (2026-10-28)**, behind the staging source. GitHub Actions log access was denied in this session and no usable Firebase deployment credential is available. Source push alone is not evidence of successful publication. The user was asked for the newest failed deploy step's error; no error text has been provided yet.

Review artifacts: `/workspace/attachments/public-website-redesign-2026-11-02/` contains desktop/mobile captures, browser-check results and Lighthouse JSON reports. These are local preview artifacts, not proof of hosted deployment.
