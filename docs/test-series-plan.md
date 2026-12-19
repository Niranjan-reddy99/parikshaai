# Plan: Test Series (free Sunday open mock with 9 PM results)

Status: **built on branch `claude/test-series`, not live** (server 17 Dec; student screens, admin screen,
Group 1 / Group 2 series and practice after results 19 Dec). Written 2026-12-17.

## 1. What we are building

A new **Test Series** tab (`/test-series`). Every Sunday there is one free, ranked open mock for one
exam (first: APPSC Group 1 Prelims). Students register before it, take it in a morning window, and at
**9 PM** everyone gets their score, rank and a full review. A solutions PDF is released for everyone at
the same time.

How the big UPSC institutes run theirs (what we copy):

| Institute | What they do |
|---|---|
| Vision IAS (Open Test) | Register, then log in to their test portal and attempt in the fixed time frame. Live discussion afterwards |
| PMF IAS | Free online registration with an account; result the next day at 10 AM with a live all-India ranking dashboard |
| Vajiram & Ravi | Free all-India mock, same registered email used to log in; result date announced in advance; discussion and analysis video |
| ForumIAS (Simulators) | Rank shown on the same portal where the test was taken |
| PW OnlyIAS | Free; registration through a short form |

What we do better: one-tap registration (Google sign-in we already have), Telugu, results the **same
evening**, question-by-question explanations in the student's login, and a free shareable PDF.

## 2. The Sunday timeline

| When | What happens |
|---|---|
| Mon–Fri | Paper built in the admin app, answers checked, explanations and PDF prepared |
| Fri | Paper locked. Registration page shared on Telegram / WhatsApp |
| Sat 7 PM | Reminder notification to registered students |
| Sun 8:45 AM | Reminder: "Test opens at 9" |
| **9:00–10:00** | Start window. A student may start any time in this hour and gets the full duration (e.g. 2 h) from their own start |
| 12:00 | Last possible finish. Unsubmitted tests are submitted automatically from their last autosave |
| 8:30 PM | Night job: score, rank, percentile, subject-wise marks |
| **9:00 PM** | Results published: notification, leaderboard, personal review, solutions PDF |
| After Sunday | The paper stays in Test Series as an unranked practice test |

## 3. Student flow

1. **Registration page** `/test-series/<slug>`: open to everyone, no sign-in needed to view. Shows
   exam, date, timing, syllabus, marking scheme, countdown and the real registered count.
2. **Register**: sign in with Google (existing), then 3 fields: target exam, district, medium
   (English / Telugu). Optional: name shown on the leaderboard or hidden.
3. Late registration allowed until the start window closes (10:00), so no one is turned away.
4. **Test**: exam mode only, no explanations, no answers on the phone. Question palette, mark for
   review, timer from the server's deadline (changing the phone clock does nothing).
5. **Submit** → "Results at 9 PM tonight".
6. **9 PM**: Test Series tab shows the result.

## 4. Test Series tab (what the student sees)

- **Upcoming**: next tests, register button, countdown.
- **Live**: "Start test" during the window; "Resume" if they already started.
- **My tests**: every test taken, with score and rank.
- **Result page** (per test):
  - score, rank (e.g. 37 / 512), percentile, correct / wrong / unattempted, time taken
  - subject-wise marks, weakest subject highlighted
  - comparison with topper and average
  - **question-wise review**: their answer, correct answer, explanation; filters: wrong, unattempted,
    marked for review
  - **leaderboard**: top 100 plus their own row
  - **rank card** image to share on WhatsApp
  - **Solutions PDF** download
- **Past tests**: practice mode, unranked, explanations shown after submit.

## 5. Rules

- **One ranked attempt** per student per test, started inside the window. Anything else is unranked
  practice.
- **Marking scheme** stored per test (e.g. +1 correct, −1/3 wrong); use the official scheme of the exam.
- **Tie-break**: higher score → fewer wrong → less time taken → earlier submit.
- **Scoring is done only on the server.** Today's mock sends its score from the phone
  (`backend/routers/exam_sessions.py`, field `score`); a ranked test cannot trust that.
- **Correct answers never reach the phone before 9 PM.**
- Question and option order shuffled per student (seeded, so resume shows the same order).
- Leaderboard shows first name + district, or "Aspirant #1234" if the student hid their name.
- Tab switches are counted and stored, not punished (information only).

## 6. Database (new migration in `backend/migrations/`)

All tables: row level security on, service role only, `is_active` for soft delete.

| Table | Holds |
|---|---|
| `test_series_events` | slug, title, exam, `start_opens_at`, `start_closes_at`, `duration_minutes`, `closes_at`, `results_at`, `marking` (json), status (`draft`, `locked`, `live`, `closed`, `scored`, `published`), `pdf_url`, `pdf_url_te` |
| `test_series_questions` | event, position, `question_id` (existing `questions` row) **or** inline question for new ones, correct answer, subject, topic |
| `test_series_registrations` | event, student id, registered_at, district, medium, display name, `show_on_leaderboard` |
| `test_series_attempts` | event, student id, started_at, `deadline_at`, answers (json), marked (json), last_saved_at, submitted_at, status (`in_progress`, `submitted`, `auto_submitted`), `ranked`, order seed, tab_switches |
| `test_series_results` | event, student id, score, correct, wrong, unattempted, time_taken, subject scores (json), rank, percentile |

Student id follows the current convention (`firebase_uid` column via `user_id_mapping`).

## 7. Backend (new router `backend/routers/test_series.py`)

| Method | Path | Who | Does |
|---|---|---|---|
| GET | `/test-series` | anyone | upcoming, live and past tests |
| GET | `/test-series/{slug}` | anyone | test details, registered count |
| POST | `/test-series/{slug}/register` | signed in | register (idempotent) |
| POST | `/test-series/{slug}/start` | signed in | checks window, creates attempt, returns paper **without answers** and the server `deadline_at` |
| POST | `/test-series/{slug}/save` | signed in | autosave answers (every 2 min, rate-limited) |
| POST | `/test-series/{slug}/submit` | signed in | final submit (idempotent, accepted until deadline + 2 min grace) |
| GET | `/test-series/{slug}/result` | signed in | own result + question-wise review with explanations (only after publish) |
| GET | `/test-series/{slug}/leaderboard` | anyone | top 100 (+ own row when signed in), only after publish |
| GET | `/test-series/mine` | signed in | all tests taken |
| POST | `/test-series/score` | cron key | auto-submits leftovers, scores, ranks |
| POST | `/test-series/publish` | cron key | marks published, sends the 9 PM notification |
| admin | `/admin/test-series/...` | owner | create test, add questions, lock, build PDF |

Cron: two pg_cron jobs (8:30 PM score, 9:00 PM publish), same pattern and `_check_cron_key` as
`backend/routers/reminders.py`. Scoring 500 students is one SQL pass, seconds.

## 8. Paper preparation (admin app, `frontend/`)

1. Pick questions: verified PYQs from `questions` + new AI-written questions.
2. Second AI pass checks every answer; disagreements flagged.
3. Owner reviews the whole paper once (150 questions a week; a wrong answer in a ranked test costs
   more trust than anything else).
4. Explanations generated **before** the test (lazy explanations don't apply here), English and Telugu.
5. Lock the paper → solutions PDF built once (English + Telugu), stored in Supabase Storage,
   released at 9 PM. Every page: parikshagpt.in, QR code, "Next Sunday's free mock".

## 9. Load

In exam mode reading and clicking happen on the phone. Per student: one paper download, an autosave
every 2 min, one submit — about 70 small requests over 2 hours. 500 students ≈ 2–3 requests/second;
the current single Cloud Run instance handles 80 at once.

Still do:
- keep one instance awake Sunday 8:30 AM–12:30 PM and 8:30–10 PM (today min-instances is 0);
- no explanation pre-loading in this mode (today's mock warms 12 explanations at start);
- answers also kept in phone storage; submit retries automatically;
- rehearsal on staging with 500 simulated students before the first public Sunday.

## 10. Growth hooks

- Shareable registration page and countdown for Telegram / WhatsApp.
- Rank card image after results.
- Solutions PDF with QR code travels through Telegram groups.
- Result page: "Weak in Polity → practise Polity PYQs" (Premium).
- Past tests free for 7 days, then Premium (decision for owner).

## 11. Build order

| Week | Work |
|---|---|
| 1 | Migration, `test_series` router, scoring + ranking, tests; admin paper builder |
| 2 | Test Series tab: registration page, exam mode (server deadline, autosave, resume), result page, leaderboard, rank card; PDF build |
| 3 | 500-student rehearsal on staging; **pilot Sunday with 100–200 students**; fix; then "All-AP/TS" |

## 12. Decisions for the owner

1. First exam and its official marking scheme (APPSC Group 1 Prelims?).
2. Start window 9:00–10:00 and duration.
3. Leaderboard names: first name + district by default, or hidden by default?
4. Sunday notifications: the "one notification a day" rule would need an exception for the 9 PM
   result (registered students only).
5. Do past tests stay free, or become Premium after 7 days?

## Built in v2 (promotion and student extras)

- Hall ticket with roll number, save/share/calendar/reminder buttons.
- Reminder pushes: day before and ~35 min before the window (cron every 5 min, 7:30 AM–10:25 PM IST).
- District rank on the result page.
- Placements, all hidden when no test is scheduled: signed-in home card, landing top bar + section + "Free mocks" menu link, paper-page strip (app and static pages), owner poster downloads.
- Desktop two-column Test Series page; sticky Register bar on phones; Telugu labels.
- Rules kept: real registered counts only, no fake urgency or seat limits, no promise of selection.
- Still needed from the owner: real dates, marking and duration per exam, Group 1 Prelims or Mains in January, and approval to apply `backend/migrations/20261217_test_series.sql` to production.
