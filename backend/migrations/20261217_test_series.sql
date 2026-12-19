-- Test Series: free ranked open mocks (backend/routers/test_series.py, plan in
-- docs/test-series-plan.md).
--
-- test_series_events         one row per test. series groups tests of one exam
--                            (e.g. 'appsc-group-1', 'appsc-group-2') for the tabs. status: draft -> locked (paper final,
--                            visible to students) -> scored (8:30 PM job) -> published
--                            (results visible). Students may START between
--                            start_opens_at and start_closes_at; each gets
--                            duration_minutes from their own start. marking holds
--                            {"correct": 1, "wrong": 0.33} (wrong = marks taken off).
-- test_series_questions      the paper, frozen as a copy (a later edit of the bank
--                            question does not change a test already taken). Correct
--                            answers and explanations live only here and are never
--                            sent to a phone before the results are published.
-- test_series_registrations  who registered (district, medium, leaderboard name choice).
-- test_series_attempts       one attempt per student per test: autosaved answers,
--                            server deadline, question order seed. ranked = false is a
--                            practice attempt started after the results were out.
-- test_series_results        score, rank and subject marks, written by the scoring job.
--
-- Students are keyed by firebase_uid, like the other student tables (a migrated
-- Supabase account resolves to its old id through user_id_mapping).
--
-- pg_cron calls /test-series/run every 5 minutes, 7:30 AM-10:25 PM IST
-- (2:00-16:55 UTC): it sends the "tomorrow" and "starts soon" reminders (so a
-- 10 AM test gets its 9:30 AM reminder), scores, and publishes. A call with
-- nothing to do does nothing. reminded_day_at / reminded_soon_at mark a reminder
-- as sent, so it goes out once.
--
-- RLS on, no policies: only the backend (service role) reads or writes.
-- Idempotent: safe to run more than once.

CREATE TABLE IF NOT EXISTS public.test_series_events (
    id                uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    slug              text        NOT NULL UNIQUE,
    series            text        NOT NULL DEFAULT '',
    title             text        NOT NULL,
    exam_name         text        NOT NULL,
    description       text        NOT NULL DEFAULT '',
    start_opens_at    timestamptz NOT NULL,
    start_closes_at   timestamptz NOT NULL,
    duration_minutes  integer     NOT NULL CHECK (duration_minutes BETWEEN 5 AND 300),
    results_at        timestamptz NOT NULL,
    marking           jsonb       NOT NULL DEFAULT '{"correct": 1, "wrong": 0}'::jsonb,
    status            text        NOT NULL DEFAULT 'draft'
                                  CHECK (status IN ('draft', 'locked', 'scored', 'published')),
    question_count    integer     NOT NULL DEFAULT 0,
    pdf_url           text,
    pdf_url_te        text,
    reminded_day_at   timestamptz,
    reminded_soon_at  timestamptz,
    scored_at         timestamptz,
    published_at      timestamptz,
    is_active         boolean     NOT NULL DEFAULT true,
    created_at        timestamptz NOT NULL DEFAULT now(),
    updated_at        timestamptz NOT NULL DEFAULT now(),
    CHECK (start_closes_at >= start_opens_at),
    CHECK (results_at >= start_closes_at)
);
CREATE INDEX IF NOT EXISTS test_series_events_status_idx
    ON public.test_series_events (status, start_opens_at);
ALTER TABLE public.test_series_events ADD COLUMN IF NOT EXISTS series text NOT NULL DEFAULT '';
ALTER TABLE public.test_series_events ADD COLUMN IF NOT EXISTS reminded_day_at timestamptz;
ALTER TABLE public.test_series_events ADD COLUMN IF NOT EXISTS reminded_soon_at timestamptz;
CREATE INDEX IF NOT EXISTS test_series_events_series_idx
    ON public.test_series_events (series, start_opens_at);
ALTER TABLE public.test_series_events ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.test_series_questions (
    id                  uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id            uuid        NOT NULL REFERENCES public.test_series_events (id) ON DELETE CASCADE,
    position            integer     NOT NULL CHECK (position >= 1),
    source_question_id  uuid,
    question_text       text        NOT NULL,
    passage             text,
    options             jsonb       NOT NULL,
    correct_answer      text        NOT NULL CHECK (correct_answer IN ('A', 'B', 'C', 'D', 'E')),
    subject             text        NOT NULL DEFAULT 'General',
    topic               text        NOT NULL DEFAULT '',
    explanation         text        NOT NULL DEFAULT '',
    explanation_te      text        NOT NULL DEFAULT '',
    image_url           text,
    created_at          timestamptz NOT NULL DEFAULT now(),
    UNIQUE (event_id, position)
);
ALTER TABLE public.test_series_questions ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.test_series_registrations (
    id                   bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    event_id             uuid        NOT NULL REFERENCES public.test_series_events (id) ON DELETE CASCADE,
    firebase_uid         text        NOT NULL,
    display_name         text        NOT NULL DEFAULT 'Aspirant',
    district             text        NOT NULL DEFAULT '',
    medium               text        NOT NULL DEFAULT 'en' CHECK (medium IN ('en', 'te')),
    show_on_leaderboard  boolean     NOT NULL DEFAULT true,
    registered_at        timestamptz NOT NULL DEFAULT now(),
    UNIQUE (event_id, firebase_uid)
);
ALTER TABLE public.test_series_registrations ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.test_series_attempts (
    id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id       uuid        NOT NULL REFERENCES public.test_series_events (id) ON DELETE CASCADE,
    firebase_uid   text        NOT NULL,
    started_at     timestamptz NOT NULL DEFAULT now(),
    deadline_at    timestamptz NOT NULL,
    answers        jsonb       NOT NULL DEFAULT '{}'::jsonb,
    marked         jsonb       NOT NULL DEFAULT '[]'::jsonb,
    last_saved_at  timestamptz,
    submitted_at   timestamptz,
    status         text        NOT NULL DEFAULT 'in_progress'
                               CHECK (status IN ('in_progress', 'submitted', 'auto_submitted')),
    ranked         boolean     NOT NULL DEFAULT true,
    order_seed     integer     NOT NULL,
    tab_switches   integer     NOT NULL DEFAULT 0,
    UNIQUE (event_id, firebase_uid)
);
CREATE INDEX IF NOT EXISTS test_series_attempts_event_status_idx
    ON public.test_series_attempts (event_id, status);
ALTER TABLE public.test_series_attempts ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.test_series_results (
    id              bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    event_id        uuid        NOT NULL REFERENCES public.test_series_events (id) ON DELETE CASCADE,
    firebase_uid    text        NOT NULL,
    score           numeric(8,2) NOT NULL,
    correct         integer     NOT NULL,
    wrong           integer     NOT NULL,
    unattempted     integer     NOT NULL,
    time_taken_s    integer     NOT NULL,
    subject_scores  jsonb       NOT NULL DEFAULT '{}'::jsonb,
    rank            integer     NOT NULL,
    percentile      numeric(5,2),
    created_at      timestamptz NOT NULL DEFAULT now(),
    UNIQUE (event_id, firebase_uid)
);
CREATE INDEX IF NOT EXISTS test_series_results_rank_idx
    ON public.test_series_results (event_id, rank);
ALTER TABLE public.test_series_results ENABLE ROW LEVEL SECURITY;

SELECT cron.schedule(
    'test-series-run',
    '*/5 2-16 * * *',
    $job$
    SELECT net.http_post(
        url := 'https://parikshagpt-api-578516808243.asia-northeast3.run.app/test-series/run',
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
