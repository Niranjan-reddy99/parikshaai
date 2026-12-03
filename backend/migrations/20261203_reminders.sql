-- Daily reminders: phone push notifications and re-engagement emails.
--
-- push_subscriptions  one row per browser that allowed notifications (Web Push).
-- reminder_prefs      per-student email state: opt-out, last send, unsubscribe token.
-- reminder_runs       one row per scheduled run, for monitoring.
-- app_secrets         server-generated secrets (VAPID keys, cron key). Created and
--                     read only by the backend's service role.
-- app_settings        small switches the backend reads, e.g. reminders_email_enabled
--                     (off until the owner has reviewed the email).
--
-- Every table has RLS on and no policies: only the backend (service role) can read
-- or write them; the public anon key sees nothing.
--
-- The schedule: pg_cron calls the backend's /reminders/run at 19:00 IST (13:30 UTC)
-- through pg_net, with a random key that only the database and backend know.
--
-- Idempotent: safe to run more than once.

CREATE EXTENSION IF NOT EXISTS pg_net;

CREATE TABLE IF NOT EXISTS public.app_secrets (
    name        text PRIMARY KEY,
    value       text        NOT NULL,
    created_at  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.app_secrets ENABLE ROW LEVEL SECURITY;

INSERT INTO public.app_secrets (name, value)
VALUES ('reminders_cron_key', encode(extensions.gen_random_bytes(32), 'hex'))
ON CONFLICT (name) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.app_settings (
    name        text PRIMARY KEY,
    value       text        NOT NULL,
    updated_at  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;

INSERT INTO public.app_settings (name, value) VALUES
    ('reminders_email_enabled', 'false'),
    ('reminders_email_max_per_run', '25')
ON CONFLICT (name) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.push_subscriptions (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    firebase_uid    text        NOT NULL,
    endpoint        text        NOT NULL UNIQUE,
    p256dh          text        NOT NULL,
    auth            text        NOT NULL,
    commission      text,
    user_agent      text,
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now(),
    last_sent_date  date,
    failure_count   integer     NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS push_subscriptions_uid_idx ON public.push_subscriptions (firebase_uid);
ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.reminder_prefs (
    firebase_uid        text PRIMARY KEY,
    email_opt_out       boolean     NOT NULL DEFAULT false,
    email_last_sent_at  timestamptz,
    email_unanswered    integer     NOT NULL DEFAULT 0,
    unsubscribe_token   uuid        NOT NULL DEFAULT gen_random_uuid() UNIQUE,
    updated_at          timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.reminder_prefs ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.reminder_runs (
    id          bigserial PRIMARY KEY,
    ran_at      timestamptz NOT NULL DEFAULT now(),
    push_sent   integer     NOT NULL DEFAULT 0,
    push_failed integer     NOT NULL DEFAULT 0,
    email_sent  integer     NOT NULL DEFAULT 0,
    email_failed integer    NOT NULL DEFAULT 0,
    detail      jsonb
);
ALTER TABLE public.reminder_runs ENABLE ROW LEVEL SECURITY;

-- 19:00 IST every day. Re-scheduling with the same name replaces the job.
SELECT cron.schedule(
    'daily-reminders',
    '30 13 * * *',
    $job$
    SELECT net.http_post(
        url := 'https://parikshagpt-api-578516808243.asia-northeast3.run.app/reminders/run',
        headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'X-Cron-Key', (SELECT value FROM public.app_secrets WHERE name = 'reminders_cron_key')
        ),
        body := '{}'::jsonb,
        timeout_milliseconds := 120000
    );
    $job$
);
