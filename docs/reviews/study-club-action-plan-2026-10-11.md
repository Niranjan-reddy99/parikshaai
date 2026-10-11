# ParikshaGPT: a practical product and marketing plan

The goal is to help an aspirant understand the product, finish a useful first
session, and return to practise again. Visual polish supports that goal; it
does not replace distribution or a reliable learning experience.

## 1. Make the first session obvious

Implemented in this visual batch: self-hosted Outfit typography on desktop and
mobile, notebook-style cards, a study companion on home, distinct notebook
and timer illustrations for mode choices, and reduced-motion-aware interactions.
The daily panel shows the next session size, a practice/review flow and bars
for actual recent activity; it does not invent streaks or completion.
Question/session navigator layouts, bottom navigation, subscription checks,
answering, scoring and saving behavior remain as implemented before this batch.

Next acceptance check: ask five real aspirants to choose their exam, start a
free paper and answer their first question without guidance. Record where they
hesitate. Resolve those specific obstacles before adding more menu items.

## 2. Make one offering recognizable: Daily 10

Proposed product priority, not a completed new feature: ten official PYQs for
the selected exam, a transparent completion summary, explanations, and one
evidence-based revision suggestion. The current short-session practice and
preparation panel provide a starting point. A consistent daily question set,
cross-device completion, a shareable result and reliable return/resume behavior
still need their own implementation and review. Honor existing free/paid access
rules; do not promise unrestricted paid content or invent weak-topic findings.

Success measures: first-session completion, repeat practice within seven days,
and how often students follow the revision suggestion. Establish a measured
baseline before setting growth targets.

## 3. Show the experience to the right people

Use one message: “Practise official PYQs. Understand mistakes. Know what to
revise next.” Record a short mobile demo that shows this complete loop.

Start with the exam community where the founder already has access. Publish
three helpful PYQ/explanation posts and one product walkthrough each week;
link to the relevant exam page and its existing free-paper entry point. Get
permission before posting in communities. Track each campaign with UTM tags.
Improve readable exam pages and answer-focused content for search; avoid
unverified rankings, testimonials or promises of exam success.

Compare visitor-to-first-session completion and seven-day returns weekly.
Expand distribution once newcomers can finish the first session and existing
students are returning. Broad advertising before that point risks buying
visits that do not become active learners.

## Scope and release

All work here stays on `staging-redesign` and its isolated hosted preview.
The user is handling question/scoring, pagination and saving repairs separately
on `main` through Antigravity; this batch does not duplicate those changes.
Reconcile and test those changes explicitly before any future production release.
Rollback this visual batch by reverting its source commit on this branch and
allowing the preview workflow to rebuild. No database rollback is needed.

Validation: 327 existing frontend tests, TypeScript check, student build, local
browser checks of practice/mock/results at 320/390/768/1024/1440px, and 24 review
tile checks across desktop/mobile and light/dark themes. Authenticated local
screens use inert users and mocked integrations; live OAuth, payments, database
persistence and real-device behavior are not established by those fixtures.
