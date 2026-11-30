#!/usr/bin/env bash
# Create or reconfigure a Cloud Run backend from an env file copied out of Render.
#
# It replaces ALL of the service's environment variables with the file's
# contents, sets the runtime sizing from config.sh, grants the runtime service
# account its Google permissions, and deploys the newest image for the target.
# Re-run it whenever an environment variable changes. Code changes ship through
# the GitHub workflow instead and keep these settings.
#
# Usage: ./deploy/cloudrun/configure.sh production|staging path/to/file.env [image]
#   The env file uses KEY=value lines (the format Render's "Edit as .env" view shows).
#   Keep it outside git; deploy/cloudrun/local/ is ignored for this purpose.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=config.sh
source "$SCRIPT_DIR/config.sh"

TARGET="${1:-}"
ENV_FILE="${2:-}"
IMAGE="${3:-}"
if [[ -z "$TARGET" || -z "$ENV_FILE" ]]; then
  echo "Usage: $0 production|staging path/to/file.env [image]" >&2
  exit 1
fi
[[ -f "$ENV_FILE" ]] || { echo "Env file not found: $ENV_FILE" >&2; exit 1; }
select_target "$TARGET"
IMAGE="${IMAGE:-${IMAGE_BASE}:${TARGET}-latest}"

gcloud config set project "$GCP_PROJECT" >/dev/null

LOCAL_DIR="$SCRIPT_DIR/local"
mkdir -p "$LOCAL_DIR"
chmod 700 "$LOCAL_DIR"
ENV_JSON="$LOCAL_DIR/${TARGET}.env.json"

echo "==> Converting $ENV_FILE"
# JSON is valid YAML, so gcloud's --env-vars-file accepts it and every value is
# quoted safely. Keys Cloud Run reserves or that the service account replaces
# are dropped.
python3 - "$ENV_FILE" "$ENV_JSON" <<'PY'
import json, os, re, sys

src, dst = sys.argv[1], sys.argv[2]
dropped_reasons = {
    "PORT": "set by Cloud Run itself",
    "GOOGLE_APPLICATION_CREDENTIALS": "replaced by the attached service account",
    "GOOGLE_APPLICATION_CREDENTIALS_JSON": "replaced by the attached service account",
    "GOOGLE_SERVICE_ACCOUNT_JSON": "replaced by the attached service account",
}
required = ["SUPABASE_URL", "SUPABASE_SERVICE_KEY", "FIREBASE_PROJECT_ID"]

env, dropped = {}, []
lines = open(src, encoding="utf-8").read().splitlines()
i = 0
while i < len(lines):
    raw = lines[i]
    i += 1
    line = raw.strip()
    if not line or line.startswith("#"):
        continue
    if line.startswith("export "):
        line = line[len("export "):].lstrip()
    if "=" not in line:
        print(f"  skipping line without '=': {line[:40]}", file=sys.stderr)
        continue
    key, value = line.split("=", 1)
    key = key.strip()
    if not re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", key):
        print(f"  skipping invalid key: {key[:40]}", file=sys.stderr)
        continue
    value = value.strip()
    if value[:1] in ("'", '"'):
        quote = value[0]
        # Values may span several lines (e.g. pasted JSON); read to the closing quote.
        while not (len(value) > 1 and value.endswith(quote)) and i < len(lines):
            value += "\n" + lines[i]
            i += 1
        if len(value) > 1 and value.endswith(quote):
            value = value[1:-1]
    if key in dropped_reasons or key.startswith("K_") or key.startswith("X_GOOGLE_"):
        dropped.append((key, dropped_reasons.get(key, "reserved by Cloud Run")))
        continue
    env[key] = value

missing = [k for k in required if not env.get(k)]
if missing:
    sys.exit(f"Missing required variables: {', '.join(missing)}")

fd = os.open(dst, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
with os.fdopen(fd, "w", encoding="utf-8") as fh:
    json.dump(env, fh, indent=2, sort_keys=True)

print(f"  {len(env)} variables kept")
for key, why in dropped:
    print(f"  dropped {key}: {why}")
if "APP_ROLE" not in env:
    print("  note: APP_ROLE not set, so the backend defaults to 'public' (no /admin routes)")
PY

read_var() {
  python3 -c 'import json,sys; print(json.load(open(sys.argv[1])).get(sys.argv[2], ""))' "$ENV_JSON" "$1"
}
VERTEX_PROJECT="$(read_var GOOGLE_CLOUD_PROJECT)"
VERTEX_PROJECT="${VERTEX_PROJECT:-$(read_var GOOGLE_CLOUD_PROJECT_ID)}"
VERTEX_PROJECT="${VERTEX_PROJECT:-$GCP_PROJECT}"
FIREBASE_PROJECT="$(read_var FIREBASE_PROJECT_ID)"

grant() {
  local project="$1" role="$2"
  if ! gcloud projects add-iam-policy-binding "$project" \
      --member="serviceAccount:$RUNTIME_SA" --role="$role" --condition=None >/dev/null; then
    echo "  WARNING: could not grant $role on $project. Grant it in the console, or AI/auth calls will fail." >&2
  fi
}

echo "==> Granting $RUNTIME_SA its Google permissions"
grant "$VERTEX_PROJECT" roles/aiplatform.user        # Gemini via Vertex AI
grant "$VERTEX_PROJECT" roles/discoveryengine.user   # AI copilot retrieval
grant "$FIREBASE_PROJECT" roles/firebaseauth.viewer  # leaderboard name lookups

echo "==> Deploying $SERVICE to $REGION with $IMAGE"
gcloud run deploy "$SERVICE" \
  --image="$IMAGE" \
  --region="$REGION" \
  --service-account="$RUNTIME_SA" \
  --env-vars-file="$ENV_JSON" \
  --cpu="$RUN_CPU" \
  --memory="$RUN_MEMORY" \
  --concurrency="$RUN_CONCURRENCY" \
  --min-instances="$RUN_MIN_INSTANCES" \
  --max-instances="$RUN_MAX_INSTANCES" \
  --timeout="$RUN_TIMEOUT" \
  --cpu-boost \
  --allow-unauthenticated \
  --quiet

URL="$(gcloud run services describe "$SERVICE" --region="$REGION" --format='value(status.url)')"
echo "==> Checking $URL/readyz"
if curl --fail --silent --show-error --max-time 60 --retry 3 --retry-delay 5 "$URL/readyz"; then
  echo
  echo "Done. $SERVICE is live at $URL"
else
  echo
  echo "Health check failed. Read the logs with:" >&2
  echo "  gcloud run services logs read $SERVICE --region=$REGION --limit=100" >&2
  exit 1
fi
