# My Progress redesign

## Experience

- One responsive page shared by desktop, mobile browser, installed PWA and native app; existing navigation positions remain intact.
- Clear My Progress heading, a restrained original notebook illustration, and a compact practice summary.
- Accuracy, answered questions, subjects practised and current streak each appear once in the summary.
- Subject bars show their answer counts, with an early-sample label below five answers. A revision suggestion appears only for measured accuracy below 70%; it opens the subject library, not an arbitrary paper or an unavailable exact-question review.
- The last-seven-days chart uses local calendar dates and real activity counts; zero-activity days have no filled bar.
- Recent answers can be filtered to mistakes, with an optional expanded list. Only the supplied recent-question trail is shown, not claimed as complete history.
- Pace, topic accuracy and question patterns remain available in an optional disclosure.
- Empty accounts get one Find a paper action. Accounts without subject results show unknown accuracy rather than an invented zero.
- Removed the heuristic exam-readiness score and repeated recommendation sections. Practice accuracy is not presented as an exam score.
- Matching loading skeleton, visible keyboard focus, 44px controls, readable theme-specific text colors and reduced-motion support.

## Data and scope

No backend endpoints, migrations, subscriptions, scoring, persistence or access rules changed. Existing App stats hydration still supplies local/server practice data. The view calculates accuracy from subject-tagged answers and names that denominator when it differs from the recorded total. A streak last active before yesterday is shown as expired. Recent-answer records do not contain stable question IDs, so their actions open the corresponding subject library rather than promising exact-question replay.

## Validation

- TypeScript lint and student build passed.
- All 390 frontend tests in 47 files passed, including 13 new progress tests for missing data, denominators, focus selection, local calendar dates, stale streaks, history filters and navigation fallback.
- Component browser checks passed at 320, 390, 768, 1024 and 1440px in both themes: no horizontal overflow or uncaught JavaScript errors; subject expansion, history filtering, disclosures, navigation and empty state verified.
- Built full-app checks passed at 390 and 1440px in both themes, including page refresh and clearance above mobile bottom navigation.
- Visual review completed for desktop light and mobile dark. Representative text-color contrast pairs exceeded 4.5:1.

Browser checks used mocked sessions, API responses and activity fixtures. They did not test live account statistics, OAuth, database writes or physical devices.

## Release

Publish staging-redesign to its isolated Firebase preview. Production remains unchanged. Roll back by reverting the source commit on staging-redesign and republishing that preview.
