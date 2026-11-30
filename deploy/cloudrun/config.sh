# Shared settings for the Cloud Run backend. Sourced by the setup/configure
# scripts and by .github/workflows/deploy-backend-cloudrun.yml, so every tool
# agrees on project, regions and service names. Nothing secret lives here.
#
# Override any value by exporting it before running a script, e.g.
#   GCP_PROJECT=my-other-project ./deploy/cloudrun/setup.sh

# GCP project that hosts Cloud Run + Artifact Registry. Defaults to the
# Firebase project the frontend already deploys to.
GCP_PROJECT="${GCP_PROJECT:-gen-lang-client-0575996387}"

# GitHub repository allowed to deploy (Workload Identity Federation filter).
GITHUB_REPO="${GITHUB_REPO:-Niranjan-reddy99/parikshaai}"

# One multi-region Docker repository serves both Asian regions below.
AR_LOCATION="${AR_LOCATION:-asia}"
AR_REPO="${AR_REPO:-parikshagpt}"
IMAGE_NAME="${IMAGE_NAME:-api}"
IMAGE_BASE="${AR_LOCATION}-docker.pkg.dev/${GCP_PROJECT}/${AR_REPO}/${IMAGE_NAME}"

# Each backend runs in the same region as its Supabase database, because the
# backend makes many database calls per learner request:
#   production Supabase  = ap-northeast-2 (Seoul) -> Cloud Run asia-northeast3
#   staging Supabase     = ap-northeast-1 (Tokyo) -> Cloud Run asia-northeast1
# If Supabase moves to Mumbai later, move both to asia-south1 together.
PROD_SERVICE="${PROD_SERVICE:-parikshagpt-api}"
PROD_REGION="${PROD_REGION:-asia-northeast3}"
STAGING_SERVICE="${STAGING_SERVICE:-parikshagpt-api-staging}"
STAGING_REGION="${STAGING_REGION:-asia-northeast1}"

# Service accounts (created by setup.sh).
PROD_RUNTIME_SA="parikshagpt-api-prod@${GCP_PROJECT}.iam.gserviceaccount.com"
STAGING_RUNTIME_SA="parikshagpt-api-staging@${GCP_PROJECT}.iam.gserviceaccount.com"
DEPLOYER_SA="github-deployer@${GCP_PROJECT}.iam.gserviceaccount.com"

# Workload Identity Federation (keyless GitHub -> GCP login).
WIF_POOL="${WIF_POOL:-github}"
WIF_PROVIDER="${WIF_PROVIDER:-github-oidc}"

# Runtime sizing. One instance with one Uvicorn worker on purpose: caches, AI
# rate limits and the admin cache-invalidation hook are all process-local
# (see docs/architecture/platform-1000-users.md on the staging branch), so a
# second replica would serve stale data and double the AI quotas. Concurrency
# 80 lets that single instance handle 80 simultaneous requests.
RUN_CPU="${RUN_CPU:-1}"
RUN_MEMORY="${RUN_MEMORY:-1Gi}"
RUN_CONCURRENCY="${RUN_CONCURRENCY:-80}"
RUN_MIN_INSTANCES="${RUN_MIN_INSTANCES:-0}"
RUN_MAX_INSTANCES="${RUN_MAX_INSTANCES:-1}"
RUN_TIMEOUT="${RUN_TIMEOUT:-300}"

# Resolve "production" | "staging" into SERVICE / REGION / RUNTIME_SA.
select_target() {
  case "$1" in
    production) SERVICE="$PROD_SERVICE"; REGION="$PROD_REGION"; RUNTIME_SA="$PROD_RUNTIME_SA" ;;
    staging)    SERVICE="$STAGING_SERVICE"; REGION="$STAGING_REGION"; RUNTIME_SA="$STAGING_RUNTIME_SA" ;;
    *) echo "Unknown target '$1' (expected production or staging)" >&2; return 1 ;;
  esac
}
