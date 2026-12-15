# Environment separation

There are two completely separate environments. Never reuse a Supabase project, Firebase project, service-role key, admin key, or AI credential between them.

| Area | Staging | Production / main |
| --- | --- | --- |
| Canonical local file | `.env.staging.local` | `.env.production.local` |
| Backend selector | `APP_ENV=staging` | `APP_ENV=production` |
| Frontend command | `npm run dev:staging` | `vite --mode production` only for local verification |
| Deployment | staging host secret store | production host secret store |

## Setup once

1. Use `.env.development.local`, `.env.staging.local`, and `.env.production.local`; do not commit them.
2. Enter the staging values only into staging files and the staging deployment secret store.
3. Enter production values only into production files and the production deployment secret store.
4. Use `APP_ENV=staging` when starting a local staging backend. Production deployments must set `APP_ENV=production` themselves.

## Verify before deploying

Run `npm run env:check:staging` before a staging deployment and `npm run env:check:production` before a production deployment. The checker reports only whether required variables are present; it never prints their values.

## Key rules

- `VITE_*` variables are public browser configuration. They must never contain a service-role, admin, payment, or AI-provider secret.
- `SUPABASE_SERVICE_KEY` and `ADMIN_API_KEY` are backend-only secrets.
- The backend loader prefers environment variables injected by the host; local files only fill missing values. This prevents a local file from overwriting a deployment secret.
- For Codex Cloud, add the values to the staging environment's Personal Vault/Environment Variables—not to source files—and select only that staging environment.
