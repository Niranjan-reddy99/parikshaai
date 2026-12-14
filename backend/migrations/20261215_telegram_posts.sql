-- Telegram channel auto-poster (backend/routers/telegram.py).
--
-- telegram_posts  one row per post per day and kind (ca_post 6:30 PM, ca_quiz 7 PM,
--                 pyq_quiz 8 AM next day, weekly Sunday 6 PM, notice = the owner's
--                 "nothing to post today" message). The unique (post_date, kind) key
--                 and the status column are what stop a post going out twice:
--                 new -> previewed (sent to the owner) -> approved (owner tapped
--                 Approve) -> posting -> posted; or skipped / expired / failed.
--                 Nothing reaches the channel without 'approved'.
--                 payload     the content frozen at preview time
--                 excluded    quiz questions the owner switched off
--                 final_steps the exact messages being posted (frozen at the first try)
--                 sent        messages already posted, so a retry resumes, never repeats
-- telegram_polls  every quiz poll posted, with its vote counts (from Telegram), for
--                 the Sunday "toughest questions of the week" post.
--
-- app_settings:
--   telegram_mode              'off' | 'dry_run' (logs only, sends nothing) | 'live'
--   telegram_lang              'both' | 'en' | 'te'
--   telegram_channel_username  the channel's public @name (for Share links), or ''
-- Starts in dry_run: nothing is sent until the owner sets 'live'.
--
-- pg_cron calls /telegram/run every 10 minutes at 7:30-8:20 AM IST (2:00-2:50 UTC)
-- and 3:30-9:20 PM IST (10:00-15:50 UTC). Calls with nothing to do do nothing.
--
-- RLS on, no policies: only the backend (service role) reads or writes.
-- Idempotent: safe to run more than once.

CREATE TABLE IF NOT EXISTS public.telegram_posts (
    id                   bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    post_date            date        NOT NULL,
    kind                 text        NOT NULL
                                     CHECK (kind IN ('ca_post', 'ca_quiz', 'pyq_quiz', 'weekly', 'notice')),
    edition_date         date,
    batch                text,
    refs                 jsonb       NOT NULL DEFAULT '[]'::jsonb,
    scheduled_at         timestamptz NOT NULL,
    status               text        NOT NULL DEFAULT 'new'
                                     CHECK (status IN ('new', 'previewed', 'approved', 'posting',
                                                       'posted', 'skipped', 'expired', 'failed')),
    payload              jsonb       NOT NULL DEFAULT '{}'::jsonb,
    excluded             jsonb       NOT NULL DEFAULT '[]'::jsonb,
    final_steps          jsonb,
    preview_message_ids  jsonb       NOT NULL DEFAULT '[]'::jsonb,
    sent                 jsonb       NOT NULL DEFAULT '[]'::jsonb,
    attempts             integer     NOT NULL DEFAULT 0,
    error                text,
    decided_at           timestamptz,
    posted_at            timestamptz,
    created_at           timestamptz NOT NULL DEFAULT now(),
    updated_at           timestamptz NOT NULL DEFAULT now(),
    UNIQUE (post_date, kind)
);
CREATE INDEX IF NOT EXISTS telegram_posts_status_idx ON public.telegram_posts (status, scheduled_at);
CREATE INDEX IF NOT EXISTS telegram_posts_batch_idx  ON public.telegram_posts (batch);

CREATE TABLE IF NOT EXISTS public.telegram_polls (
    poll_id         text        PRIMARY KEY,
    post_id         bigint      NOT NULL REFERENCES public.telegram_posts (id) ON DELETE CASCADE,
    ref             text        NOT NULL,
    message_id      bigint,
    question        text        NOT NULL,
    options         jsonb       NOT NULL DEFAULT '[]'::jsonb,
    correct_option  smallint    NOT NULL CHECK (correct_option BETWEEN 0 AND 3),
    total_voters    integer     NOT NULL DEFAULT 0,
    option_votes    jsonb       NOT NULL DEFAULT '[]'::jsonb,
    posted_at       timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS telegram_polls_posted_idx ON public.telegram_polls (posted_at);
CREATE INDEX IF NOT EXISTS telegram_polls_post_idx   ON public.telegram_polls (post_id);

ALTER TABLE public.telegram_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.telegram_polls ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.telegram_posts, public.telegram_polls FROM anon, authenticated;

INSERT INTO public.app_settings (name, value) VALUES
    ('telegram_mode', 'dry_run'),
    ('telegram_lang', 'both'),
    ('telegram_channel_username', '')
ON CONFLICT (name) DO NOTHING;

SELECT cron.schedule(
    'telegram-run',
    '*/10 2,10-15 * * *',
    $job$
    SELECT net.http_post(
        url := 'https://parikshagpt-api-578516808243.asia-northeast3.run.app/telegram/run',
        headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'X-Cron-Key', (SELECT value FROM public.app_secrets WHERE name = 'reminders_cron_key')
        ),
        body := '{}'::jsonb,
        timeout_milliseconds := 290000
    );
    $job$
);

NOTIFY pgrst, 'reload schema';
