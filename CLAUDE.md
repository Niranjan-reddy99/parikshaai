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

### File Structure

```
/
├── src/                     # website + Android app
│   ├── App.tsx
│   ├── views/               # *.android.tsx = phone version
│   ├── components/          # admin/, home/, papers/, play/, reviews/, sprint/, ui/
│   ├── contexts/
│   ├── lib/
│   ├── sprint/
│   └── types/
├── frontend/                # admin app (local only)
├── scripts/                 # build-time static page generators
├── backend/
│   ├── main.py              # app setup
│   ├── routers/             # all REST endpoints
│   ├── auth.py, subscriptions.py, config.py, ai_models.py, current_affairs.py, telegram_channel.py
│   ├── pipeline.py          # PDF → questions pipeline
│   ├── extractor/
│   │   ├── universal_extractor.py     # PRIMARY: vision-based extractor (all exam types)
│   │   ├── answer_key_parser.py       # Parse standalone answer key PDFs
│   │   └── vision_extractor.py        # Fallback vision extractor (called by pipeline.py)
│   ├── migrations/          # dated SQL migrations
│   ├── scripts/             # hand-run tools (see docs/scripts.md)
│   ├── tests/
│   ├── cache/               # SHA256-keyed extraction cache (made on first run, not in git)
│   └── archive/             # Dead/one-off scripts (do not import)
├── deploy/cloudrun/         # Cloud Run setup
├── docs/                    # project documentation (docs/history = old plans)
├── .env.local
└── backend/.env
```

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
Actions secrets; local values in `.env.local` and `backend/.env`.

```bash
# .env.local (website)
VITE_API_URL=           # backend address
VITE_SUPABASE_URL=      # Supabase project URL (sign-in)
VITE_SUPABASE_ANON_KEY= # Supabase public key
VITE_POSTHOG_KEY=       # analytics
VITE_POSTHOG_HOST=

# backend/.env
SUPABASE_URL=           # Supabase project URL
SUPABASE_SERVICE_KEY=   # Supabase service-role key (bypasses RLS)
SUPABASE_ANON_KEY=
FIREBASE_PROJECT_ID=    # verifies old Firebase sign-ins
ADMIN_API_KEY=          # required at startup; X-Admin-Key for local admin calls
ADMIN_EMAILS=           # owner accounts (comma-separated)
APP_ROLE=               # public (default, no /admin/*) | admin | both  — live server runs both (see docs/backend.md)
CORS_ORIGINS=           # allowed website addresses

# Vertex AI — required by ALL Gemini calls in Python backend
GOOGLE_CLOUD_PROJECT=   # GCP project ID
GOOGLE_CLOUD_LOCATION=  # GCP region (default: us-central1)
GOOGLE_APPLICATION_CREDENTIALS=  # Path to GCP service account JSON key file
GOOGLE_GENAI_USE_VERTEXAI=true

# Payments, email, Telegram (only for those features)
RAZORPAY_KEY_ID= RAZORPAY_KEY_SECRET= RAZORPAY_WEBHOOK_SECRET=
RESEND_API_KEY= EMAIL_FROM=
TELEGRAM_BOT_TOKEN= TELEGRAM_CHANNEL_ID= TELEGRAM_ADMIN_CHAT_ID=
```

Never hardcode these. Always use `os.getenv("KEY")` in Python (never `os.environ["KEY"]`
which raises `KeyError` if missing). Use `process.env.KEY` in Node/TypeScript.

## PDF Extraction Pipeline — Zero-Error Standard

This is the most critical component. Human intervention = failure. Every paper must extract 100% automatically.

### Pipeline Stages

```
PDF Upload
  → Stage 1: Pre-processing  (deskew, denoise, contrast boost)
  → Stage 2: OCR             (Tesseract + PyMuPDF hybrid)
  → Stage 3: Layout Analysis (detect columns, tables, match-the-following)
  → Stage 4: Question Parser (regex + structural heuristics)
  → Stage 5: AI Tagging      (subject / topic / difficulty — cheap model)
  → Stage 6: Validation      (completeness checks before DB insert)
  → Stage 7: Repair Pass     (auto-fix any question that failed validation)
  → Stage 8: DB Insert       (idempotent via question_hash)
```

### Question Detection Rules

- Questions start with: `1.`, `1)`, `Q1`, `Q.1`, `(1)` — handle ALL variants
- Multi-line questions must be joined (a question doesn't end until the next number or option starts)
- Options: `(A)`, `A.`, `A)`, `(a)`, `a.`, `a)` — handle ALL variants
- Always 4 options (A–D) unless explicitly 5 (A–E) — if less than 4 found, flag for repair

### Special Question Types

**Match-the-following** — store as structured JSON:
```json
{
  "type": "match",
  "column1": ["1. Item A", "2. Item B", "3. Item C"],
  "column2": ["a. Desc X", "b. Desc Y", "c. Desc Z"],
  "options": ["A-1, B-2, C-3", "A-2, B-3, C-1"]
}
```

**Assertion-Reason:** `{"type": "assertion_reason", "assertion": "...", "reason": "...", "options": [...]}`

**Statement-based:** Numbered statements stored as list, then options referring to them.

**Image questions:** Tag `has_image: true`, store cropped image in Supabase Storage. Never discard.

### Validation Checklist (run before every DB insert)

```python
def validate_question(q):
    assert q.get("text") and len(q["text"]) > 10,       "Empty question text"
    assert len(q.get("options", [])) >= 4,               "Less than 4 options"
    assert all(opt.strip() for opt in q["options"]),     "Empty option detected"
    assert q.get("subject"),                              "Missing subject tag"
    assert q.get("topic"),                                "Missing topic tag"
    if q.get("type") == "match":
        assert "column1" in q and "column2" in q,        "Match columns missing"
```

### Auto-Repair Logic

If validation fails, do NOT skip. Instead:
1. Re-run OCR on just that page at 600 DPI (up from 300)
2. Re-run AI extraction on the raw text of just that question
3. If still failing: insert with `needs_review: true` — never silently discard

### Error Recovery Matrix

| Error | Auto-fix |
|---|---|
| OCR garbled text | Re-run at 600 DPI, use `--psm 6` mode |
| Less than 4 options | Re-extract that question block only |
| Match columns misaligned | Use AI to re-parse with explicit instruction |
| Question text too short | Merge with next line |
| Duplicate question | Skip silently (question_hash dedup handles it) |
| AI tagging timeout | Retry 3x with exponential backoff, then tag as "Unclassified" |
| DB insert failure | Queue in jobs table, retry async |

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

**Prompt template for cheap model tagging:**
```
Tag each question. Return ONLY JSON array. No explanation.
Schema: [{"id": 1, "subject": "...", "topic": "...", "difficulty": "easy|medium|hard"}]
Questions:
1. [question text]
2. [question text]
```

## Code Standards

### Python

```python
# Always use type hints
async def extract_questions(pdf_path: str, exam_name: str, year: int) -> list[Question]:

# Always use Pydantic for validation
class Question(BaseModel):
    text: str
    options: list[str] = Field(min_items=4, max_items=5)
    subject: str
    topic: str
    difficulty: Literal["easy", "medium", "hard"]
    type: Literal["mcq", "match", "assertion_reason", "statement"] = "mcq"
    has_image: bool = False
    needs_review: bool = False

# Always handle DB operations with error recovery
async def safe_insert(question: Question) -> bool:
    try:
        await supabase.table("questions").upsert(
            question.dict(), on_conflict="question_hash"
        ).execute()
        return True
    except Exception as e:
        logger.error(f"Insert failed: {e} | question_hash: {question.question_hash}")
        return False
```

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

## Error Handling Philosophy

No human intervention. Ever. Every error must be handled in code.

```python
# WRONG
if extraction_failed:
    raise Exception("Extraction failed, please retry")

# RIGHT
if extraction_failed:
    result = retry_with_higher_dpi(page)
    if not result:
        result = ai_fallback_extraction(page)
    if not result:
        insert_with_flag(question, needs_review=True)
        log_for_admin_review(question)
```

## Pre-Response Checklist

Before every response, verify:
- [ ] Complete, runnable code (no `# ... rest stays same`)
- [ ] All question types handled: MCQ, Match, Assertion-Reason, Statement-based
- [ ] Auto-repair added for extraction failures
- [ ] API cost minimized (batching, caching, cheap models)
- [ ] Solution works without human intervention after upload
- [ ] No unnecessary commentary or token waste
