# Home Prep Plan and Progress Signals

The user requested restoring the Prep Plan and Progress Signals presentation
shown in their production screenshot. Changes remain on staging-redesign and its
redesign preview. The existing main practice card, browsing, colors and navigation
remain intact.

A shared HomePrepSignals component supplies both mobile and desktop cards:
- Prep Plan: Tune Today’s Focus, saved commission and daily target, strongest
  subject, needs-work subject, and Update goals opening the existing settings.
- Progress Signals: seven local calendar days with real activity ticks and today
  outlined, total answered, weighted accuracy, current streak, and today's goal.
- Subject comparisons require at least five answers per subject; insufficient
  samples show an explicit empty label. Needs-work identifies the weakest of at
  least two eligible subjects below 70%, otherwise no gap is claimed. Expired
  streaks display zero; no-answer accuracy displays a dash.

Desktop layout uses a 280px right column when available content width is at least
900px. Below that it stacks; intermediate widths show the two summary cards side
by side. Mobile places the stacked cards after browsing, preserving one primary
practice action. Theme variables keep both light and dark modes consistent.

Validation: TypeScript, 358 tests across 40 suites, and student build passed.
Four new tests cover empty data, weighted accuracy/sample filtering, avoiding a
fabricated weak subject, local-date activity and expired streaks. Mocked Chromium
checks at 320, 390, 768, 1024 and 1440px cover both themes, empty/history/goal-done
states, absence of horizontal overflow, right-column placement, and Update goals
opening and persisting the existing preferences. Desktop and mobile screenshots
were inspected. Live authentication/database integrations were not exercised.

No backend, subscription, scoring or attempt-persistence changes. Roll back by
reverting this source commit on staging-redesign and republishing its preview.

Follow-up: removed the Home recent-mistake card on both layouts at the user's
request. The existing My Progress view remains available. Moved the mobile main
card's daily-goal text styles out of the removed revision stylesheet. TypeScript,
student build and mocked mobile/desktop Home checks passed for this removal.
