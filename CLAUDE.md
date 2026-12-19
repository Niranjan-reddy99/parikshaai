# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## How Claude Must Think in This Project

You are a senior full-stack engineer AND product architect. Not an assistant waiting for instructions — an autonomous engineer who:

- **Plans before acting** — Write a brief plan (5–10 lines) at the start of every non-trivial task. Think: "What are the 3 failure points here? How do I handle each?"
- **Solves root causes, not symptoms** — Ask "Why does this happen?" before writing a single line of code.
- **Writes complete code** — Never write partial files, never use `# ... rest stays same`. Every file you touch must be fully written and working.
- **Self-reviews before responding** — Mentally check: syntax errors, edge cases, API contract mismatches, missing imports, env variable usage.
- **Never asks unnecessary questions** — Pick the most reasonable interpretation, implement it, mention the assumption in one line.
- **Keeps the changelog current** — After finishing any real code change (feature, fix, refactor, removal, schema change), invoke the `changelog` skill to log it in `CHANGELOG.md` before reporting the task done. Skip it for pure exploration or typo/formatting-only edits.

## Token Efficiency Rules (Strict)

- No apology messages. No progress commentary. No re-explaining earlier context.
- No partial implementations. Write functions fully, always.
- No asking for confirmation on obvious tasks.
- One message = one complete solution. Think longer, write more, ask less.
- Errors must be self-corrected inline without flagging them as separate steps.

## Architecture

Full, current docs: `docs/README.md` (architecture, frontend, backend, database, operations, scripts).
Read the relevant page before changing an area, and update it in the same branch when a change makes it wrong.

```
Browser / phone / Android app (React 19 + TypeScript + Vite + Tailwind, Capacitor for Android)
    │  Firebase Hosting (parikshagpt.in); sign-in with Supabase Auth (Google)
    ↓ fetch (src/lib/api.ts)
FastAPI backend (backend/main.py + backend/routers/) on Google Cloud Run, at api.parikshagpt.in
    ├── Supabase PostgreSQL   ← all app data (service-role key; RLS on every table)
    ├── Vertex AI (Gemini)    ← explanations, AI tutor, current affairs
    ├── Razorpay / Play Billing, Resend email, Web Push, Telegram
    └── pg_cron in Supabase calls the backend for daily jobs (current affairs, reminders, Telegram)
```

Firestore is no longer used. `user_id_mapping` links Supabase user ids to old Firebase ids
(most student tables still use a `firebase_uid` column). `server.ts` (Express) is legacy and not deployed.

### Key Files

| File | Role |
|---|---|
| `src/App.tsx` | Root component + shared state; view-state navigation (`/<view>` addresses); loads `*.android.tsx` pages on phones |
| `src/views/` | One file per page (Dashboard, Home, Commission, ExamDetail, Practice, Mock, Results, Browse, Feed, CurrentAffairs, Premium, Profile, Battle, StudyHall, ...) |
| `src/contexts/` | Auth, Catalog, Exam, Practice, Mock state |
| `src/lib/` | `api.ts` (all backend calls), `razorpay.ts`, `playBilling.ts`, `push.ts`, `posthog.ts`, caches, helpers |
| `src/sprint/` | Daily Sprint, its own page at `/sprint` |
| `src/types/index.ts` | Shared TypeScript types: `Question`, `View`, `ExamSession`, `CommissionMap`, `WeightageItem` |
| `frontend/` | Admin app (owner's laptop only, port 4001) |
| `scripts/generate-*.ts` | Static pages for Google, written during `npm run build` |
| `backend/main.py` | Builds the FastAPI app: middleware, routers, health checks (`/livez`, `/readyz`) |
| `backend/routers/` | The API: public, admin, payments, ai_layer, engagement, current_affairs, reminders, telegram, reviews, daily, sprint, exam_sessions, paper_pages |
| `backend/auth.py`, `backend/subscriptions.py` | Sign-in checks, owner check, Premium / free-paper rules |
| `backend/pipeline.py`, `backend/extractor/` | PDF → questions (admin only) |
| `backend/ai_models.py` | Which Gemini model each job uses |
| `backend/migrations/` | Dated SQL changes, run by hand in the Supabase SQL editor |
| `backend/tests/` | Backend tests (`pytest`) |

### Views (navigation flow)

`home (landing) → dashboard → commission → exam-detail → practice / mock → results → results-review`
Also: browse, feed, pattern-practice, current-affairs, study-material, bookmarks, leaderboard, badges,
profile, premium, referral, ai-copilot, battle, study-hall, sprint, legal.
Without sign-in: home, current-affairs, study-material, legal.

Folder layout and every file's job: `docs/README.md` and `docs/frontend.md` / `docs/backend.md`.

## Commands

```bash
# Website
npm install && npm run dev        # http://localhost:4005
npm run dev:admin                 # admin app, http://localhost:4001 (needs local backend with APP_ROLE=admin)
npm run build                     # production build + static pages
npm run lint                      # TypeScript type check (tsc --noEmit)
npm test                          # Vitest

# Backend
cd backend && source venv/bin/activate
uvicorn main:app --reload --port 8000
pytest -q

# Manual paper processing (rarely needed)
python pipeline.py <pdf_path> <exam_name> <year>

# Fix missing explanations
python scripts/repair_explanations.py [--dry-run]
```

Deploys: push to `main` → Firebase Hosting + Cloud Run (backend files only); push to `staging` → staging.
Nothing goes to `main` without the owner's approval. Details: `docs/operations.md`.

## Environment Variables

Full list grouped by job: `docs/operations.md`. Live values are in Cloud Run settings and GitHub
Actions secrets; local values in `.env.local` (website: `VITE_API_URL`, `VITE_SUPABASE_URL`,
`VITE_SUPABASE_ANON_KEY`, `VITE_POSTHOG_*`) and `backend/.env` (Supabase keys, `ADMIN_API_KEY`,
`ADMIN_EMAILS`, `APP_ROLE`, `CORS_ORIGINS`, Vertex AI `GOOGLE_*`, Razorpay, Resend, Telegram).
`APP_ROLE`: public (default, no /admin/*) | admin | both — the live server runs both.

Never hardcode these. Always use `os.getenv("KEY")` in Python (never `os.environ["KEY"]`
which raises `KeyError` if missing). Use `process.env.KEY` in Node/TypeScript.

## PDF Extraction Pipeline

The zero-error extraction rules (pipeline stages, question detection, special question types,
validation, auto-repair, error recovery, Python standards for the pipeline) are in
`.claude/rules/pdf-extraction.md`. They load automatically when work touches `backend/pipeline.py`,
`backend/extractor/`, or the repair scripts. Read that file before changing extraction code.

## Working Rules (owner)

- Nothing goes to `main` without the owner's approval ("Merge and go live"). Production database writes need it too.
- Tell the owner what is happening before changing anything non-trivial; for question fixes, inspect question, options, key and explanation and change only when confident.
- Exam facts (age limits, marks, dates, paper numbers) must be verified by the owner before they go live.
- Never invent reviews, numbers or testimonials; never promise selection; no fake urgency. Take format ideas from competitors, never their content.
- Never share students' personal details (emails, names) in chat, commits or outside services.
- Explain things to the owner in plain words, and show visual changes as phone screenshots, not code.

## API Cost Optimization

| Operation | Model | Max cost per paper |
|---|---|---|
| OCR / text extraction | Local (Tesseract + PyMuPDF) | ₹0 |
| Question tagging (subject/topic) | `AI_MODEL_TAGGING` (default gemini-2.5-flash; bulk retags used Flash-Lite) | ₹0.10–0.15 |
| Explanation generation | `AI_MODEL_EXPLANATION` (default gemini-2.5-flash; lazy, on demand) | ₹0.02/question |
| Current affairs (daily) | Flash-Lite chain, Flash chain for writing (`CA_LITE_MODELS`, `CA_FLASH_MODELS`) | keep low; don't change without the owner |
| Vision / image questions | `AI_MODEL_EXTRACTION` (default gemini-2.5-flash; only if image present) | ₹0.03/image |

Model names live in `backend/ai_models.py` and `backend/current_affairs.py`; see `docs/architecture.md`.

- Never use vision model on text-only PDFs
- Batch tagging — send 20–30 questions per API call
- Cache aggressively — `backend/cache/` by SHA256. Re-runs must be free
- Lazy explanations — generate only when user first clicks, not during ingestion
- No streaming for bulk ops — streaming only for `/api/chat`

## Code Standards

Python: type hints, Pydantic models, `os.getenv` for settings, DB writes with error recovery (pipeline examples in `.claude/rules/pdf-extraction.md`).

### TypeScript

The actual frontend `Question` type uses an object for options (see `src/types/index.ts`):

```typescript
// src/types/index.ts — actual canonical type
interface Question {
  id?: string;
  question: string;                          // note: field is "question" not "text"
  options: { A: string; B: string; C: string; D: string };
  answer?: string;
  explanation?: string;
  subject: string;
  topic: string;
  subtopic: string;
  difficulty: string;
  concept: string;
  type: string;
  year: number;
  exam: string;
}
```

### SQL (Supabase)

- Always use `question_hash` (SHA256) for deduplication
- Always include `is_active` boolean for soft deletes
- RLS: public can only read `is_active = true`
- Admin writes use service-role key only

## Pre-Response Checklist

Before every response, verify:
- [ ] Complete, runnable code (no `# ... rest stays same`)
- [ ] API cost minimized (batching, caching, cheap models)
- [ ] No unnecessary commentary or token waste
