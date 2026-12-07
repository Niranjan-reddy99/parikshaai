-- Daily current affairs: up to 10 exam-relevant cards a day, in English and
-- Telugu, with 5 MCQs, published at 6 PM IST.
--
-- ca_editions  one row per day. The backend builds it in steps (collect, pick,
--              write, check, Telugu) across several scheduled calls, keeping
--              its progress in `state`, then marks it 'ready'. At 6 PM it is
--              'published' (only while app_settings.ca_mode = 'live').
-- ca_items     the day's cards (en / te JSON). `hidden` takes a card off the
--              page; `sources` is internal and never sent to students.
-- ca_mcqs      the day's practice questions (en / te JSON, answer A-D).
-- ca_reports   "Report error" taps; a card is hidden after 3 different people
--              report it, until an admin shows it again.
--
-- app_settings.ca_mode: 'hidden' (default; editions are built and only admins
-- can preview them) or 'live' (published at 6 PM, with a push notification).
--
-- pg_cron calls /ca/run every 10 minutes from 4:30 PM to 7:20 PM IST (each call
-- does the next step; calls after the edition is done do nothing) and
-- /ca/publish at 6:00 PM IST.
--
-- RLS on, no policies: only the backend (service role) reads or writes.
-- Idempotent: safe to run more than once.

CREATE TABLE IF NOT EXISTS public.ca_editions (
    edition_date  date        PRIMARY KEY,
    status        text        NOT NULL DEFAULT 'building'
                              CHECK (status IN ('building', 'ready', 'published', 'failed')),
    stage         text        NOT NULL DEFAULT 'collect',
    state         jsonb       NOT NULL DEFAULT '{}'::jsonb,
    stats         jsonb       NOT NULL DEFAULT '{}'::jsonb,
    publish_at    timestamptz NOT NULL,
    published_at  timestamptz,
    locked_until  timestamptz NOT NULL DEFAULT '1970-01-01T00:00:00Z',
    attempts      integer     NOT NULL DEFAULT 0,
    error         text,
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.ca_items (
    id            bigserial   PRIMARY KEY,
    edition_date  date        NOT NULL REFERENCES public.ca_editions (edition_date) ON DELETE CASCADE,
    rank          integer     NOT NULL CHECK (rank BETWEEN 1 AND 10),
    category      text        NOT NULL,
    tags          text[]      NOT NULL DEFAULT '{}',
    en            jsonb       NOT NULL,
    te            jsonb,
    sources       jsonb       NOT NULL DEFAULT '[]'::jsonb,
    hidden        boolean     NOT NULL DEFAULT false,
    report_count  integer     NOT NULL DEFAULT 0,
    created_at    timestamptz NOT NULL DEFAULT now(),
    UNIQUE (edition_date, rank)
);

CREATE TABLE IF NOT EXISTS public.ca_mcqs (
    id            bigserial   PRIMARY KEY,
    edition_date  date        NOT NULL REFERENCES public.ca_editions (edition_date) ON DELETE CASCADE,
    rank          integer     NOT NULL CHECK (rank BETWEEN 1 AND 5),
    item_rank     integer,
    answer        text        NOT NULL CHECK (answer IN ('A', 'B', 'C', 'D')),
    en            jsonb       NOT NULL,
    te            jsonb,
    created_at    timestamptz NOT NULL DEFAULT now(),
    UNIQUE (edition_date, rank)
);

CREATE TABLE IF NOT EXISTS public.ca_reports (
    id            bigserial   PRIMARY KEY,
    item_id       bigint      NOT NULL REFERENCES public.ca_items (id) ON DELETE CASCADE,
    reporter_key  text        NOT NULL,
    reason        text        NOT NULL DEFAULT '' CHECK (char_length(reason) <= 300),
    created_at    timestamptz NOT NULL DEFAULT now(),
    UNIQUE (item_id, reporter_key)
);

CREATE INDEX IF NOT EXISTS ca_editions_published_idx
    ON public.ca_editions (edition_date DESC) WHERE status = 'published';
CREATE INDEX IF NOT EXISTS ca_items_edition_idx ON public.ca_items (edition_date, rank);
CREATE INDEX IF NOT EXISTS ca_mcqs_edition_idx ON public.ca_mcqs (edition_date, rank);
CREATE INDEX IF NOT EXISTS ca_reports_item_idx ON public.ca_reports (item_id);

ALTER TABLE public.ca_editions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ca_items    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ca_mcqs     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ca_reports  ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ca_editions, public.ca_items, public.ca_mcqs, public.ca_reports FROM anon, authenticated;

INSERT INTO public.app_settings (name, value) VALUES ('ca_mode', 'hidden')
ON CONFLICT (name) DO NOTHING;

-- Build steps: every 10 minutes, 11:00-13:50 UTC = 4:30-7:20 PM IST.
SELECT cron.schedule(
    'ca-build',
    '*/10 11-13 * * *',
    $job$
    SELECT net.http_post(
        url := 'https://parikshagpt-api-578516808243.asia-northeast3.run.app/ca/run',
        headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'X-Cron-Key', (SELECT value FROM public.app_secrets WHERE name = 'reminders_cron_key')
        ),
        body := '{}'::jsonb,
        timeout_milliseconds := 290000
    );
    $job$
);

-- Publish: 12:30 UTC = 6:00 PM IST.
SELECT cron.schedule(
    'ca-publish',
    '30 12 * * *',
    $job$
    SELECT net.http_post(
        url := 'https://parikshagpt-api-578516808243.asia-northeast3.run.app/ca/publish',
        headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'X-Cron-Key', (SELECT value FROM public.app_secrets WHERE name = 'reminders_cron_key')
        ),
        body := '{}'::jsonb,
        timeout_milliseconds := 120000
    );
    $job$
);
