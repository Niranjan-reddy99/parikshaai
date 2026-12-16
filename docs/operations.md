# Running the app day to day

Last checked: **14 Dec 2026**.

## How changes go live

| Push to | What happens | Workflow |
|---|---|---|
| any pull request or push to `main` / `staging` | checks: TypeScript, website tests, admin build, website build, backend import check, backend tests | `ci.yml` |
| `main` (website files) | checks, then build and deploy the website to Firebase Hosting (production) | `firebase-deploy.yml` |
| `main` (files under `backend/`, `Dockerfile`, `deploy/cloudrun/`) | backend tests, build the image, deploy to Cloud Run `parikshagpt-api`, check `/readyz`; if the check fails, traffic goes back to the previous version; then rebuilds the saved catalog (`/meta/warm`) | `deploy-backend-cloudrun.yml` |
| `staging` | the same, to the staging website and `parikshagpt-api-staging` | `firebase-deploy-staging.yml`, `deploy-backend-cloudrun.yml` |
| nothing (every day 6:50 PM IST) | the website is rebuilt and deployed from `main`, so the day's current-affairs pages appear | `firebase-deploy.yml` (schedule) |

Both deploy workflows can also be started by hand from the GitHub **Actions** tab
("Run workflow"). The backend one asks for `production` or `staging`.

**Rule for this project:** nothing goes to `main` without the owner's yes. Work happens on a
branch, gets checked (and tried on staging when it touches student data), and is merged only
after approval.

## Where settings live

| Kind | Where | How to change |
|---|---|---|
| Backend settings and keys (Supabase, Gemini/Vertex, Razorpay, Resend, Telegram, admin emails, CORS, limits) | Cloud Run service environment variables | Cloud console → Cloud Run → `parikshagpt-api` → Edit & deploy new revision → Variables. Or for one value: `gcloud run services update parikshagpt-api --region=asia-northeast3 --update-env-vars NAME=value` (keeps the others). `deploy/cloudrun/configure.sh` replaces **all** variables with a file's contents, so use it only with a complete file. |
| Website build settings (`VITE_*`) and deploy logins | GitHub → repository Settings → Secrets and variables → Actions | edit there; the next deploy uses them |
| Switches that change without a deploy | Supabase table `app_settings` | see [database.md](database.md#switches-in-app_settings) |
| Keys the backend makes itself | Supabase table `app_secrets` | do not edit by hand |
| Your own laptop | `.env.local` (website) and `backend/.env` (backend) | copy from `.env.example` and `backend/.env.example`; never commit them |

### Backend setting names

Values are never written in the repository. Grouped by job:

- **Database and sign-in:** `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `SUPABASE_ANON_KEY`,
  `FIREBASE_PROJECT_ID` (old sign-ins)
- **Owner access:** `ADMIN_EMAILS`, `ADMIN_API_KEY` (the server will not start without it),
  `OWNER_ALERT_EMAILS`
- **Google AI:** `GOOGLE_CLOUD_PROJECT`, `GOOGLE_CLOUD_LOCATION`, `VERTEX_AI_LOCATION`,
  `GOOGLE_GENAI_USE_VERTEXAI`, `GOOGLE_APPLICATION_CREDENTIALS` / `GOOGLE_SERVICE_ACCOUNT_JSON`,
  `GEMINI_API_KEY`, `GEMINI_MODEL_NAME`, `AI_MODEL_DEFAULT` / `_ANSWER` / `_EXPLANATION` /
  `_EXTRACTION` / `_EXTRACTION_REPAIR` / `_TAGGING`, `CA_LITE_MODELS`, `CA_FLASH_MODELS`,
  `CHATBOT_MAX_OUTPUT_TOKENS`, `CHATBOT_THINKING_BUDGET`, `AI_EXPLANATION_MAX_OUTPUT_TOKENS`,
  `DISCOVERY_ENGINE_*` (AI tutor search)
- **Payments:** `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`
- **Email:** `RESEND_API_KEY`, `EMAIL_FROM`, `EMAIL_REPLY_TO`
- **Telegram:** `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHANNEL_ID`, `TELEGRAM_ADMIN_CHAT_ID`,
  `TELEGRAM_DRY_RUN`
- **Web addresses:** `APP_PUBLIC_URL`, `API_PUBLIC_URL`, `PRODUCTION_API_URL`, `CORS_ORIGINS`,
  `CORS_ORIGIN_REGEX`
- **Visitor address:** `TRUSTED_PROXY_SECRET` (secret). The Cloudflare Worker in front of
  `api.parikshagpt.in` sends it with the visitor's real address, so the rate limit counts each
  visitor on their own. Set the same value as the Worker's `PROXY_SECRET`; see
  `deploy/cloudrun/README.md`. Without it the backend still works, using Google's and
  Cloudflare's entries in `X-Forwarded-For` (see `backend/client_ip.py`).
  To check it works, search the Cloud Run log for `[client-ip]`: "password OK" means it works;
  "PASSWORD MISMATCH" means the two values differ. "without the Worker password" on its own means
  the Worker code or secret needs fixing; next to "password OK" it means some other caller comes
  through Cloudflare (the line shows its host, path and agent). Students are counted correctly
  either way. Each line appears at most once every 10 minutes.
- **Limits:** `MAX_REQUEST_MB`, `MAX_PDF_UPLOAD_MB`, `MAX_ANSWER_KEY_MB`,
  `LLM_GENERATION_MAX_PER_WINDOW`, `LLM_GENERATION_WINDOW_SECONDS`, `SYNC_THREAD_POOL_SIZE`
- **Behaviour switches:** `APP_ROLE` (`public`, the default: no admin addresses; `both` on the live
  server so the laptop can refresh its paper list, see [backend.md](backend.md); `admin` or `both`
  on your laptop), `DISABLE_EXAM_GATING`, `FORCE_PREMIUM`,
  `ADMIN_DISABLE_PAPER_LOCKS`, `ALLOW_LAZY_EXPLANATION_GENERATION`, `PUBLIC_INCLUDE_ALL_QUESTIONS`,
  `PUBLIC_META_EAGER_REFRESH`, `PUBLIC_USE_PRACTICE_READY`, `CA_USD_INR`, `LOG_LEVEL`, `PORT`

`DISABLE_EXAM_GATING` and `FORCE_PREMIUM` open Premium content to everyone. They are for local
testing only: on Cloud Run (live and staging) they are ignored, because Cloud Run always sets
`K_SERVICE`.

### Website security headers
`firebase.json` sends a `Content-Security-Policy-Report-Only` header: the browser only reports what
it would block, in the developer console, and blocks nothing. After a few days with no reports
for real pages (sign-in, payment, Ask AI, current affairs), rename it to
`Content-Security-Policy` to enforce it. A new outside service (a new analytics or payment
script) must be added to it first. Staging also sends `X-Robots-Tag: noindex, nofollow`.

### Website setting names

`VITE_API_URL`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_POSTHOG_KEY`,
`VITE_POSTHOG_HOST`, `VITE_FIREBASE_*`, `VITE_ENABLE_PWA`; admin app: `VITE_ADMIN_API_URL`,
`VITE_ADMIN_KEY`. Everything starting with `VITE_` ends up inside the public website, so only
public values belong there.

GitHub Actions secrets used by the workflows: `FIREBASE_TOKEN`, `GCP_WIF_PROVIDER`,
`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_POSTHOG_KEY`, `VITE_POSTHOG_HOST`,
`STAGING_VITE_API_URL`, `STAGING_VITE_SUPABASE_URL`, `STAGING_VITE_SUPABASE_ANON_KEY`.

## A normal day (IST)

| Time | What happens | Who does it |
|---|---|---|
| every 10 min, all day | warm ping keeps the backend awake | Cloudflare Worker `parikshagpt-warm` |
| 7:30 AM | old practice answers trimmed (last 30 per student kept) | database job |
| 8:00 AM | Telegram: 3 past exam questions on yesterday's news (if approved) | `telegram-run` |
| 9 AM–9 PM | new-paper and announcement notifications, when there are any | `push-updates` (hourly) |
| 4:30 PM onwards | today's current affairs are built (news feeds → AI picks and writes → Telugu → MCQs) | `ca-build` (every 10 min) |
| 6:00 PM | current affairs publish; one "today's current affairs are ready" notification; the daily email when it is on | `ca-publish` |
| ~6:10 PM | Telegram previews arrive in the owner's private chat with Approve / Skip | `telegram-run` |
| 6:30 PM | Telegram: top 5 stories (if approved) | `telegram-run` |
| 6:50 PM | website rebuilt so the day's story pages go up | GitHub Actions |
| 7:00 PM | Telegram quiz polls (if approved); fallback study reminder on days without current affairs | `telegram-run`, `daily-reminders` |
| Sunday 4 PM / 6 PM | Telegram weekly round-up preview / post | `telegram-run` |

## Common jobs

### Check today's current affairs
Open `/current-affairs` signed in as the owner: before 6 PM you see the draft. If nothing was
built by 6 PM, the backend log shows why (`gcloud run services logs read parikshagpt-api
--region=asia-northeast3 --limit=200`). To stop publishing without a deploy, set
`ca_mode` to `hidden` in `app_settings`.

### Telegram
Previews come to the owner's chat; nothing reaches the channel without Approve. To pause, set
`telegram_mode` to `off` (or `dry_run`). To move from the test channel to the real one: make the
bot an admin of the real channel, then change `TELEGRAM_CHANNEL_ID` on Cloud Run to `@username`
(public channel) or the `-100...` number (private channel). Without the `@`, Telegram answers
"chat not found" (the backend adds it from 2026-12-15).

### Add a new exam paper
1. On your laptop, run the backend with `APP_ROLE=admin` and the admin app
   (`npm run dev:admin`, port 4001). For the live site to show the paper straight away,
   `backend/.env` also needs `PRODUCTION_API_URL` (the live backend address) and the same
   `ADMIN_API_KEY` as the live server.
2. Upload the PDF (and the answer key), watch the job, fix flagged questions.
3. Publish the paper. The laptop tells the live server to refresh its paper list, and a
   database trigger queues one notification
   for students of that exam board (sent at the next hourly run between 9 AM and 9 PM). The
   paper's public page appears after the next website build.

### Send an announcement notification
Add one row to `push_broadcasts` in the Supabase SQL editor:

```sql
insert into public.push_broadcasts (kind, title, body, url, commission)
values ('announcement', 'Group 2 mock test is live',
        'A full-length mock based on the 2023 paper. Try it today.', '/', 'APPSC');
```

`commission` = null sends it to everyone who has notifications on. It goes out at the next
hourly run between 9 AM and 9 PM IST.

### Undo a bad backend release
Cloud console → Cloud Run → `parikshagpt-api` → Revisions → send 100% traffic to the last good
revision. Then fix the code on a branch; the next deploy sends traffic back to the newest
revision.

### Undo a bad website release
Firebase console → Hosting → Release history → roll back to the previous release.

### Read the logs
- Backend: Cloud console → Cloud Run → `parikshagpt-api` → Logs, or the `gcloud` command above.
- Slow or failed API calls: table `api_request_logs`.
- Website errors and visits: PostHog.

## Staging

| | Production | Staging |
|---|---|---|
| Branch | `main` | `staging` |
| Backend | Cloud Run `parikshagpt-api` (Seoul) | Cloud Run `parikshagpt-api-staging` (Tokyo) |
| Database | production Supabase (Seoul) | separate staging Supabase (Tokyo) |
| Website | Firebase Hosting production site | Firebase Hosting staging site |

`main` and `staging` have separate histories. Copy files across on purpose; do not merge one
into the other.
