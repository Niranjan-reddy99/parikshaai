-- ParikshaGPT Sprint: daily challenge scores (backend/routers/sprint.py).
--
-- One row per player per day. player_key is 'u:<uid>' for a signed-in student or
-- 'd:<device id>' for a guest; signing in moves a guest row onto the student.
-- Only signed-in rows (user_uid set) are shown by name on the leaderboard.
--
-- RLS on with no policies: only the backend (service role) reads or writes.
-- Idempotent: safe to run more than once.

CREATE TABLE IF NOT EXISTS public.sprint_daily (
    id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    play_date       date        NOT NULL,
    player_key      text        NOT NULL,
    device_id       text,
    user_uid        text,
    display_name    text,
    avatar_id       text,
    score           integer     NOT NULL CHECK (score BETWEEN 0 AND 900),
    maths_correct   integer     NOT NULL DEFAULT 0 CHECK (maths_correct >= 0),
    choice_correct  integer     NOT NULL DEFAULT 0 CHECK (choice_correct >= 0),
    choice_total    integer     NOT NULL DEFAULT 0 CHECK (choice_total >= 0),
    accuracy        integer     NOT NULL DEFAULT 0 CHECK (accuracy BETWEEN 0 AND 100),
    duration_ms     integer     NOT NULL DEFAULT 0 CHECK (duration_ms >= 0),
    created_at      timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT sprint_daily_one_per_day UNIQUE (play_date, player_key)
);

CREATE INDEX IF NOT EXISTS sprint_daily_date_score_idx
    ON public.sprint_daily (play_date, score DESC, created_at);

-- For a table created before avatar_id was added.
ALTER TABLE public.sprint_daily ADD COLUMN IF NOT EXISTS avatar_id text;

ALTER TABLE public.sprint_daily ENABLE ROW LEVEL SECURITY;
