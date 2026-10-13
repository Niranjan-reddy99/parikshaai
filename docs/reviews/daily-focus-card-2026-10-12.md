# Daily-practice focus card

Replaced the desktop ring/companion layout and mobile start card with one responsive component. Existing brand ink and teal are retained. The card has a concise practice action, a responsive aspirant companion with a short caption, and one daily-goal tracker with start, halfway and completion checkpoints. The companion celebrates only when actual answers reach the goal; hover/focus wave and button feedback honor reduced-motion preferences.

The desktop button previously said Resume practice even though it created a new commission practice set. It now states the actual short-set size, limited to remaining questions. The mobile first free-paper action is preserved. Completed goals still open My Progress. Existing goal editors and per-user preferences are retained.

Invalid stored goals fall back to 20. Completion now compares actual counts rather than a rounded percentage, preventing 199/200 answers from being announced as complete. Optional session callbacks have a usable question-library fallback. Answered counts still cover all exams and the tracker says so. No backend, scoring, subscription or database changes.

Validation: TypeScript lint and student build passed; all 403 frontend tests in 50 files passed. Browser fixtures covered 320, 390, 768, 1024 and 1440px in both themes, including zero/partial/complete goals, final one-question sets, free-paper routing and persisted goal editing. Built full-app checks passed at 390 and 1440px in both themes, including refresh and mobile-navigation clearance. No horizontal overflow or uncaught JavaScript errors were observed. Desktop dark and mobile light card screenshots were visually reviewed.

Browser checks use mocked sessions/API responses and synthetic activity, not live account or physical-device tests. Release only to the staging-redesign preview. Revert the source commit and republish that preview to roll back.
