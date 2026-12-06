-- Update notifications: new papers for a student's exam, and announcements.
--
-- push_subscriptions gets two switches per browser:
--   daily_reminder  the 7 PM "Today's 10" reminder (existing behaviour)
--   updates         new papers for their exam + announcements from the team
--
-- push_broadcasts is the queue of update notifications. Rows are added by:
--   * the papers trigger below, when a paper becomes visible to students
--     (kind 'new_paper'; one per exam + year, so a re-uploaded paper is not
--     announced twice);
--   * the owner, for an announcement (kind 'announcement'), e.g.
--       INSERT INTO public.push_broadcasts (kind, title, body, url, commission)
--       VALUES ('announcement', 'Group 2 mock test is live',
--               'A full-length mock based on the 2023 paper. Try it today.', '/', 'APPSC');
--     (commission NULL sends to everyone with updates on).
--
-- pg_cron calls the backend's /reminders/updates/run every hour; the backend
-- sends pending rows between 9 AM and 9 PM IST and marks them sent.
--
-- RLS on, no policies: only the backend (service role) reads or writes.
-- Idempotent: safe to run more than once.

ALTER TABLE public.push_subscriptions
    ADD COLUMN IF NOT EXISTS daily_reminder boolean NOT NULL DEFAULT true,
    ADD COLUMN IF NOT EXISTS updates        boolean NOT NULL DEFAULT true;

CREATE TABLE IF NOT EXISTS public.push_broadcasts (
    id            bigserial PRIMARY KEY,
    kind          text        NOT NULL CHECK (kind IN ('announcement', 'new_paper')),
    title         text        NOT NULL CHECK (char_length(title) BETWEEN 1 AND 80),
    body          text        NOT NULL DEFAULT '' CHECK (char_length(body) <= 200),
    url           text        NOT NULL DEFAULT '/' CHECK (url LIKE '/%'),
    commission    text,
    paper_id      uuid,
    exam_name     text,
    exam_year     integer,
    dedupe_key    text        UNIQUE,
    status        text        NOT NULL DEFAULT 'pending'
                              CHECK (status IN ('pending', 'sending', 'sent', 'failed', 'skipped')),
    sent_count    integer     NOT NULL DEFAULT 0,
    failed_count  integer     NOT NULL DEFAULT 0,
    error         text,
    created_at    timestamptz NOT NULL DEFAULT now(),
    sent_at       timestamptz
);
CREATE INDEX IF NOT EXISTS push_broadcasts_pending_idx
    ON public.push_broadcasts (created_at) WHERE status = 'pending';
ALTER TABLE public.push_broadcasts ENABLE ROW LEVEL SECURITY;

-- Papers already visible are not "new": record them as skipped so a later
-- re-upload of the same exam + year does not announce it.
INSERT INTO public.push_broadcasts (kind, title, body, url, paper_id, exam_name, exam_year, dedupe_key, status)
SELECT 'new_paper',
       left(coalesce(nullif(p.display_name, ''), p.exam_name) || ' ' || p.exam_year, 80),
       '', '/', p.id, p.exam_name, p.exam_year,
       'paper:' || lower(p.exam_name) || ':' || p.exam_year, 'skipped'
FROM public.papers p
WHERE p.lifecycle_status = 'ingested'
  AND p.publish_status IN ('publishable', 'publishable_with_hidden_rows')
ON CONFLICT (dedupe_key) DO NOTHING;

-- Queue a 'new_paper' notification when a paper becomes visible to students.
-- Never blocks the paper write: any error is swallowed with a warning.
CREATE OR REPLACE FUNCTION public.queue_new_paper_broadcast() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    is_public  boolean := NEW.lifecycle_status = 'ingested'
                          AND NEW.publish_status IN ('publishable', 'publishable_with_hidden_rows');
    was_public boolean := TG_OP = 'UPDATE'
                          AND OLD.lifecycle_status = 'ingested'
                          AND OLD.publish_status IN ('publishable', 'publishable_with_hidden_rows');
BEGIN
    IF is_public AND NOT was_public AND NEW.exam_name IS NOT NULL AND NEW.exam_year IS NOT NULL THEN
        BEGIN
            INSERT INTO public.push_broadcasts (kind, title, body, url, paper_id, exam_name, exam_year, dedupe_key)
            VALUES (
                'new_paper',
                left(coalesce(nullif(NEW.display_name, ''), NEW.exam_name) || ' ' || NEW.exam_year, 80),
                '', '/', NEW.id, NEW.exam_name, NEW.exam_year,
                'paper:' || lower(NEW.exam_name) || ':' || NEW.exam_year
            )
            ON CONFLICT (dedupe_key) DO NOTHING;
        EXCEPTION WHEN OTHERS THEN
            RAISE WARNING 'queue_new_paper_broadcast failed for paper %: %', NEW.id, SQLERRM;
        END;
    END IF;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.queue_new_paper_broadcast() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS papers_queue_new_paper_broadcast ON public.papers;
CREATE TRIGGER papers_queue_new_paper_broadcast
    AFTER INSERT OR UPDATE OF lifecycle_status, publish_status ON public.papers
    FOR EACH ROW EXECUTE FUNCTION public.queue_new_paper_broadcast();

-- Every hour at :05. Re-scheduling with the same name replaces the job.
SELECT cron.schedule(
    'push-updates',
    '5 * * * *',
    $job$
    SELECT net.http_post(
        url := 'https://parikshagpt-api-578516808243.asia-northeast3.run.app/reminders/updates/run',
        headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'X-Cron-Key', (SELECT value FROM public.app_secrets WHERE name = 'reminders_cron_key')
        ),
        body := '{}'::jsonb,
        timeout_milliseconds := 120000
    );
    $job$
);
