# Current Affairs reference workspace — 12 October 2026

Scope: staging-redesign and its isolated Firebase preview. The user requested the supplied news-list reference structure, including the practice tab and progress sidebar. Production and ordinary staging remain excluded.

## Behavior

- Daily News Analysis / Practice tabs replace the decorative page header. Tabs support keyboard arrows and expose their active panel.
- Edition arrows and a date selector navigate loaded editions in descending chronological order. Source buttons reflect actual loaded publishers. Search, saved filtering and exam/paper controls are inside Search & filters.
- News rows use topic / GS / Prelims badges, subject icons, a short summary and a direct reader chevron. Per-story bookmarks, sourced article quizzes and shorts remain available.
- The desktop sidebar contains an edition MCQ entry point and an interactive month calendar. On smaller screens it stacks beneath the reading column. The top Practice tab remains directly accessible on mobile.
- Practice runs only quizzes with a nonempty question, at least two nonempty text options and a valid answer index. Submissions show feedback, then advance to the next question and an actual session score. These quizzes are separate from exam scoring, attempts and paid PYQ access.
- Calendar dates are enabled only when their editions are loaded. Reading or partial quiz activity means In progress. MCQs attempted means all available MCQs for that date have been submitted, regardless of correctness; it does not claim mastery.
- Submitted quiz IDs are saved in a browser-local key scoped to the current user ID passed by App. Refresh restores attempted status; it does not recreate a score or selected answers. Storage failure produces a visible visit-only notice.
- Existing saved/read article ID stores remain browser-local and unscoped, as before; the change does not migrate, delete or duplicate articles. The calendar's reading marks inherit that existing behavior. There is no cloud sync.

## Validation

- TypeScript passed; 376 frontend tests in 45 files passed. New cases cover wrong/right feedback, actual session totals, invalid answer-key exclusion, partial/all calendar status, unavailable dates, chronological month navigation and quiz-ID restoration/isolation across user IDs.
- Student build and eight public SEO pages passed. Existing large root-bundle warning remains.
- Chromium checks at 320, 390, 768, 1024 and 1440 widths: light/dark layouts, desktop sidebar alignment, source/search controls, full reader quiz, five-question practice completion, stored IDs, calendar status, shorts and no horizontal overflow.
- The smallest shorts view exposed a bookmark selector leaking from list rows. That selector is now restricted to news rows; the five-width checks pass after the fix.
- Built-app tests use fixture auth/API responses; live OAuth, backend writes and production data were not exercised. The previous continuous startup and deep-link behavior are preserved.

## Content and rollout limits

The preview retains the verified PIB edition dated 11 October 2026. Publisher selectors do not invent The Hindu or Indian Express editions. Automated daily ingestion remains separate work. No fake participant count, avatars implying participation, or populated progress dates were added.

Publish through the existing staging-redesign workflow. Verify the exact source SHA in the workflow's saved preview record before reporting publication. An explicit branch fetch writes FETCH_HEAD; read FETCH_HEAD rather than assuming origin/staging-redesign was updated. Rollback is a source revert and preview republish; no schema or data migration is required.
