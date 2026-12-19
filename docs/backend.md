# Backend (FastAPI on Cloud Run)

Last checked: **14 Dec 2026** (commit `f1798ee`). 151 API addresses in 14 files.

## How the server is put together

`backend/main.py` creates the app, then adds, in this order:

1. CORS (allowed origins from `CORS_ORIGINS`, plus localhost for development)
2. Security headers on every response
3. Request size limit (`MAX_REQUEST_MB`)
4. Per-IP rate limit (120 a minute for public calls) and request timing
5. GZip
6. The 13 routers in `backend/routers/`

`APP_ROLE` decides whether `/admin/*` exists: `public` (the default in code) removes every
`/admin/*` address; `admin` or `both` keep them. **Production runs `both`** (set in Cloud Run).
The reason is one address: after the owner publishes or edits a paper with the laptop admin app,
the laptop backend calls the live server's `POST /admin/invalidate-cache` (`meta_cache.py`,
needs `PRODUCTION_API_URL` and the same `ADMIN_API_KEY` on the laptop) so the live paper list
refreshes at once. With `public` that call fails and new papers do not show until the next
backend restart or deploy. Nothing in the live website uses the other `/admin/*` addresses.

Health checks: `GET /livez` (process is up), `GET /readyz` (database reachable; the deploy and the
warm ping use this), `GET /health`.

## Files that the live server loads

| File | What it does |
|---|---|
| `main.py` | Creates the app, middleware, routers, health checks |
| `auth.py` | Reads the login token (Supabase first, legacy Firebase second), links Supabase uid to the old uid, admin check, per-student rate limit |
| `config.py` | Supabase client (service role), Firebase token check |
| `subscriptions.py` | Free vs Premium: which papers a free student may open, subscription lookup and activation |
| `papers.py` | Paper identity and publish state (`papers` table) |
| `meta_cache.py` | In-memory caches for the catalog, feed and question pages, plus admin quality reports |
| `public_metadata_queries.py`, `public_metadata_helpers.py` | Database queries and shaping for the catalog, feed and question lists |
| `row_quality.py` | Which question rows are clean enough to show |
| `free_topic_sample.py` | The free topic-practice questions (`free_topic_questions`) |
| `canonical_taxonomy.py`, `taxonomy_v2.py` | Subject and topic names used to tag questions |
| `question_repairs.py` | Proposed question corrections that an admin approves |
| `current_affairs.py` | Daily current affairs build: collect news → pick → write → add context → check → translate |
| `telegram_channel.py` | Formats Telegram posts from existing content (no AI) |
| `owner_alerts.py` | Emails the owner about new feedback and reports |
| `avatars.py` | The avatar list (keep in step with `src/lib/avatars.ts`) |
| `ai_models.py` | Which Gemini model each AI task uses |
| `ai_engine/` | The AI tutor: question retrieval from our bank, Vertex AI Search evidence, prompt building, answer cache, telemetry |
| `freeze_admin_catalog.py`, `extraction_cleanup.py`, `pattern_tagger.py`, `patch_print.py` | Helpers used by admin routes |

### Loaded only for admin work (paper upload and repair)

| File | What it does |
|---|---|
| `pipeline.py` | PDF → questions: extract, filter English, tag, save, inject answers, write explanations |
| `extractor/universal_extractor.py` | Main extractor (Gemini vision) for every exam type |
| `extractor/vision_extractor.py`, `scanned_extractor.py`, `cbt_pipeline.py`, `answer_key_parser.py`, `router.py` | Other paper formats and answer keys |
| `extractor/pattern_book_*.py` | SSC pattern-book pilot (classify pages, extract blocks, drafts) |
| `scripts/auto_tag_patterns.py` | Pattern tagging; the admin routes load it from `scripts/` at run time |

Upload papers only through the **local** admin app and a local backend (see
[operations.md](operations.md)). Never upload against the Cloud Run address.

### Not loaded by the server

`models.py` (old request models), `export_firebase_users.py` (one-time Firebase → Supabase user
export, done), `scratch.py`, `pattern_classifier.py` (used by the tagging script only),
`ai_engine/claim_verifier.py`, `extractor/extract_pdf_solutions.py`, `extractor/extract_ssc_pattern.py`,
`extractor/fix_ssc_data.py`, `extractor/ocr_pdf_solutions.py`. The 88 files in `backend/scripts/` are run by hand; see
[scripts.md](scripts.md). `backend/archive/` holds retired code; do not import from it.

## API addresses

Access levels: **anyone** = no sign-in; **anyone+** = no sign-in needed, but a signed-in student
gets their own data; **student** = signed in; **premium** = signed in with Premium; **admin** = owner
(see [architecture.md](architecture.md), "Who can do what"); **cron** = scheduled job key.

### Questions, catalog and feed (`routers/public.py`)

| Method | Address | Access | What it returns |
|---|---|---|---|
| GET | `/meta/catalog`, `/meta/catalog/commission/{commission}` | anyone | exam boards, exams and papers |
| GET | `/meta/exam-outline`, `/meta/exam-papers` | anyone | one exam's papers and outline |
| GET | `/questions/meta` | anyone | light question metadata for navigation |
| GET | `/stats` | anyone | dashboard totals (cached 5 min) |
| GET | `/meta/feed` | student | PYQ feed |
| GET | `/questions` | student | a page of questions without answers (free papers only for free students) |
| GET | `/questions/{id}` | student | one question with its answer |
| POST | `/reveal-answers` | student | answers after a mock is submitted |
| GET | `/explanation/{id}` | student | the stored explanation |
| POST | `/explanations/batch` | student | up to 50 stored explanations |
| GET | `/practice`, `/topic-questions` | student | practice sets |
| POST | `/questions/{id}/flag` | student | report a wrong question |
| GET | `/pattern-books`, `/pattern-books/{id}/questions` | anyone | SSC pattern books |
| GET | `/study-material/{id}/download` | student | study-material PDF |
| POST | `/feedback` | anyone | send feedback (emails the owner) |
| GET | `/meta/warm` | anyone | refreshes caches (for the warm ping) |
| GET | `/meta/paper-pages` (`paper_pages.py`) | anyone | data for the public `/papers/...` pages built at deploy; each paper carries `free` (true/false, or null if the free list could not be read) |

### Student progress (`routers/engagement.py`, `exam_sessions.py`, `daily.py`)

| Method | Address | Access | What it does |
|---|---|---|---|
| POST | `/attempt`, `/attempts/bulk` | student | saves answered questions |
| GET | `/user/stats`, `/user/weakness-report` | student | progress and weak topics |
| GET/POST | `/user/srs-queue`, `/user/srs-review` | student | spaced-repetition review |
| POST/DELETE/GET | `/user/bookmark`, `/user/bookmark/{id}`, `/user/bookmarks` | student | bookmarks |
| GET | `/leaderboard` | student | leaderboard per exam board |
| POST/GET | `/me/profile-sync`, `/me/profile`, `/me/avatar` | student | name, photo, avatar |
| POST/GET | `/exam-sessions`, `/exam-sessions/{id}` | student | saved mock attempts |
| GET/POST | `/daily/today`, `/daily/complete` | student | Daily 10 (one fixed set a day) |

### Payments (`routers/payments.py`)

| Method | Address | Access | What it does |
|---|---|---|---|
| GET | `/user/subscription` | student | current plan |
| POST | `/payment/create-order` | student | starts a Razorpay order |
| POST | `/payment/verify` | student | checks Razorpay's signature and turns Premium on |
| POST | `/payment/webhook` | Razorpay (signed) | payment events from Razorpay |
| POST | `/admin/grant-premium`, `/admin/revoke-premium` | admin | manual Premium changes |

### AI (`routers/ai_layer.py`)

| Method | Address | Access | What it does |
|---|---|---|---|
| POST | `/ai/grounded-tutor` | premium | the AI tutor, grounded on our question bank and Vertex AI Search |
| POST | `/ai/tutor`, `/ai/ask` | anyone+ | older AI entry points |
| GET/POST | `/ai/status`, `/ai/search`, `/ai/telemetry-stats`, `/ai/telemetry-reset` | admin | checks and telemetry |

### Current affairs (`routers/current_affairs.py`)

| Method | Address | Access | What it does |
|---|---|---|---|
| GET | `/ca/status` | anyone | is it live, latest date, card count |
| GET | `/ca/edition?date=` | anyone (admin sees unpublished days with `preview=1`) | one day's cards and MCQs |
| GET | `/ca/pages` | anyone | every published day, for the static story pages |
| POST | `/ca/items/{id}/report` | anyone+ | "Report an error" (3 signed-in students hide a card; reports without sign-in only alert the owner, max 20 per card) |
| POST | `/ca/items/{id}/hidden` | admin | hide or show a card |
| POST | `/ca/run` | cron or admin | runs the next build steps; publishes after 6 PM |
| POST | `/ca/publish` | cron or admin | publishes today's edition |
| GET | `/ca/feeds-check` | cron or admin | which news feeds the server can read |

How a day is built (`backend/current_affairs.py`): up to 12 stories (7 national, 5 Andhra Pradesh /
Telangana), quality before quantity. A story needs an exam score of 6 or more to be picked, and a
spare story needs 7 or more to fill a gap, so a thin day publishes fewer stories. On days with too few
good AP/Telangana stories, the build also reads Deccan Chronicle and Hans India (`BACKUP_STATE_FEEDS`)
and picks again from their AP and Telangana stories; those two papers count as a trusted source for
state stories only. Each edition's `stats.state_backup` says whether the backup was used.

### Notifications (`routers/reminders.py`)

| Method | Address | Access | What it does |
|---|---|---|---|
| GET | `/reminders/push/key` | anyone | public key a browser needs to subscribe |
| POST | `/reminders/push/subscribe`, `/unsubscribe` | student | turn browser notifications on or off |
| GET/POST | `/reminders/push/preferences` | student | the notification switch |
| POST | `/reminders/run` | cron | 7 PM fallback reminder (and the daily email when switched on) |
| POST | `/reminders/updates/run` | cron | hourly: sends queued update notifications |
| GET/POST | `/reminders/unsubscribe` | anyone (signed link) | email opt-out |

### Daily Sprint, reviews, Telegram

| Method | Address | Access | What it does |
|---|---|---|---|
| POST | `/sprint/daily`, `/sprint/daily/claim` | anyone+ | save today's Sprint score; claim a guest score after sign-in |
| GET | `/sprint/daily/board` | anyone+ | today's Sprint board |
| POST/GET | `/reviews`, `/reviews/mine` | student | a student's own review |
| GET | `/reviews/public` | anyone | approved reviews |
| GET/POST | `/reviews/admin`, `/reviews/admin/{id}` | admin | approve or reject reviews |
| POST | `/telegram/run` | cron or admin | sends previews and posts approved posts on schedule |
| POST | `/telegram/test` | admin | posts one item now (testing) |
| GET | `/telegram/preview` | admin | what would be posted |
| POST | `/telegram/webhook` | Telegram (secret header) | Approve / Skip buttons and poll votes |

### Test Series (`routers/test_series.py`)

Free ranked open mocks: students start inside a window, answers stay on the server until
results are published (plan: `docs/test-series-plan.md`). Scores are worked out on the
server, never taken from the phone.

| Method | Address | Access | What it does |
|---|---|---|---|
| GET | `/test-series` | anyone+ | tests to show, with the caller's registration and attempt (`?series=appsc-group-1` keeps one series) |
| GET | `/test-series/mine` | student | every test the student took, with score and rank once published |
| GET | `/test-series/{slug}` | anyone+ | one test, registered count, the caller's status |
| POST | `/test-series/{slug}/register` | student | register (district, medium, leaderboard name on/off); returns the hall-ticket roll number (`G1-00042`, `G2-…`, from the registration id) |
| POST | `/test-series/{slug}/start` | student | start or resume: paper without answers, server deadline, saved answers. After results, a student who did not write it gets an unranked practice attempt, scored on the spot in `/result` |
| POST | `/test-series/{slug}/save`, `/submit` | student | autosave; final submit (both idempotent) |
| GET | `/test-series/{slug}/result` | student | score, rank, district rank (rank among ranked students of the same district, cached 5 min), subject marks, question-by-question review (after publish) |
| GET | `/test-series/{slug}/leaderboard` | anyone+ | top 100 and the caller's row (after publish) |
| POST | `/test-series/run` | cron (every 5 min, 7:30 AM–10:25 PM IST) | sends reminders to registered students (the day before and 35 min before the window opens; each sent once, claimed in `reminded_day_at` / `reminded_soon_at`), scores tests whose last deadline passed, publishes at `results_at` and sends the push |
| GET/POST | `/admin/test-series`, `/admin/test-series/{slug}` | admin | list, create or update tests, see one with its paper |
| PUT | `/admin/test-series/{slug}/questions` | admin | replace the paper (bank questions by id, with optional fixes to key, subject, topic and explanations; or new questions in full) |
| POST | `/admin/test-series/{slug}/fill` | admin | build the draft paper from verified bank questions of chosen exams (practice-ready, visible, keyed, 4 options), each subject keeping its share, the same question from two years taken once, questions used in other tests skipped |
| POST | `/admin/test-series/{slug}/lock`, `/unlock` | admin | check and open the paper to students; back to draft while nobody has started |

### Admin (`routers/admin.py` and `main.py`, 66 addresses)

All need admin access. Grouped by job:

| Job | Addresses |
|---|---|
| Upload papers and follow jobs | `/admin/upload-pdf`, `/admin/upload-pattern-book`, `/admin/inject-answers`, `/admin/jobs`, `/admin/jobs/{id}`, `/admin/jobs/{id}/reset`, `/admin/retry-job/{id}`, `/admin/status` |
| Check quality before publishing | `/admin/exam-quality`, `/admin/publish-readiness`, `/admin/repair-queue`, `/admin/answer-coverage` |
| Publish and catalog | `/admin/publish-paper`, `/admin/practice-ready/rebuild`, `/admin/catalog/freeze-current`, `/admin/invalidate-cache`, `/admin/rename-exam`, `/admin/delete-exam`, `/admin/meta/catalog`, `/admin/meta/feed`, `/admin/questions-meta` |
| Edit questions | `/admin/questions` (list, get, PATCH, DELETE), `/admin/questions/{id}/image`, `/admin/add-blank-question`, `/admin/topic-questions` |
| Answers and explanations | `/admin/validate-answers`, `/admin/ai-detect-answers`, `/admin/verify-cbt-answers`, `/admin/generate-explanations`, `/admin/explanations` (DELETE), `/admin/explanations/batch`, `/admin/explanations/fix-stale`, `/admin/explanation/{id}`, `/admin/explanation-mismatches`, `/admin/fix-explanation-mismatches`, `/admin/repair-explanation-mismatches` |
| Repairs and student reports | `/admin/question-repairs`, `/admin/apply-question-repair/{id}`, `/admin/flags`, `/admin/flags/{id}/resolve`, `/admin/flags/dismiss-all/{question_id}` |
| Tagging | `/admin/retag`, `/admin/retag-all`, `/admin/normalize-taxonomy`, `/admin/tag-patterns`, `/admin/tag-patterns-all`, `/admin/tag-patterns-status`, `/admin/pattern-tag-values` |
| SSC pattern books (pilot) | `/admin/pattern-book/*` (11 addresses) |
| Owner info | `/admin/me`, `/admin/metrics`, `/admin/cost-log` |

## Running and testing locally

```bash
cd backend
python -m venv venv && source venv/bin/activate
pip install -r requirements.txt -r requirements-dev.txt
cp .env.example .env        # then fill in the values (never commit .env)
uvicorn main:app --reload --port 8000
```

```bash
cd backend && pytest -q     # the same tests CI runs
```

The server refuses to start without `ADMIN_API_KEY`. Every setting is listed in
[operations.md](operations.md).
