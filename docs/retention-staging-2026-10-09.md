# Daily preparation experience — staging

## Product hypothesis

Learners return when a short session creates useful progress and the next step
is clear. The shared desktop/mobile Home panel connects a short PYQ session,
recent mistakes, topic revision, current affairs, and concept clarification.

## Implemented

- Sessions of up to 10 questions, respecting the remaining daily target.
- Local-calendar daily counts, matching the existing attempt statistics.
- Seven calendar days of actual practice activity, including empty days.
- Revision suggestions below 70% accuracy only after five topic attempts.
- Recent mistake excerpts, explicitly labelled as excerpts rather than complete
  questions. Subject exploration uses the existing subject feed.
- Completed goals lead to performance review. Opening Home no longer triggers
  confetti on its own.
- Responsive styling, keyboard focus, progress accessibility, reduced motion.
- `preparation_action` analytics: practice, revise_subject, dashboard,
  current-affairs, ai-copilot. No question text is included in these events.

## Limits

The existing UserStats are device-local and combine exams. The panel labels
daily progress “Across all exams”; topic recommendations are not exam-specific.
It does not claim server synchronization, spaced-repetition scheduling, exact
mistake replay, or completion merely because someone clicked a shortcut.
The recent question excerpt may differ from the suggested revision topic.

## Staging acceptance

Check at phone and desktop widths, light/dark themes, and reduced motion:

1. New account: a clear first task, zero real progress, no invented weakness.
2. Returning account: selected commission starts a short practice queue.
3. Answer questions and return Home: progress and recent mistakes update.
4. With 17/20 answers, the panel requests 3 questions, not another 20.
5. With 20/20 answers, the primary action opens the dashboard.
6. Revision opens the subject feed; Current Affairs and AI open their views.
7. Refresh after midnight: panel dates roll over using device-local time.
8. Switch accounts and check each account's existing stats/preferences.
9. Exercise network failure and empty commission queues through existing
   practice error handling.

## Measure before production promotion

Use staging for functional testing; it has no representative member cohort.
After approval for a measured production rollout, compare activated learner
cohorts over at least two weeks: next-day and seven-day return with a question
attempt, first-session completion, and practice-to-review usage. Count actual
attempts as activity; clicks alone do not establish learning or retention.
Pair action events with existing attempt data; analytics configuration must be
enabled in the deployment. Avoid claims of improvement until measured.

Promote this change selectively after real-device staging acceptance. Keep
production SEO, study materials, and unrelated staging features independent.
