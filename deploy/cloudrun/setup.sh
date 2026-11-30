#!/usr/bin/env bash
# One-time Google Cloud setup for the Cloud Run backend. Safe to re-run:
# every step skips work that already exists.
#
# Prerequisites: gcloud installed, `gcloud auth login` done as a project Owner,
# and billing enabled on the project.
#
# Usage: ./deploy/cloudrun/setup.sh
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=config.sh
source "$SCRIPT_DIR/config.sh"

say() { printf '\n==> %s\n' "$*"; }

say "Using project $GCP_PROJECT"
gcloud config set project "$GCP_PROJECT" >/dev/null
PROJECT_NUMBER="$(gcloud projects describe "$GCP_PROJECT" --format='value(projectNumber)')"

say "Enabling APIs (Cloud Run, Artifact Registry, IAM, Vertex AI, Discovery Engine)"
gcloud services enable \
  run.googleapis.com \
  artifactregistry.googleapis.com \
  iam.googleapis.com \
  iamcredentials.googleapis.com \
  sts.googleapis.com \
  aiplatform.googleapis.com \
  discoveryengine.googleapis.com

say "Creating Docker repository $AR_REPO in $AR_LOCATION"
if ! gcloud artifacts repositories describe "$AR_REPO" --location="$AR_LOCATION" >/dev/null 2>&1; then
  gcloud artifacts repositories create "$AR_REPO" \
    --repository-format=docker \
    --location="$AR_LOCATION" \
    --description="ParikshaGPT backend images"
fi

say "Deleting old images after 14 days (limits storage cost)"
# Never delete the image a service is running: Cloud Run pulls it again on
# every cold start. The *-latest tags always point at the live images, and the
# 10 newest images stay available for rollbacks.
POLICY_FILE="$(mktemp)"
cat >"$POLICY_FILE" <<'JSON'
[
  {"name": "keep-live", "action": {"type": "Keep"},
   "condition": {"tagState": "TAGGED", "tagPrefixes": ["production-latest", "staging-latest"]}},
  {"name": "keep-recent", "action": {"type": "Keep"}, "mostRecentVersions": {"keepCount": 10}},
  {"name": "delete-old", "action": {"type": "Delete"}, "condition": {"olderThan": "1209600s"}}
]
JSON
gcloud artifacts repositories set-cleanup-policies "$AR_REPO" \
  --location="$AR_LOCATION" --policy="$POLICY_FILE" --no-dry-run >/dev/null
rm -f "$POLICY_FILE"

create_sa() {
  local email="$1" display="$2"
  local name="${email%%@*}"
  if ! gcloud iam service-accounts describe "$email" >/dev/null 2>&1; then
    gcloud iam service-accounts create "$name" --display-name="$display"
  fi
}

say "Creating service accounts"
create_sa "$PROD_RUNTIME_SA" "ParikshaGPT API (production runtime)"
create_sa "$STAGING_RUNTIME_SA" "ParikshaGPT API (staging runtime)"
create_sa "$DEPLOYER_SA" "GitHub Actions Cloud Run deployer"

say "Granting the deployer what it needs to ship images"
for role in roles/run.developer roles/artifactregistry.writer; do
  gcloud projects add-iam-policy-binding "$GCP_PROJECT" \
    --member="serviceAccount:$DEPLOYER_SA" --role="$role" --condition=None >/dev/null
done
# Moving the *-latest tags onto a new image deletes the old tag, which needs
# repository admin; scope it to this one repository only.
gcloud artifacts repositories add-iam-policy-binding "$AR_REPO" --location="$AR_LOCATION" \
  --member="serviceAccount:$DEPLOYER_SA" --role=roles/artifactregistry.repoAdmin >/dev/null
for runtime in "$PROD_RUNTIME_SA" "$STAGING_RUNTIME_SA"; do
  gcloud iam service-accounts add-iam-policy-binding "$runtime" \
    --member="serviceAccount:$DEPLOYER_SA" --role=roles/iam.serviceAccountUser >/dev/null
done

say "Setting up keyless GitHub login (Workload Identity Federation)"
if ! gcloud iam workload-identity-pools describe "$WIF_POOL" --location=global >/dev/null 2>&1; then
  gcloud iam workload-identity-pools create "$WIF_POOL" \
    --location=global --display-name="GitHub Actions"
fi
if ! gcloud iam workload-identity-pools providers describe "$WIF_PROVIDER" \
    --location=global --workload-identity-pool="$WIF_POOL" >/dev/null 2>&1; then
  gcloud iam workload-identity-pools providers create-oidc "$WIF_PROVIDER" \
    --location=global \
    --workload-identity-pool="$WIF_POOL" \
    --display-name="GitHub OIDC" \
    --issuer-uri="https://token.actions.githubusercontent.com" \
    --attribute-mapping="google.subject=assertion.sub,attribute.repository=assertion.repository,attribute.ref=assertion.ref" \
    --attribute-condition="assertion.repository=='${GITHUB_REPO}'"
fi
gcloud iam service-accounts add-iam-policy-binding "$DEPLOYER_SA" \
  --role=roles/iam.workloadIdentityUser \
  --member="principalSet://iam.googleapis.com/projects/${PROJECT_NUMBER}/locations/global/workloadIdentityPools/${WIF_POOL}/attribute.repository/${GITHUB_REPO}" \
  >/dev/null

PROVIDER_RESOURCE="projects/${PROJECT_NUMBER}/locations/global/workloadIdentityPools/${WIF_POOL}/providers/${WIF_PROVIDER}"

cat <<EOF

Setup complete.

Add this GitHub repository secret (Settings -> Secrets and variables -> Actions):

  Name:  GCP_WIF_PROVIDER
  Value: ${PROVIDER_RESOURCE}

Next steps (see deploy/cloudrun/README.md):
  1. Run the "Deploy backend to Cloud Run" workflow once per target to build the first image.
  2. ./deploy/cloudrun/configure.sh production <your-production-env-file>
  3. ./deploy/cloudrun/configure.sh staging <your-staging-env-file>
  4. Set a budget alert in the Cloud console (Billing -> Budgets & alerts).
EOF
