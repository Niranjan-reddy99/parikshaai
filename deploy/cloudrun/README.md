# Backend on Google Cloud Run

This folder moves the FastAPI backend (production and staging) from Render to
Google Cloud Run. The frontend stays on Firebase Hosting. Supabase, Firebase
Auth and Vertex AI do not change.

| File | What it does |
|---|---|
| `config.sh` | Project, regions, service names and sizing. The one place to change settings. |
| `setup.sh` | One-time GCP setup: APIs, image repository, service accounts, keyless GitHub login. |
| `configure.sh` | Creates or reconfigures a service from an env file copied out of Render. |
| `../../.github/workflows/deploy-backend-cloudrun.yml` | On push to `main` or `staging`: test, build, deploy, health-check, roll back on failure. |
| Cloudflare Worker `parikshagpt-warm` (not in this repo) | Pings the production Cloud Run `/readyz` every 10 minutes. See "Warm ping" below. |

## Render vs Cloud Run

| | Render Starter (production today) | Cloud Run (this setup) |
|---|---|---|
| Monthly cost | about ₹700 fixed | about ₹0 at current traffic (free tier), then pay per use |
| CPU / memory | 0.5 CPU / 512 MB | 1 vCPU / 1 GiB while serving, plus extra CPU during startup |
| Uvicorn workers | 1 | 1 (on purpose, see below) |
| Requests handled at once | about 40 (one sync thread pool) | 80 per instance, the same 40-thread pool for sync routes |
| Instances | 1 | 0 to 1 (scales to zero when idle) |
| Sleeps when idle | No (the free plan sleeps after 15 minutes) | Yes, but the 10-minute warm ping keeps it awake for almost nothing |
| Cold start | n/a | about 5–15 seconds when it does happen (estimate, not measured) |
| Region | Render region | Next to each Supabase database: Seoul for production, Tokyo for staging |
| Staging | Separate Render service | Separate Cloud Run service, scales to zero, effectively free |
| Deploys | Render auto-deploy | GitHub Actions, with automatic rollback if `/readyz` fails |

**Why one worker and one instance.** The response caches, AI rate limits and
the admin cache-invalidation hook all live in the process's memory. A second
worker or instance would serve stale catalog data after you publish a paper and
would double every user's AI quota. One instance at 1 vCPU with 80 concurrent
requests is far beyond today's load (13 weekly active learners). Raise
`RUN_MAX_INSTANCES` in `config.sh` only after caches and quotas move to the
database.

**Why Seoul and not Mumbai.** One page load makes several database calls, so
the backend must sit next to Supabase. Production Supabase is in Seoul. When
Supabase moves to Mumbai, change `PROD_REGION` to `asia-south1` at the same time.

**Free tier.** Cloud Run's monthly free allowance (2 million requests, 180,000
vCPU-seconds, 360,000 GiB-seconds) is counted per billing account and only for
time spent handling requests. Prices and region rules change, so check
https://cloud.google.com/run/pricing for your regions. Expect a few rupees a month
for image storage. Gemini/Vertex usage is billed separately, as it is today.

**Background work.** In this billing mode Cloud Run slows the CPU almost to zero
between requests. The small background writes (profile sync, user-ID backfill)
finish when the next request arrives, and the warm ping guarantees one every 10
minutes. PDF ingestion keeps running from your laptop with the local admin, as
it does today. Never upload papers against the Cloud Run URL.

## Migration steps

Do these on your own computer with `gcloud` installed. Keep Render running until step 8.

1. **Log in and run setup** (as a project Owner, with billing enabled):
   ```bash
   gcloud auth login
   ./deploy/cloudrun/setup.sh
   ```
   Add the printed `GCP_WIF_PROVIDER` value as a GitHub Actions secret.

2. **Set a budget alert.** Cloud console → Billing → Budgets & alerts → ₹100 a month,
   with email alerts at 50%, 90% and 100%.

3. **Build the first images.** GitHub → Actions → "Deploy backend to Cloud Run" →
   Run workflow, once with `production` and once with `staging`. Each run builds and
   pushes an image, then stops because the service doesn't exist yet. For staging,
   first copy this setup onto the `staging` branch (see "Staging branch" below).

4. **Copy settings out of Render.** For each Render service, open Environment and copy
   every variable as `KEY=value` lines into a file under `deploy/cloudrun/local/`
   (git ignores it), for example `deploy/cloudrun/local/production.env`.
   - The script drops `PORT` and the `GOOGLE_APPLICATION_CREDENTIALS_JSON` key file;
     Cloud Run uses its attached service account instead.
   - Add `https://parikshagpt-staging.web.app` to the staging file's `CORS_ORIGINS` if it isn't there.

5. **Create the services:**
   ```bash
   ./deploy/cloudrun/configure.sh production deploy/cloudrun/local/production.env
   ./deploy/cloudrun/configure.sh staging deploy/cloudrun/local/staging.env
   ```
   Each prints its `https://…run.app` URL after a passing `/readyz` check.

6. **Test on the run.app URLs before switching any traffic:**
   - Point the staging frontend at the new backend: set GitHub secret
     `STAGING_VITE_API_URL` to the staging run.app URL and push to `staging`.
   - On staging, check sign-in, practice, a mock test, the AI explanation and AI chat,
     the leaderboard, and a Razorpay test-mode payment.
   - For production, open `https://<prod-url>.run.app/readyz` and `/health`.

7. **Switch `api.parikshagpt.in` to Cloud Run.** Keep the same domain so the web app,
   the installed Android app and the Razorpay webhook keep working without changes.
   Cloud Run's built-in domain mapping is not offered in Seoul (`asia-northeast3`), and
   Firebase Hosting can only route to Cloud Run in its own project, so use a Cloudflare
   Worker (the domain's DNS is already on Cloudflare; the free plan covers 100,000
   requests a day):
   ```js
   export default {
     async fetch(request, env) {
       const url = new URL(request.url);
       url.hostname = "parikshagpt-api-578516808243.asia-northeast3.run.app";
       const forwarded = new Request(url, request);
       // Tell the backend who the visitor really is. CF-Connecting-IP is set by
       // Cloudflare and cannot be faked; the secret proves the header came from here.
       forwarded.headers.set("X-Client-IP", request.headers.get("CF-Connecting-IP") || "");
       if (env.PROXY_SECRET) forwarded.headers.set("X-Proxy-Secret", env.PROXY_SECRET);
       return fetch(forwarded);
     },
   };
   ```
   Give the Worker a secret named `PROXY_SECRET` (Worker → Settings → Variables and
   Secrets, type Secret; any long random value, e.g. from `openssl rand -hex 32`), and set
   the same value as `TRUSTED_PROXY_SECRET` on the Cloud Run service (as a Secret Manager
   secret). Update the Worker first, then Cloud Run: once Cloud Run has the secret, it
   stops trusting Cloudflare requests that do not carry it.
   Add a route `api.parikshagpt.in/*` for the Worker, and make sure the `api` DNS record
   is proxied (orange cloud). Confirm `https://api.parikshagpt.in/readyz` is answered by
   Cloud Run (`gcloud run services logs read parikshagpt-api --region=asia-northeast3`).
   To undo, remove the Worker route; traffic goes back to Render.

8. **Watch for a week, then cancel Render.** To roll back, remove the Worker route. After cancelling, remove the Render references in the main README.

## Warm ping

The warm ping runs as a separate Cloudflare Worker named `parikshagpt-warm`, with the
Cron Trigger `*/10 * * * *`. It used to be a scheduled GitHub Actions job, but on a
private repository that job alone would use about 4,300 of the 2,000 free Actions
minutes each month. The Worker calls the `run.app` URL directly, not
`api.parikshagpt.in`, because a Worker's request to a hostname on its own zone does not
pass through that zone's other Worker routes.

```js
export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(
      fetch("https://parikshagpt-api-578516808243.asia-northeast3.run.app/readyz")
    );
  },
};
```

## Staging branch

`main` and `staging` have separate histories, so the workflow only deploys staging
once these files exist on `staging` too. After this setup is merged into `main`:

```bash
git checkout staging
git checkout main -- .github/workflows/deploy-backend-cloudrun.yml deploy/cloudrun .gitignore
git rm .github/workflows/wake-render.yml
git commit -m "ci: deploy staging backend to Cloud Run"
git push
```

Check the `.gitignore` merge before committing, because the staging copy may differ.

## Day-to-day

- **Code changes:** push to `main` or `staging`. The workflow tests, builds, deploys and
  checks `/readyz`, and returns traffic to the previous revision if the check fails.
- **Changing an environment variable:** edit your local env file and run `configure.sh`
  again. It replaces all variables with the file's contents.
- **Logs:** `gcloud run services logs read parikshagpt-api --region=asia-northeast3 --limit=100`
- **Manual rollback:** Cloud console → Cloud Run → service → Revisions → route traffic to an older revision.
