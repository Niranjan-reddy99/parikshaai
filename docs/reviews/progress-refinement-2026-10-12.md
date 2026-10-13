# My Progress: visual and usability refinement

This follows feedback that the first redesign felt too plain, insufficiently useful and repetitive.

## Changes

- Rebuilt the summary around a measured accuracy ring, a stronger typographic hierarchy and three compact activity metrics. The ring uses actual subject-answer accuracy, not predicted exam readiness; unknown accuracy remains unknown.
- Replaced subject initials and long rows with six illustrated subject cards. Reused original subject artwork, with independent light/dark theme colors and functional subject-library actions.
- Added a native subject-sort control for most-practised versus lowest-accuracy order, so a learner can find areas needing attention.
- Gave the measured revision suggestion one compact position between the summary and subject section.
- Simplified the weekly chart with a visible weekly answer count and real local-calendar activity bars.
- Reduced the initial recent-answer list to three questions. All recorded recent questions remain accessible through expansion, and the mistakes filter is retained.
- Added recent-answer accuracy inside the optional insights disclosure, explicitly named as a different sample from overall accuracy. Timing, topic and pattern insights remain optional.
- Updated the loading skeleton. Ring, activity-bar and card feedback animations honor reduced-motion preferences.

## Scope and validation

No backend, scoring, subscription, storage, navigation placement or access-control changes. The existing stats provider continues to supply practice data; subject-library actions keep the existing access restrictions. Recent-question actions do not promise an exact question replay because those records lack stable question IDs.

- TypeScript lint and student build passed.
- All 392 frontend tests in 47 files passed, including subject sorting/actions and distinct overall/recent accuracy samples.
- Mocked component browser checks passed at 320, 390, 768, 1024 and 1440px in both themes: expansion, sorting, history filtering, optional details and empty state; no horizontal overflow or uncaught JavaScript errors.
- Built full-app checks passed at 390 and 1440px in both themes, including reload and mobile navigation clearance.
- Desktop light and mobile dark screenshots were visually reviewed.

These browser checks use synthetic activity and mocked sessions/API responses, not live account data. Publish only to the staging-redesign preview; roll back by reverting this source commit and republishing the preview.
