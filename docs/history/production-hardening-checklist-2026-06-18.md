# Production Hardening Checklist — 2026-06-18

## Required Before Scaling

1. Apply the Supabase RLS hardening migration:
   - `backend/migrations/20260618_harden_user_data_rls.sql`
   - Verify policies in Supabase SQL editor:
     ```sql
     select schemaname, tablename, policyname, roles, cmd
     from pg_policies
     where tablename in (
       'user_attempts',
       'user_stats_cache',
       'srs_schedule',
       'bookmarks',
       'user_subscriptions'
     )
     order by tablename, policyname;
     ```

2. Deploy Firestore rules:
   - `firebase deploy --only firestore:rules`
   - Confirm `exam_sessions` only accepts the validated session shape.

3. Configure production CORS explicitly on Render:
   - `CORS_ORIGINS=https://parikshagpt.in,https://www.parikshagpt.in,https://<admin-domain>`
   - Leave `CORS_ORIGIN_REGEX` empty unless there is a controlled preview-domain policy.

4. Update uptime checks:
   - Use `/meta/warm` for cron wakeups that should keep the public question-bank metadata warm.
   - Use `/livez` for lightweight Render health checks.
   - Use `/readyz` for deployment readiness checks that should fail when Supabase is down.

5. Rotate any local credentials that were ever shared:
   - `backend/gcp-key.json`
   - `.env`
   - `backend/.env`

## Next Scaling Guardrails

1. Move rate limiting to Redis before running multiple backend instances.
2. Move admin upload/extraction jobs to a worker queue.
3. Split public and admin APIs into separate deployable services.
4. Add structured request logs with request IDs and error tracking.
