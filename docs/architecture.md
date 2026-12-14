# How ParikshaGPT is built

Last checked against the live code and the production database: **14 Dec 2026** (commit `f1798ee`).

ParikshaGPT helps students prepare for UPSC, APPSC, TSPSC/TGPSC, Police and other Indian exams
with previous-year questions (PYQs), mock tests, daily current affairs and progress tracking.

## The big picture

```
 Student's phone / laptop / Android app
        │
        │  parikshagpt.in  (static website)
        ▼
 Firebase Hosting ──────────────── React 19 + TypeScript + Vite + Tailwind
        │                           built by GitHub Actions on every push to main
        │                           and once a day at 6:50 PM IST (new current-affairs pages)
        │
        │  api.parikshagpt.in  (every data request)
        ▼
 Cloudflare Worker "parikshagpt-api"  (forwards the request; not in this repo)
        ▼
 Google Cloud Run: parikshagpt-api   (FastAPI, Python, asia-northeast3 = Seoul)
        │   1 CPU, 1 GiB, 1 instance at most, 1 worker
        │
        ├── Supabase Postgres (production project, Seoul)
        │      questions, papers, students' progress, payments, current affairs,
        │      notifications, Telegram posts; pg_cron runs the scheduled jobs
        ├── Supabase Auth (Google sign-in)          who the student is
        ├── Firebase Auth (legacy tokens only)      old app sessions still accepted
        ├── Vertex AI (Gemini models)               AI tutor, explanations, current affairs writing
        ├── Vertex AI Search (Discovery Engine)     grounding for the AI tutor
        ├── Razorpay                                 Premium payments
        ├── Resend                                   email (owner alerts; daily email is switched off)
        ├── Web Push (VAPID)                         browser notifications
        └── Telegram Bot API                         channel posts after owner approval
```

Analytics: PostHog (in the website). Firestore is legacy; the website no longer reads it.

## The parts and where they live

| Part | Folder | Runs where | Goes live by |
|---|---|---|---|
| Student website | `src/` | Firebase Hosting (`parikshagpt.in`) | push to `main` (workflow `firebase-deploy.yml`) |
| Static pages for Google (landing, papers, current-affairs stories) | `scripts/generate-*.ts` | written into `dist/` during `npm run build` | same build; also rebuilt daily at 6:50 PM IST |
| Backend API | `backend/` | Cloud Run `parikshagpt-api` | push to `main` (workflow `deploy-backend-cloudrun.yml`) |
| Admin app (upload papers, fix questions) | `frontend/` | your laptop only, port 4001 | never deployed |
| PDF paper reader | `backend/pipeline.py`, `backend/extractor/` | your laptop, with the local backend | not deployed as a job |
| Android app | `android/` + `capacitor.config.ts` | Google Play (`in.parikshagpt.app`) | `npm run android:bundle` |
| Database changes | `backend/migrations/` | Supabase | applied by hand or through the Supabase tools |
| Scheduled jobs | `cron.job` in Supabase | pg_cron calls the backend | set by migrations |

Staging: a second Firebase Hosting site (`parikshagpt-staging.web.app`), a second Cloud Run service
(`parikshagpt-api-staging`, Tokyo) and a **separate Supabase project**. Pushing to the `staging`
branch deploys both.

## What happens when a student opens a page

1. The browser loads the website from Firebase Hosting. Public pages (landing, `/papers/...`,
   `/current-affairs/...`) are plain HTML that Google can read; the app takes over after load.
2. The student signs in with Google through **Supabase Auth**. The browser keeps the session.
3. Every API call sends the Supabase access token as `Authorization: Bearer <token>`.
4. The backend checks the token's signature against Supabase's public keys (no network call per
   request, cached). Tokens from the old Firebase login are still accepted as a fallback.
5. Student data is stored under the student's **legacy Firebase uid** when they have one. The table
   `user_id_mapping` links each Supabase uid to that older uid, so old progress is kept.
6. The backend reads and writes Supabase with the **service-role key**. The browser never talks to
   the question tables directly (see [database.md](database.md), "Who can read what").

## Who can do what

| Who | How the backend knows | What they can use |
|---|---|---|
| Anyone | no token | landing data, catalog, current affairs, public reviews, Daily Sprint (guest), feedback |
| Signed-in student | valid Supabase (or legacy Firebase) token | practice, mocks, answers after submitting, explanations, bookmarks, progress, Daily 10, notifications |
| Premium student | row in `user_subscriptions` with an active paid plan | every paper and the AI tutor (free students get one paper per exam board) |
| Owner / admin | token whose email is in the `ADMIN_EMAILS` setting, or the `X-Admin-Key` header from the same machine (local admin app only) | `/admin/*`, current-affairs owner tools, review moderation, Telegram tools |
| Scheduled jobs | `X-Cron-Key` header that matches the key stored in Supabase | current-affairs build and publish, reminders, Telegram posting |
| Razorpay | webhook signature | payment events |
| Telegram | secret header set when the webhook was registered | button presses (Approve / Skip) and poll votes |

**Free vs Premium.** A free student can open one paper per exam board (the latest paper of the
first exam type) plus free topic samples. Premium opens everything. The rule lives in
`backend/subscriptions.py` (`_get_free_papers_set`, `_require_exam_access`).

## Limits that protect the service

- Per IP: 120 requests a minute on public endpoints (`backend/main.py`, `_RateLimitMiddleware`).
- Per signed-in student: 1,200 requests per 10 minutes (`backend/auth.py`, `_check_uid_rate_limit`).
- Request body limit (`MAX_REQUEST_MB`), PDF upload limits (`MAX_PDF_UPLOAD_MB`, `MAX_ANSWER_KEY_MB`).
- AI generation limits per time window (`LLM_GENERATION_MAX_PER_WINDOW`, `LLM_GENERATION_WINDOW_SECONDS`).
- Security headers on every response (`_SecurityHeadersMiddleware`), CORS allowlist.

## Why one instance

Caches (catalog, question pages, leaderboard), AI quotas and rate limits live in the memory of the
one Cloud Run process. A second instance would serve stale data after an admin change and double
every quota. Keep `RUN_MAX_INSTANCES=1` (in `deploy/cloudrun/config.sh`) until those move into the
database. Details: [`deploy/cloudrun/README.md`](../deploy/cloudrun/README.md).

## AI models in use

| Feature | Model | Where it is set |
|---|---|---|
| Explanations, tagging, PDF extraction, AI tutor | `gemini-2.5-flash` (default) | `backend/ai_models.py` (`AI_MODEL_*` settings), `GEMINI_MODEL_NAME` |
| Daily current affairs | "lite" chain: `gemini-3.5-flash-lite` → `3.1-flash-lite` → `2.5-flash-lite` → `2.0-flash-lite-001`; "flash" chain for harder steps | `backend/current_affairs.py`, `MODEL_CHAINS` (override with `CA_LITE_MODELS` / `CA_FLASH_MODELS`) |
| AI tutor grounding | Vertex AI Search (Discovery Engine) | `DISCOVERY_ENGINE_*` settings |

All Gemini calls go through **Vertex AI** (`GOOGLE_GENAI_USE_VERTEXAI=true`). Explanations are
generated ahead of time and cached; students do not trigger new AI charges unless
`ALLOW_LAZY_EXPLANATION_GENERATION` is turned on.

## Costs (Dec 2026)

- Cloud Run: about ₹0 at current traffic (free tier), covered by Google Developer Program credits.
- Supabase, Firebase Hosting, Cloudflare, Telegram, GitHub Actions: free plans.
- Vertex AI (Gemini): pay per use; the daily current affairs build is the main regular cost.
- Render is no longer used (deleted 1 Dec 2026).

## More detail

- [backend.md](backend.md): every backend file and every API address, with who may call it
- [frontend.md](frontend.md): the website's pages, shared state, static pages and the admin app
- [database.md](database.md): tables, access rules, migrations, scheduled jobs and live switches
- [operations.md](operations.md): deploys, settings, the daily timeline and what to do when something breaks
- [scripts.md](scripts.md): the one-time scripts and which ones are still used
