# ParikshaGPT — PYQ Intelligence Platform

AI-powered exam preparation for UPSC, TSPSC, APPSC, and other Indian PSC exams. Aggregates official PYQ question banks, surfaces topic patterns, and tracks your preparation progress.

**Live:** [parikshagpt.in](https://parikshagpt.in)

---

## Architecture

```
Browser (React 19 + TypeScript + Vite + Tailwind)
    │   served from Firebase Hosting, deployed via
    │   .github/workflows/firebase-deploy.yml on push to `main`
    │
    └── API_BASE ──► FastAPI Backend (Render.com, Docker Web Service)
                     backend/main.py — APP_ROLE=both (public + admin routes together)
                         │
                         ├── Supabase PostgreSQL  ← questions, papers, jobs
                         ├── Vertex AI            ← extraction, tagging, explanations
                         └── Supabase Auth / Firebase Auth ← current + legacy JWT verification
```

Previously deployed on Railway (backend) and Vercel (frontend) — both fully migrated
away from; no leftover config for either remains in this repo.

---

## Repository Structure

```
/
├── src/                          # React frontend
│   ├── App.tsx                   # Root — shared state, auth, navigation
│   ├── views/                    # One file per page/view
│   ├── components/               # Shared UI components
│   │   ├── admin/                # Admin-only modals and panels
│   │   ├── skeletons/            # Loading state components
│   │   └── ui/                   # Reusable primitives (Button, Card…)
│   ├── contexts/                 # Auth, Catalog, Exam React contexts
│   ├── lib/                      # Utilities (api.ts, stats.ts, tokens.ts…)
│   └── types/                    # Shared TypeScript types
│
├── backend/                      # FastAPI Python backend
│   ├── main.py                   # All REST endpoints (~9200 lines)
│   ├── pipeline.py               # PDF → questions extraction pipeline
│   ├── config.py                 # Supabase + Firebase clients
│   ├── models.py                 # Pydantic schemas
│   ├── papers.py                 # Paper/exam metadata helpers
│   ├── canonical_taxonomy.py     # Subject/topic normalisation rules
│   ├── pattern_classifier.py     # ML pattern classification
│   ├── public_metadata_helpers.py # Feed/catalog builders
│   ├── public_metadata_queries.py # Supabase query helpers
│   ├── row_quality.py            # Data quality scoring
│   ├── ai_models.py              # Vertex AI / Gemini client init
│   ├── extractor/                # PDF extraction modules
│   ├── scripts/                  # One-off repair, backfill, audit scripts
│   ├── schema.sql                # Supabase table definitions
│   └── migrations/               # Dated DB migration scripts (run manually in Supabase SQL Editor)
│
├── frontend/                     # Admin frontend (local only, port 4001)
│   └── src/App.tsx               # Paper upload, job tracking, editing
│
└── server.ts                     # Legacy Express server (local dev only)
```

---

## Public website

The public landing page uses `src/views/public-website.css` with the isolated `pw-` prefix. Its original interactive concept sample runs locally without AI requests; exam links, study material, sign-in and membership actions use the existing application flows. Magazine cards load when the resource section approaches the viewport, respect the existing magazine feature flags, and do not block static notes if the API fails. Motion respects reduced-motion preferences.

See [the November public website review](docs/reviews/public-website-redesign-2026-11-02.md) for scope, verification and staging publication status.

## Editorial video automation

[The standalone video studio](tools/video-studio/README.md) assembles original concept/question explainers with animated diagrams, Telugu/English narration inputs, measured captions and batch exports. It has no social publishing connection and does not change the learner application. Silent previews and unreviewed content cannot become production-ready exports.

## Local Development

### Prerequisites
- Node.js 22.12+
- Python 3.11+
- A `.env.local` (frontend) and `backend/.env` (see `.env.example` files)

### Frontend (student app)
```bash
npm install
npm run dev          # http://localhost:4005
```

### Admin Frontend
```bash
npm run dev:admin    # http://localhost:4001
```

### Backend
```bash
cd backend
python -m venv venv && source venv/activate
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

---

## Deployment

| Service | Platform | URL | Deploys via |
|---|---|---|---|
| Student frontend | Firebase Hosting | parikshagpt.in | `.github/workflows/firebase-deploy.yml` on push to `main` |
| FastAPI backend | Render.com (Docker Web Service) | api.parikshagpt.in | Manual Deploy / auto-deploy from `main`, via root `Dockerfile` |
| Admin frontend | Localhost only | 127.0.0.1:4001 | not deployed |
| Staging frontend | Firebase Hosting (2nd site, same project) | parikshagpt-staging.web.app | `.github/workflows/firebase-deploy-staging.yml` on push to `staging` |
| Staging backend | Render.com (separate "Staging" environment) | parikshagpt-backend-staging.onrender.com | Same root `Dockerfile`, tracks `staging` branch |

Staging uses a **separate Supabase project** — isolated from prod's real user/payment data, seeded with a copy of the real question/paper content so it's realistic to test against.

### Firebase Hosting build-time env vars (GitHub Secrets, consumed by the workflow)
| Variable | Purpose |
|---|---|
| `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` | Supabase client |
| `VITE_POSTHOG_KEY` / `VITE_POSTHOG_HOST` | Analytics |

The static frontend must not receive service-account JSON or Gemini/Vertex credentials.

### Render backend environment variables
| Variable | Purpose |
|---|---|
| `SUPABASE_URL` | Supabase project URL |
| `SUPABASE_SERVICE_KEY` | Supabase service role key |
| `FIREBASE_PROJECT_ID` | Firebase project ID |
| `ADMIN_API_KEY` | Protects all `/admin/*` endpoints |
| `ADMIN_EMAILS` | Allowlist for Bearer-JWT admin auth (comma-separated) |
| `APP_ROLE` | `public` strips `/admin/*` routes entirely; `both` (current prod setting) keeps everything |
| `GOOGLE_CLOUD_PROJECT` | GCP project for Vertex AI |
| `GOOGLE_CLOUD_LOCATION` | GCP region (us-central1) |
| `GOOGLE_GENAI_USE_VERTEXAI` | Must be `true`; AI Studio fallback is disabled |
| `ALLOW_LAZY_EXPLANATION_GENERATION` | Keep `false` to serve cached explanations only and prevent user-triggered AI charges |
| `GOOGLE_APPLICATION_CREDENTIALS_JSON` | Vertex AI service-account JSON |
| `PUBLIC_INCLUDE_ALL_QUESTIONS` | `1` = serve all questions |
| `DISABLE_EXAM_GATING` | `true` = disable paywall |

---

## PDF Upload Workflow (Admin)

All paper ingestion is done locally — data persists in Supabase and becomes immediately available to public users via Render.

```
1. Start local backend:  cd backend && uvicorn main:app --reload --port 8000
2. Start admin frontend: npm run dev:admin
3. Open http://localhost:4001 → upload PDF → pipeline extracts questions → saved to Supabase
4. Public users see new questions immediately — no redeploy needed, the frontend reads live from Supabase
```

---

## Online-only magazine reader (opt-in)

The new reader is disabled by default in production and local builds. Staging's
workflow enables its UI after the staging database/backend readiness check.
It provides public samples, two verified
new-signup referrals per issue, server-watermarked WebP pages, an accessible text
view and mobile zoom. The private local admin accepts a PDF and converts it on
the operator's computer; only prepared pages/text go to hosted storage. Students
never receive the source PDF. It does not
change existing downloadable study materials, subscriptions or checkout.

Setup, admin upload and staged rollout: [magazine reader guide](docs/magazine-reader.md).
Enable with backend `MAGAZINES_ENABLED=true` and learner/admin build flag
`VITE_MAGAZINES_ENABLED=true` only after applying the additive migration to the
intended environment. Disable the backend flag to stop all magazine routes.
Images and text still reach the browser; this is not screenshot-proof DRM.

## Security

- All question endpoints require Firebase JWT (`Authorization: Bearer <token>`)
- Admin endpoints require `X-Admin-Key` header (never deployed publicly)
- Per-UID rate limiting: 200 requests / 10 min — scraper detection logged to stdout
- CORS: explicit `CORS_ORIGINS` allowlist (set per-environment via env var) plus a regex permitting any localhost/127.0.0.1 port for local dev
- No secrets committed to git (see `.gitignore`)

## Booklet sales through private Cloudflare R2 (staging)

Optional ₹49 booklet purchases, free samples and private original-PDF downloads without buyer watermarks
are documented in [docs/booklet-sales.md](docs/booklet-sales.md). Sales default off
until the dedicated migration and Razorpay test checkout are verified. This feature
is independent of Premium membership; no live payment rollout is included.
