-- Daily 10: one fixed set of practice questions per student per Indian calendar day,
-- so the same 10 questions appear on every device until the day ends.
--
-- firebase_uid is the same stats key used by user_attempts and user_stats_cache
-- (auth._resolve_uid_pair), so answers, streaks and daily sets all line up.
-- revision_ids is the subset of question_ids that came back from the student's
-- earlier mistakes.
--
-- Only the backend (service role) reads or writes this table: RLS is on and no
-- policies are defined, so the public anon key cannot see it.
--
-- Idempotent: safe to run more than once.

CREATE TABLE IF NOT EXISTS public.daily_sets (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    firebase_uid  text        NOT NULL,
    set_date      date        NOT NULL,
    commission    text        NOT NULL,
    question_ids  uuid[]      NOT NULL,
    revision_ids  uuid[]      NOT NULL DEFAULT '{}',
    created_at    timestamptz NOT NULL DEFAULT now(),
    completed_at  timestamptz,
    CONSTRAINT daily_sets_one_per_day UNIQUE (firebase_uid, set_date)
);

CREATE INDEX IF NOT EXISTS daily_sets_uid_date_idx
    ON public.daily_sets (firebase_uid, set_date DESC);

ALTER TABLE public.daily_sets ENABLE ROW LEVEL SECURITY;
