# Current Affairs news list and continuous startup — 12 October 2026

Scope: staging-redesign and its isolated Firebase preview. Production and ordinary staging are excluded.

## Confirmed causes

- `index.html` supplied an inline, horizontal boot card. `src/App.tsx` replaced it with a different vertical logo, progress bar and caption while AuthProvider restored the session. The boot CSS was inside #root, so React discarded it during mount.
- The history synchronization effect could replace a requested private URL with `/` while authLoading was true. Current Affairs was missing from both simple-view restoration lists, affecting direct links and back/forward navigation.
- The Current Affairs chunk was requested only after session restoration. Its previous layout emphasized an illustrated lead story and large cards rather than scanning headlines.

## Changes

- Initial HTML and React session restoration now use the same boot markup and styling. Inline boot styles remain in the document head after React mounts. Theme and reduced-motion styling apply to both states; generated SEO pages hide their boot placeholder only while static SEO content is present. No-JavaScript public content remains available.
- History synchronization waits for auth resolution. Both route-restoration lists include Current Affairs. The requested Current Affairs chunk preloads during session restoration; authentication and entitlement checks remain in place.
- Compact, consistent headline rows replace the lead illustration/card grid. Source buttons reflect actual loaded publishers. Search, edition selection, advanced exam/paper filters, device-local bookmarks, reading progress, direct quick checks and shorts remain functional.
- Dated curated provenance stays visible. No invented publisher feeds, participant counts or progress calendars were added.

## Validation

- TypeScript: passed. Frontend suite: 372 tests in 44 files passed, including a regression checking HTML/React startup parity and persistence of boot styles outside #root.
- Student build and eight generated SEO pages: passed. Existing large-bundle warning remains; this change does not claim instant cold starts.
- Chromium news list/shorts/reader/quiz QA: 320, 390, 768, 1024 and 1440 widths; light/dark, no horizontal overflow, valid source links, answers/explanations and shorts return position.
- Simulated failed published-feed request: curated five-story edition remains readable at all five widths.
- Built-app QA with a held Supabase refresh response: 390 and 1440, both themes; one consistent boot screen, news chunk requested before auth resolution, correct news route/date afterward and on reload. This uses fixture sessions, not live OAuth.
- Delayed JavaScript public-page QA: 320 in both themes, initial navigation and reload; no flash of static SEO copy.

## Remaining limits

The staged content is a verified five-story PIB edition dated 11 October 2026. It is not automatic daily ingestion. Live OAuth/provider behavior and live user sessions were not exercised by the mocked checks. Existing browser-local bookmarks store IDs, not article copies; cross-device bookmarks are outside this task. Backend scoring, payments and attempt persistence are unchanged.

Rollback: revert this source commit on staging-redesign and let the existing preview workflow republish. No database migration or data repair is involved.
