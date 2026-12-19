# Database

Last checked: **14 Dec 2026** against the production database.

One Supabase project (PostgreSQL) holds all app data. Sign-in also lives in Supabase (Google only).
Firestore is no longer used by the app; old student ids from Firebase are kept so history still
lines up (see `user_id_mapping` below).

## How access works

- **The website never reads tables directly.** Every read and write goes through the backend,
  which uses the Supabase service-role key (kept in Cloud Run settings, never in the website).
- **Row level security is on for every table.** The public key that the website ships with is
  used only for sign-in; table policies allow the service role only. One exception:
  `pattern_clusters` is readable by anyone (it holds no student data).
- **Student ids.** New students have a Supabase user id. Students who joined before the move
  to Supabase also have an old Firebase id; `user_id_mapping` links the two, and most student
  tables still store the old-style id in a column named `firebase_uid`.

## Tables by job

Row counts are rough, from 14 Dec 2026.

### Questions and papers

| Table | Rows | Holds |
|---|---|---|
| `papers` | 180 | one row per exam paper (exam, year, source PDF, publish status, question counts) |
| `questions` | 13.3k | every question: text, options, answer, subject/topic/subtopic, type, image info, `is_active`, `question_hash` (stops duplicates) |
| `explanations` | 12.3k | the explanation for each question |
| `answer_keys` | | official answer keys uploaded for papers |
| `question_repairs` | 146 | log of automatic and manual repairs to questions |
| `question_flags` | 19 | wrong-question reports from students |
| `jobs` | 94 | PDF upload and extraction jobs (admin app) |
| `pattern_books`, `pattern_questions`, `pattern_clusters` | | SSC pattern books for Pattern Practice |

### Fast summaries (rebuilt by the backend)

| Table | Holds |
|---|---|
| `catalog_summary`, `catalog_commission_details` | prepared catalog for the exam board and exam pages |
| `feed_summary` | prepared PYQ feed |
| `leaderboard_stats` | prepared leaderboard numbers |
| `user_stats_cache` | prepared progress numbers per student |

### Students

| Table | Rows | Holds |
|---|---|---|
| `user_profiles` | 240 | name, email, photo, avatar, last seen |
| `user_id_mapping` | 241 | Supabase user id ↔ old Firebase id |
| `user_attempts` | 1.2k | answers students give in practice (only the last 30 per student are kept; see jobs below) |
| `exam_sessions` | 33 | finished mock tests with score and time |
| `bookmarks` | | saved questions |
| `srs_schedule` | | spaced-repetition review dates |
| `daily_sets` | 37 | each student's Daily 10 for the day |
| `sprint_daily` | | Daily Sprint scores |
| `referral_codes`, `referrals` | | invite codes and who joined through them |
| `student_reviews` | | reviews students write about the app |
| `feedback` | | feedback messages |

### Test Series

| Table | Holds |
|---|---|
| `test_series_events` | one row per open mock: series (`appsc-group-1`, `appsc-group-2`), window, duration, results time, marking, status (`draft` → `locked` → `scored` → `published`), `reminded_day_at` / `reminded_soon_at` (when each reminder push went out) |
| `test_series_questions` | the paper, frozen as a copy, with correct answers and explanations (never sent to phones before results) |
| `test_series_registrations` | who registered, district, medium, leaderboard name choice; the row id gives the hall-ticket roll number |
| `test_series_attempts` | one attempt per student per test: autosaved answers, server deadline, question order seed; `ranked = false` for practice after results |
| `test_series_results` | score, rank, percentile and subject marks, written by the scoring job |

### Money

| Table | Rows | Holds |
|---|---|---|
| `payments` | 18 | Razorpay orders and their status |
| `user_subscriptions` | 14 | who has Premium and until when |

### Current affairs

| Table | Rows | Holds |
|---|---|---|
| `ca_editions` | 8 | one edition per day, with its status (`ready`, `published`, `failed`, ...) |
| `ca_items` | 59 | the story cards (English and Telugu); `rank` 1–12 (`20261218_ca_items_rank_12.sql`) |
| `ca_mcqs` | 35 | the day's practice questions |
| `ca_reports` | | "this card is wrong" reports from readers |

### Notifications, email and Telegram

| Table | Rows | Holds |
|---|---|---|
| `push_subscriptions` | 1 | browsers that allowed notifications, with their on/off switches |
| `push_broadcasts` | 84 | notifications sent (one row each) |
| `reminder_prefs` | | each student's email opt-out and last email sent |
| `reminder_runs` | 38 | log of each reminder run |
| `telegram_posts` | 3 | each Telegram channel post (one per day and kind, so nothing posts twice) |
| `telegram_polls` | 8 | quiz polls posted to the channel |

### Settings and logs

| Table | Holds |
|---|---|
| `app_settings` | switches the owner can change without a deploy (below) |
| `app_secrets` | keys made by the backend itself (below). Never copy these anywhere. |
| `api_request_logs` | slow or failed API requests, for debugging |

### Backup copies

`questions_canonical_backup_20261206`, `questions_tag_backup_20261206`,
`user_attempts_tag_backup_20261206`, `explanations_backup_20261208`,
`ca_editions_backup_20261213`, `question_repair_20261208` are copies made before big data
changes. The app does not read them. They can be dropped once the owner is sure they are not
needed.

## Switches in `app_settings`

| Setting | Values | What it does | Now |
|---|---|---|---|
| `ca_mode` | `hidden` / `live` | `hidden`: current affairs are built daily but only the owner sees them. `live`: they publish at 6 PM IST | `live` |
| `telegram_mode` | `off` / `dry_run` / `live` | Telegram auto-poster. `dry_run` only logs | `live` |
| `telegram_lang` | `both` / `en` / `te` | language of Telegram posts | `both` |
| `telegram_channel_username` | channel name | used for Share and Join links | `ParikshaGPT` |
| `reminders_email_enabled` | `true` / `false` | the daily current-affairs email | `false` (off) |
| `reminders_email_max_per_day` | number | most emails sent in one day (default 90 when not set) | not set |

The database also has a row `reminders_email_max_per_run` (= 25). The code does not read it;
the daily limit is `reminders_email_max_per_day`. Rename or remove that row before turning
email on, so the limit is the one you expect.

## Keys in `app_secrets`

Names only: `reminders_cron_key` (scheduled jobs send it to the backend) and `vapid_private_pem`
(signs browser notifications; made by the backend on first use). Do not print, copy or commit
the values.

## Scheduled jobs (pg_cron)

These run inside the database. Most of them call the backend (the Cloud Run address) with the
cron key.

| Job | Runs (IST) | Calls | What happens |
|---|---|---|---|
| `ca-build` | every 10 min, 4:30–7:20 PM | `POST /ca/run` | builds today's current affairs step by step |
| `ca-publish` | 6:00 PM | `POST /ca/publish` | publishes today's edition, then the one daily notification (and the email when it is on) |
| `daily-reminders` | 7:00 PM | `POST /reminders/run` | fallback reminder on days without current affairs, for students who have not finished Today's 10 (nobody gets two daily notifications) |
| `push-updates` | every hour at :35 | `POST /reminders/updates/run` | sends queued new-paper and announcement notifications (9 AM–9 PM IST), and retries the daily email if it is on |
| `telegram-run` | every 10 min, 7:30–8:20 AM and 3:30–9:20 PM | `POST /telegram/run` | Telegram previews and approved posts |
| `test-series-run` | every 5 min, 11:30 AM–9:55 PM | `POST /test-series/run` | scores open mocks after the last student's time is up; publishes results at their set time |
| `cleanup-user-attempts` | 7:30 AM | (inside the database) | keeps the last 30 practice answers per student |

To see them: `select jobname, schedule, active from cron.job;` in the Supabase SQL editor.

## Changing the database (migrations)

- Every change is a dated SQL file in `backend/migrations/` (for example
  `20261215_telegram_posts.sql`). `backend/schema.sql` is the older starting schema.
- Run a new file once in the Supabase SQL editor, **staging first if it changes student data**,
  then production. Write files so a second run does no harm (`if not exists`,
  `drop policy if exists`).
- Every new table: turn on row level security and give access to the service role only, unless
  there is a clear reason.
- Before a large data change, copy the table first (as the backups above).
- Record the change in `CHANGELOG.md`.
