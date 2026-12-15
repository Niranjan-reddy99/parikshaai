# ParikshaGPT

Exam preparation for UPSC, TSPSC, APPSC, Police SI and other Indian government exams: real
previous-year papers with answers and explanations, mock tests, daily current affairs in English
and Telugu, and progress tracking.

**Live:** [parikshagpt.in](https://parikshagpt.in)

## How it fits together

```
Students (website, phone website, Android app)
        │
        ▼
Website ── React 19 + Vite, on Firebase Hosting (parikshagpt.in)
        │  sign-in: Supabase Auth (Google)
        ▼
Backend ── FastAPI on Google Cloud Run, reached at api.parikshagpt.in
        │
        ├── Supabase PostgreSQL ── questions, papers, students, payments, current affairs
        ├── Google Vertex AI (Gemini) ── explanations, AI tutor, current affairs writing
        ├── Razorpay (website) / Google Play Billing (Android) ── Premium payments
        └── Resend (email), Web Push (notifications), Telegram (channel posts)
```

Full picture: [docs/architecture.md](docs/architecture.md).

## Documentation

| Read this | For |
|---|---|
| [docs/architecture.md](docs/architecture.md) | the parts, who can do what, limits, AI models, costs |
| [docs/frontend.md](docs/frontend.md) | website pages, phone layout, static pages for Google, Android app |
| [docs/backend.md](docs/backend.md) | the API: every address and who can use it |
| [docs/database.md](docs/database.md) | tables, switches, scheduled jobs, how to change the database |
| [docs/operations.md](docs/operations.md) | deploys, settings, the daily timeline, common jobs, undoing a bad release |
| [docs/scripts.md](docs/scripts.md) | the hand-run scripts and which are still useful |
| [CHANGELOG.md](CHANGELOG.md) | plain-language history of changes |
| [deploy/cloudrun/README.md](deploy/cloudrun/README.md) | Cloud Run setup details |

Older plans and reviews are kept in [docs/history/](docs/history/) for reference; they may be out
of date.

## Folders

```
src/                 website and Android app (React)
  views/             one file per page; *.android.tsx = phone version
  components/        shared parts (admin/, home/, papers/, play/, reviews/, sprint/, ui/)
  contexts/          shared state: sign-in, catalog, exam, practice, mock
  lib/               API calls, payments, notifications, caches, helpers
  sprint/            Daily Sprint game (/sprint)
frontend/            admin app (owner's laptop only)
scripts/             build-time page generators for Google
backend/
  main.py            builds the API app (middleware, routers, health checks)
  routers/           the API, one file per area
  extractor/         PDF → questions (used by the admin app)
  migrations/        dated database changes
  scripts/           hand-run tools (see docs/scripts.md)
  tests/             backend tests
deploy/cloudrun/     Cloud Run setup scripts
android/             Android project (Capacitor)
.github/workflows/   checks and deploys
```

## Run it on your laptop

You need Node.js 20+ and Python 3.13. Copy `.env.example` to `.env.local` and
`backend/.env.example` to `backend/.env`, and fill them in. Never commit them.

```bash
npm install
npm run dev
```

The website opens at http://localhost:4005.

```bash
cd backend
python -m venv venv && source venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

For owner tools (paper upload), set `APP_ROLE=admin` in `backend/.env` and run
`npm run dev:admin` (http://localhost:4001).

## Checks

```bash
npm run lint
npm test
cd backend && pytest -q
```

The same checks run on GitHub for every push to `main` and `staging`.

## Going live

- Push to `main` → the website and (when backend files changed) the backend deploy
  automatically. The backend is checked after deploy and rolled back if it does not answer.
- Push to `staging` → the staging website and staging backend, with a separate staging database.
- Nothing goes to `main` without the owner's approval.

Details: [docs/operations.md](docs/operations.md).

## Security basics

- Keys live in Cloud Run settings, GitHub Actions secrets and local `.env` files, never in git.
- The website reads and writes data only through the backend; database tables do not accept the
  website's public key.
- Owner addresses (`/admin/*`) need an owner account or the admin key. `APP_ROLE=public` (the
  default) removes them completely; the live server runs `both` so the laptop admin app can
  refresh its paper list (see [docs/backend.md](docs/backend.md)).
- Found a security problem? Please contact us privately through parikshagpt.in/contact instead of
  opening a public issue.
