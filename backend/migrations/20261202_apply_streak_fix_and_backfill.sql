-- Apply the streak / IST fix from 20260803_fix_streak_and_ist_daily_boundary.sql,
-- which was written but never run on staging or production (checked 2026-12-02:
-- the live on_user_attempt_insert still used UTC and never recalculated streak, so
-- every user's server-side streak was frozen at 1 or 0).
--
-- Differences from the 20260803 function body: a same-day attempt now keeps the
-- streak at least 1 (a user stuck at 0 who practises today shows 1, not 0), and a
-- NULL streak is treated as 0.
--
-- Section 2 then repairs existing rows once: it recomputes `streak` as the length of
-- the run of consecutive practice days ending on each user's latest active day, and
-- sets `last_active` to that day, using the stored `daily_activity` keys. Older keys
-- were written in UTC, so a run that crossed midnight IST may be off by a day; new
-- activity is keyed in IST from now on.
--
-- Idempotent: safe to run more than once.

-- 1. Trigger function
CREATE OR REPLACE FUNCTION public.on_user_attempt_insert()
RETURNS TRIGGER AS $$
DECLARE
    v_commission text;
    v_date_str text;
    v_subj_key text;
    v_xp_inc integer;
    v_correct_inc integer;
    v_dt timestamptz;
    v_today date;

    v_all_time date := '1970-01-01';
    v_monthly date;
    v_weekly date;
    v_period date;

    v_stats record;
    v_by_subject jsonb;
    v_subj_stats jsonb;
    v_daily jsonb;
    v_firebase_uid text;
    v_new_streak integer;
BEGIN
    -- Resolve firebase_uid: use directly if set, else look up via user_id_mapping
    v_firebase_uid := NEW.firebase_uid;
    IF v_firebase_uid IS NULL AND NEW.user_id IS NOT NULL THEN
        SELECT firebase_uid INTO v_firebase_uid
        FROM public.user_id_mapping
        WHERE supabase_uid = NEW.user_id
        LIMIT 1;
    END IF;

    -- Nothing to key on — skip stats update
    IF v_firebase_uid IS NULL THEN
        RETURN NEW;
    END IF;

    v_dt := NEW.attempted_at;
    v_today := (v_dt AT TIME ZONE 'Asia/Kolkata')::date;
    v_date_str := to_char(v_dt AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD');
    v_subj_key := COALESCE(NEW.subject, 'General');

    v_xp_inc := CASE WHEN NEW.is_correct THEN 10 ELSE 2 END;
    v_correct_inc := CASE WHEN NEW.is_correct THEN 1 ELSE 0 END;

    -- Calculate periods for leaderboard
    v_monthly := date_trunc('month', v_dt AT TIME ZONE 'Asia/Kolkata')::date;
    v_weekly := date_trunc('week', v_dt AT TIME ZONE 'Asia/Kolkata')::date;
    v_commission := public.parse_leaderboard_commission(NEW.exam_name);

    -- A. Update leaderboard_stats (All-time, Monthly, Weekly)
    FOREACH v_period IN ARRAY ARRAY[v_all_time, v_monthly, v_weekly] LOOP
        INSERT INTO public.leaderboard_stats (
            firebase_uid, commission, period_start, attempted_count, correct_count, score, last_attempt_at
        ) VALUES (
            v_firebase_uid, v_commission, v_period, 1, v_correct_inc, v_xp_inc, v_dt
        )
        ON CONFLICT (firebase_uid, commission, period_start)
        DO UPDATE SET
            attempted_count = public.leaderboard_stats.attempted_count + 1,
            correct_count = public.leaderboard_stats.correct_count + v_correct_inc,
            score = public.leaderboard_stats.score + v_xp_inc,
            last_attempt_at = GREATEST(public.leaderboard_stats.last_attempt_at, v_dt);
    END LOOP;

    -- B. Update user_stats_cache
    SELECT * INTO v_stats FROM public.user_stats_cache WHERE firebase_uid = v_firebase_uid;

    IF v_stats.firebase_uid IS NULL THEN
        -- Create stats row if not exists
        v_by_subject := jsonb_build_object(
            v_subj_key, jsonb_build_object(
                'correct', v_correct_inc,
                'incorrect', CASE WHEN NEW.is_correct THEN 0 ELSE 1 END,
                'total', 1
            )
        );
        v_daily := jsonb_build_object(v_date_str, 1);

        INSERT INTO public.user_stats_cache (
            firebase_uid, by_subject, streak, last_active, xp, total_answered, daily_activity, updated_at
        ) VALUES (
            v_firebase_uid, v_by_subject, 1, v_today, v_xp_inc, 1, v_daily, v_dt
        );
    ELSE
        -- Update by_subject JSON
        v_by_subject := COALESCE(v_stats.by_subject, '{}'::jsonb);
        IF v_by_subject ? v_subj_key THEN
            v_subj_stats := v_by_subject -> v_subj_key;
            v_subj_stats := jsonb_set(v_subj_stats, '{total}', ((v_subj_stats ->> 'total')::int + 1)::text::jsonb);
            IF NEW.is_correct THEN
                v_subj_stats := jsonb_set(v_subj_stats, '{correct}', ((v_subj_stats ->> 'correct')::int + 1)::text::jsonb);
            ELSE
                v_subj_stats := jsonb_set(v_subj_stats, '{incorrect}', ((v_subj_stats ->> 'incorrect')::int + 1)::text::jsonb);
            END IF;
            v_by_subject := jsonb_set(v_by_subject, ARRAY[v_subj_key], v_subj_stats);
        ELSE
            v_by_subject := jsonb_set(v_by_subject, ARRAY[v_subj_key], jsonb_build_object(
                'correct', v_correct_inc,
                'incorrect', CASE WHEN NEW.is_correct THEN 0 ELSE 1 END,
                'total', 1
            ));
        END IF;

        -- Update daily_activity JSON
        v_daily := COALESCE(v_stats.daily_activity, '{}'::jsonb);
        IF v_daily ? v_date_str THEN
            v_daily := jsonb_set(v_daily, ARRAY[v_date_str], ((v_daily ->> v_date_str)::int + 1)::text::jsonb);
        ELSE
            v_daily := jsonb_set(v_daily, ARRAY[v_date_str], '1'::jsonb);
        END IF;

        -- Recalculate streak: same day → unchanged, exactly one day later →
        -- +1, anything else (a gap, or a clock going backwards) → restart at 1.
        v_new_streak := CASE
            WHEN v_stats.last_active = v_today THEN GREATEST(COALESCE(v_stats.streak, 0), 1)
            WHEN v_stats.last_active = v_today - 1 THEN COALESCE(v_stats.streak, 0) + 1
            ELSE 1
        END;

        UPDATE public.user_stats_cache
        SET by_subject = v_by_subject,
            xp = xp + v_xp_inc,
            total_answered = total_answered + 1,
            daily_activity = v_daily,
            streak = v_new_streak,
            last_active = v_today,
            updated_at = v_dt
        WHERE firebase_uid = v_firebase_uid;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 2. One-time repair of existing streaks from daily_activity
WITH days AS (
    SELECT c.firebase_uid, d.key::date AS day
    FROM public.user_stats_cache c
    CROSS JOIN LATERAL jsonb_each_text(COALESCE(c.daily_activity, '{}'::jsonb)) AS d(key, value)
    WHERE d.key ~ '^\d{4}-\d{2}-\d{2}$' AND COALESCE(d.value, '0')::int > 0
),
runs AS (
    -- Consecutive days share the same (day - row_number) anchor.
    SELECT firebase_uid, day,
           day - (ROW_NUMBER() OVER (PARTITION BY firebase_uid ORDER BY day))::int AS anchor
    FROM days
),
latest AS (
    SELECT DISTINCT ON (firebase_uid) firebase_uid, day AS last_day, anchor
    FROM runs
    ORDER BY firebase_uid, day DESC
),
streaks AS (
    SELECT l.firebase_uid, l.last_day, COUNT(*)::int AS run_length
    FROM latest l
    JOIN runs r ON r.firebase_uid = l.firebase_uid AND r.anchor = l.anchor
    GROUP BY l.firebase_uid, l.last_day
)
UPDATE public.user_stats_cache c
SET streak = s.run_length,
    last_active = s.last_day
FROM streaks s
WHERE c.firebase_uid = s.firebase_uid
  AND (c.streak IS DISTINCT FROM s.run_length OR c.last_active IS DISTINCT FROM s.last_day);
