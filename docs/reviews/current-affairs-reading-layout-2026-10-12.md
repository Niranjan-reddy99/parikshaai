# Current Affairs reading layout

## Changes

- Added a visible Current Affairs heading and a short description.
- Removed the calendar and edition-practice promotional sidebar. News uses the full reading column.
- Added original SVG illustrations for polity, economy, environment, science, defence, international affairs, history and general news. The list and shorts share the artwork.
- Added distinct subject, GS and Prelims badges, with readable light and dark theme colors.
- Simplified spacing, typography and controls, with visible keyboard focus, 44px controls and reduced-motion support.
- Retained the on-demand Practice tab, article quizzes, reader saving, Saved filter, source attribution, edition selection, search and shorts.

## Content and persistence

This change does not add news, enable scraping, change bookmark storage, modify subscriptions, or write to the database. The preview retains its explicitly dated five-story PIB edition. Bookmark and read state remain browser-local article IDs. Practice attempt IDs remain scoped to the user in browser storage; exam scores are unaffected.

## Validation

- Frontend lint passed.
- All 377 frontend tests in 45 files passed. Removed tests for the retired calendar; added heading, artwork and absent-sidebar coverage and adapted persistence assertions to the retained Practice tab.
- Student build passed using inert fixture credentials and the curated-preview flag.
- Browser fixture checks passed at 320, 390, 768, 1024 and 1440px in light and dark themes, with no horizontal overflow.
- Verified search, reader saving and Saved filtering, article quiz feedback, the Practice runner and stored attempt IDs, and shorts.
- Visually reviewed desktop light and mobile dark screenshots.

These are local and mocked frontend checks. Live authentication, database writes, payments and physical-device testing were not part of this UI change.

## Release scope

Publish only from staging-redesign to its isolated Firebase preview. Production remains unchanged. Roll back by reverting this source commit on staging-redesign and republishing the preview.
