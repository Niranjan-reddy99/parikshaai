# Main release 01 — reliable installation and checked deployments

Authorized on 14 October 2026: incremental fixes pushed directly to main, one feature at a time. New AI Chat/Explainer Mode remains excluded. Source work stays on staging-redesign; this release is built from exact main 4f4345242f6d81d49da916b704228b3b82342ef7, not a merge of the redesign history.

## Scope

Only four main files change:

- package-lock.json: repair missing/misplaced optional WASM dependency entries; no existing locked version or package.json declaration changes.
- .github/workflows/ci.yml: Node22, frozen npm ci, admin build and workflow_call so production publication can depend on these checks.
- .github/workflows/firebase-deploy.yml: require successful same-revision frontend/backend CI, Node22/npm ci, pinned Firebase tooling, serialized deployments and a public release.json containing frontend commit/build time. The metadata explicitly does not claim backend deployment verification. Firebase credentials are read from the existing secret environment rather than passed as a command argument.
- backend/tests/test_public.py: the answer-visibility fixture explicitly receives premium access, allowing it to test visibility filtering. Production access logic and payment handling remain unchanged.

No product page, payment router, membership record, database migration, notification or new AI feature is included. Existing package versions remain unchanged. The patch alongside this report is the exact reviewable delta from main.

## Verification before push

An isolated exact-main source copy was installed and checked using Node22.23.3 and a fresh Python3.13.5 virtual environment containing exactly main's declared backend development dependencies. Frozen install, type check, 301 frontend tests, 442 backend tests, backend import, learner build and admin build passed. Workflow YAML and release metadata generation were checked. All backend tests used inert credentials/mocks; no real database/payment/provider calls were made. This proves local candidate checks, not real OAuth/payment/device journeys or a completed GitHub publication.

## Promotion and rollback

Promote the four candidate files as one fast-forward commit on the inspected main parent, preserving all unrelated main files. Stop if main advances or any baseline differs. Existing authorization covers this push and its normal main publication workflow. Verify the resulting workflow and frontend release.json separately; a successful Git push alone is not deployment evidence.

If publication fails, inspect the failed job before another release. Restore the previous Firebase Hosting frontend release if required. A backend rollback/restart must be checked separately because Render's actual auto-deploy settings are not available here. No schema rollback is needed for this release.

## Next, separately

Do not combine later features with this release. Existing-route access controls/public-startup protection are suitable next independent safety releases. Payment protections need compatible database/provider verification before promotion, with existing paid membership data preserved. No notification broadcast or new Explainer Mode is authorized by this release.


## Recorded outcome

The reviewed four-file candidate was pushed directly to main as `ebfd9845163f801c2cbbc4cf914f730f9745d7f5` on 14 October 2026. The main remote ref and exact changed-file set were verified after push. Source preparation is saved on staging-redesign; the working branch was not switched.

Live publication is unverified: this environment's proxy rejects GitHub workflow-status API and production-host reads, and there is no dashboard token available. The production workflow is configured to run on this main push, but push success is not evidence its checks or Firebase deployment completed. Hold the next production feature until the run is confirmed. No application/payment logic or live database/user record was changed by the release itself.
