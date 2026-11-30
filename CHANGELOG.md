# Changelog

Plain-language history of real changes to this project. Newest first. This only
records changes that affect what the app does, how safe it is, or how the codebase
is organized — not every commit.

## 2026-11-30 — on branch `staging`

### Fixed
- Every push to `staging` showed a failed "video review drafts" check, because that
  manual-only workflow used a setting GitHub does not allow at that level, so GitHub
  rejected the whole file. The setting now lives inside the job's steps, and the
  workflow still renders review videos the same way when run by hand.
- Staging website deploys had failed since 28 October because one automated test
  built a fake file object that the test runner could not read. The test now uses
  plain text, so staging can publish again.

### Changed
- The staging website may now use the new Google Cloud Run staging backend as well
  as the old Render one, and the staging backend deploys to Cloud Run automatically
  on every push to `staging`.

## Unreleased — on branch `feature/current-affairs-demo`

### Added
- A new Current Affairs feed: daily items tagged by GS paper/subject/topic using the
  same taxonomy as the question bank, an AI-written summary and "prelims angle" per
  item, and an "Asked before" link on any item that matches an existing PYQ closely
  enough in meaning — tapping it jumps straight into practice mode for that question.
  Real content, pulled from PIB's official press-release feed and run through a
  relevance filter (routine notices and ceremonial items are dropped, not shown),
  not placeholder text.
- Behind the scenes: every existing staging question now has an AI-generated
  "meaning fingerprint" (embedding) stored alongside it, which is what makes the
  "Asked before" matching possible — a new current-affairs item is compared against
  all of them to find genuinely related past questions, not just keyword matches.

## Unreleased — on branch `staging`

### Fixed
- Two endpoints could leak real answers for paywalled premium papers to a free or
  logged-out-of-subscription user. `GET /practice` only restricted premium papers
  when a specific commission was requested — asking for questions without one (or
  for a commission with no free paper configured) skipped the premium check
  entirely, and the endpoint was also including the raw answer field in every
  response instead of stripping it. `POST /reveal-answers` (used after submitting
  an exam) never re-checked whether the requester's subscription still covered a
  question's paper, so a free account holding onto question IDs could pull real
  answers for premium content. Both now apply the same paper-access filter the
  read-only question endpoints already used correctly, and `/practice` strips
  answer fields from its response.
- Logged-out visitors on mobile Chrome (not the installed app) were skipping the
  full marketing landing page entirely and landing straight on a bare "Continue
  with Google" screen — the same compact screen the installed PWA/native app
  shows on purpose. The check that picked between them was based on screen width
  alone, which doesn't distinguish "narrow browser tab" from "installed app."
  Now only the actual installed app (Capacitor native, or a PWA running in
  standalone display mode) gets the compact screen; a normal mobile browser tab
  sees the same full landing page a desktop visitor would. Matters most for
  first-time visitors from shared links, who'd otherwise see no context for
  what the app even is before being asked to sign in.
- Load-tested the backend with 50-100 concurrent users hitting answer-submission and
  the leaderboard at once (no login in the mix, just the core features) and found it
  falling over badly — 19-37 second response times, and at 100 concurrent, a third of
  requests failed outright. Root cause: when many people asked for the leaderboard at
  the same moment, each one independently redid the same database work instead of one
  request doing it and the rest sharing the answer — so 50 people checking at once
  meant 50x the work instead of 1x. Same problem for looking up display names. Also,
  answer submissions were re-checking "who is this user" against the database on every
  single request, even though that almost never changes after someone's first login.
  After fixing all three: the 100-concurrent failures are gone entirely (0% now, was
  32%), and response times dropped roughly 2-3x across the board. Confirmed with a
  real before/after load test against staging, not just code review.
- A follow-up attempt to squeeze more concurrency out of the backend backfired: raised
  the internal limit on how many requests can run at once from 40 to 100, expecting it
  to help since these requests mostly just wait on the database rather than doing heavy
  computation. Load-tested it and it made things worse instead — 50-concurrent latency
  went from 5.7s to 20.8s, plus new timeouts that weren't there before. The free hosting
  tier only has a sliver of CPU (0.1 of a core); even "just waiting" requests carry a
  little real CPU cost, and 100 threads fighting over that sliver lost more time to
  switching between each other than they gained from running in parallel. Reverted to
  the safe default, now adjustable without a code change (via an environment variable)
  for whenever the hosting plan actually has more CPU behind it.
- Match-the-following tables (e.g. "Match List I with List II") could squeeze short
  values like years down to one digit per line on phones, when the paired List I
  text was much longer. The two columns now keep a fixed 62/38 width split instead
  of letting content fight over space, with font size and padding easing down
  slightly on narrow screens. Also removed an Android-only CSS rule that had been
  silently collapsing table columns to zero width in the native app.
- Changing your display name on the Profile page would look saved, then silently
  revert back to your Google account's real name the next time you logged in.
  The save and the on-load read both used Supabase Auth's own `full_name` field,
  which Google re-syncs from your account on every single sign-in — so a custom
  name never actually survived a re-login. Display name now lives in the app's
  own profile table instead: once you set it, nothing but you can change it again,
  and the default before you ever touch it is your email handle, not your Google
  account's real name.

### Changed
- PostHog was recording session replay for 100% of sessions with input masking off —
  costly (replay is billed separately and heavier than regular events) and a privacy
  gap (anything typed into a form was captured unmasked). Now samples ~15% of sessions
  and masks input fields by default.

## 2026-08-05 — merged to `main`, live in production

Everything below (this section plus the two after it) was developed on `staging`
over the past several days and merged to `main` today in one release, including
the full backend restructuring described further down.

### Added
- A "Mark for Review" bookmark button in exam mode, like standard CBT exam apps.
- A loading screen with cycling status text for the ~3 second gap after
  submitting an exam, instead of leaving the screen looking frozen.
- A shared, gradient-ring loading spinner and a chat "typing dots" indicator,
  replacing about 20 separate ad-hoc spinner implementations across the app
  with one consistent, more polished look.
- A pulsing "live" dot on the Active/Set-up status badges (leaderboard exam
  cards, homepage prep-plan card).
- A level badge on the mobile Profile page avatar, and color-coded Level/
  Streak/Accuracy metric cards (amber/orange/blue) instead of uniform teal.

### Fixed
- Practice mode: clicking "Next" while an answer was still being verified
  could make the following question show up as already answered (or stuck
  on "explanation loading"), even though nothing had been selected there
  yet. The verify/loading flags weren't tied to a specific question, so a
  late-arriving response from the question the user had already left could
  land on whatever question was now on screen.
- The Premium page's plan cards (6 Months / 12 Months) had no visible
  border, background, or rounded corners at all — a leftover inline style
  reset was silently cancelling every bit of CSS meant to style them,
  which is why they still looked broken after earlier styling attempts.
  Redesigned the pricing cards and benefits list while fixing this.
- Three mobile exam-mode bugs that looked unfixable because earlier attempts
  edited the wrong stylesheet: the real rules for phone-width exam mode live
  in a separate, more specific stylesheet that overrides everything else.
  The "Mark for Review" button was being force-hidden by a rule that
  accidentally lumped it in with unrelated tag-overflow logic; the question
  navigator's number buttons had no dark-mode styling at all, so they stayed
  stuck on a near-white background with barely-visible numbers; and the
  bottom Previous/Navigator/Next bar was shrunk down (48px icons to 38px,
  tighter spacing) since it was taking up too much space and looked clumsy.
- The leaderboard's "All Time / This Month / This Week" filter dropdown had
  no styling at all on desktop — its CSS was accidentally written inside a
  mobile-only rule, so it rendered as plain unstyled buttons.
- A PWA bug where the app could get stuck showing the desktop website layout
  on a phone instead of the mobile UI. The mobile/desktop decision was made
  once, at the very first instant the app loaded, before the phone's screen
  size and app mode had fully settled — and nothing ever rechecked it. It now
  double-checks shortly after load and reloads once, automatically, if it
  guessed wrong.
- An Android sign-in spinner icon that was visually static (not spinning)
  during login, because it referenced a CSS animation that didn't exist.

### Changed
- The results page no longer loads and paginates the full per-question
  review inline. It's now a separate page, reached via a "View Full
  Question Review" button, so the summary screen doesn't fetch or render
  every question's explanation up front.

## Unreleased — on branch `refactor/split-main-py`

### Fixed
- Payment endpoints (`routers/payments.py`) saved a Supabase-authenticated
  user's subscription under their raw login ID instead of their real account
  ID — same bug as the one found and fixed on the `fix/xp-streak-payment-integrity`
  branch off `main`, reapplied here since this branch already split the
  payment code into its own file.
- The database trigger that updates everyone's stats on each attempt never
  actually recalculated `streak` after someone's very first-ever attempt —
  it was permanently frozen at 1 for every user, and could silently overwrite
  a real streak when stats synced from the server on a new device.
- All day-boundary math (streak, daily activity, leaderboard weekly/monthly
  resets) used UTC instead of India time, which could put a late-night
  practice session on the wrong calendar day for this app's India-based users.
- The Progress page's "readiness" score had no minimum-sample guard on its
  accuracy component, unlike strong/weak subjects which already require
  5+ attempts — a couple of early answers could swing the whole score.

### Added
- A `changelog` skill (this file's own upkeep) — from now on, real code changes get
  logged here automatically instead of only living in git history.
- Automated tests for the backend and frontend — 725 tests total. Before this, the
  only way to know if a change broke something was clicking through the app by hand.
- TypeScript strict mode turned on for the frontend — catches a category of bug
  (using something that might not exist) before it ever reaches a user.

### Changed
- Split the old 9,248-line backend file (`backend/main.py`) into focused files by
  responsibility — logins, payments, admin tools, leaderboard/stats, question-serving
  — so each part can be read, tested, and fixed on its own. The main file is down to
  622 lines and now just wires everything together.
- Renamed and reorganized the database migration files so they're dated consistently
  instead of scattered with inconsistent names.

### Fixed
- User stats/XP could leak between different users sharing a browser session.
- The XP "level up" system had an off-by-one bug — the top tier was unreachable.
- Two search-pattern typos were silently filing content under the wrong topic.
- An admin tool crashed on a fresh server restart due to a missing import path.
- An admin error was being downgraded to a generic failure, hiding the real cause.
- Error messages from the server were sometimes silently discarded instead of shown.
- Clicking "Upgrade to Premium" could pass along the wrong data instead of the plan
  the user actually picked.

## On branch `refactor/professional-org` (merged into `refactor/split-main-py`)

### Fixed
- A live bug: an 880-line block of code was accidentally duplicated inside
  `main.py`, and the broken older copy — not the already-fixed one further down —
  was the one actually running. It could freeze the whole server under load for
  ~9 admin actions. Removed the dead duplicate.
- 3 real, pre-existing type errors, found while wiring up the first automated
  checks on pull requests — including an analytics count that was silently always
  reporting 0 instead of the real number of questions answered.

### Added
- Automatic checks on every pull request: does the frontend type-check, does it
  build, does the backend still start up. Nothing checked this before.
- A full staging environment — its own website address, backend server, and
  database — so new work can be tested safely before it reaches real users.
- Migration files for 6 database tables that existed live in production but had
  no record anywhere in the repo. If the database ever needed rebuilding from
  scratch, those 6 tables would have simply been missing.

### Removed
- Leftover files from two hosting providers (Railway, Vercel) the project
  migrated away from — unused code, config, and one unused dependency.

## Investigated, not yet fixed

- **Premium sign-up bug (2026-08-03)**: after moving to the new login system, a
  customer who pays while logged in through it can have their payment saved under
  the wrong internal ID, making them look unpaid later. Checked all current paying
  customers — no one is affected yet, but the bug is still live in `main` and will
  eventually catch a future payment. Fix is planned, not yet branched.
- **3 unexplained premium accounts**: 3 accounts have full premium access with no
  matching payment and no matching login account in Firebase at all — likely old
  test/beta grants, not real customers. Harmless, but not yet cleaned up.
