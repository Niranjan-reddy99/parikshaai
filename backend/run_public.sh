#!/bin/bash
# ── Public API Server ─────────────────────────────────────────────────────────
# Runs the backend with ONLY public-facing routes (questions, practice, exams).
# Admin/ingestion endpoints are completely stripped.
# Use this for your web app users.
#
# Usage:  bash run_public.sh
# Port:   8000  (frontend should point to this)
# ─────────────────────────────────────────────────────────────────────────────

set -e
cd "$(dirname "$0")"

source venv/bin/activate 2>/dev/null || true

export APP_ROLE=public
export PORT=${PORT:-8000}

echo "🌐 Starting PUBLIC API server on port $PORT..."
echo "   Admin routes: DISABLED"
echo "   User routes:  ENABLED (questions, practice, exams, explanations)"
echo ""

# Sync routes already run in FastAPI's thread pool. Start with one process on
# small instances: extra workers duplicate caches and multiply local AI quotas.
# Increase only after measuring capacity and sharing quotas across workers.
WORKERS=${UVICORN_WORKERS:-1}

uvicorn main:app --host 0.0.0.0 --port "$PORT" --workers "$WORKERS"
