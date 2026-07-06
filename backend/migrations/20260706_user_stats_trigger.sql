-- 1. Add client_attempt_id column to user_attempts table if not exists
ALTER TABLE public.user_attempts 
ADD COLUMN IF NOT EXISTS client_attempt_id text;

-- 2. Create unique index to enforce idempotency on (firebase_uid, client_attempt_id)
-- Note: UNIQUE indexes in Postgres allow multiple NULL values, which preserves backward compatibility.
CREATE UNIQUE INDEX IF NOT EXISTS uidx_user_attempts_client_attempt_id 
ON public.user_attempts (firebase_uid, client_attempt_id);

-- 3. Create helper function to parse commission from exam_name if not exists
CREATE OR REPLACE FUNCTION public.parse_leaderboard_commission(p_exam_name text) 
RETURNS text AS $$
BEGIN
    IF p_exam_name IS NULL OR p_exam_name = '' THEN
        RETURN 'GENERAL';
    END IF;
    
    IF position('UPSC' in UPPER(p_exam_name)) > 0 THEN
        RETURN 'UPSC';
    ELSIF position('APPSC' in UPPER(p_exam_name)) > 0 THEN
        RETURN 'APPSC';
    ELSIF position('TSPSC' in UPPER(p_exam_name)) > 0 THEN
        RETURN 'TSPSC';
    ELSE
        RETURN 'GENERAL';
    END IF;
END;
$$ LANGUAGE plpgsql IMMUTABLE;

-- 4. Create trigger function to handle cache updates
CREATE OR REPLACE FUNCTION public.on_user_attempt_insert()
RETURNS TRIGGER AS $$
DECLARE
    v_commission text;
    v_date_str text;
    v_subj_key text;
    v_xp_inc integer;
    v_correct_inc integer;
    v_dt timestamptz;
    
    v_all_time date := '1970-01-01';
    v_monthly date;
    v_weekly date;
    v_period date; -- Loop scalar variable
    
    v_stats record;
    v_by_subject jsonb;
    v_subj_stats jsonb;
    v_daily jsonb;
BEGIN
    v_dt := NEW.attempted_at;
    v_date_str := to_char(v_dt AT TIME ZONE 'UTC', 'YYYY-MM-DD');
    v_subj_key := COALESCE(NEW.subject, 'General');
    
    v_xp_inc := CASE WHEN NEW.is_correct THEN 10 ELSE 2 END;
    v_correct_inc := CASE WHEN NEW.is_correct THEN 1 ELSE 0 END;
    
    -- Calculate periods for leaderboard
    v_monthly := date_trunc('month', v_dt AT TIME ZONE 'UTC')::date;
    v_weekly := date_trunc('week', v_dt AT TIME ZONE 'UTC')::date;
    v_commission := public.parse_leaderboard_commission(NEW.exam_name);

    -- A. Update leaderboard_stats (All-time, Monthly, Weekly)
    FOREACH v_period IN ARRAY ARRAY[v_all_time, v_monthly, v_weekly] LOOP
        INSERT INTO public.leaderboard_stats (
            firebase_uid, commission, period_start, attempted_count, correct_count, score, last_attempt_at
        ) VALUES (
            NEW.firebase_uid, v_commission, v_period, 1, v_correct_inc, v_xp_inc, v_dt
        )
        ON CONFLICT (firebase_uid, commission, period_start)
        DO UPDATE SET
            attempted_count = public.leaderboard_stats.attempted_count + 1,
            correct_count = public.leaderboard_stats.correct_count + v_correct_inc,
            score = public.leaderboard_stats.score + v_xp_inc,
            last_attempt_at = GREATEST(public.leaderboard_stats.last_attempt_at, v_dt);
    END LOOP;

    -- B. Update user_stats_cache
    SELECT * INTO v_stats FROM public.user_stats_cache WHERE firebase_uid = NEW.firebase_uid;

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
            NEW.firebase_uid, v_by_subject, 1, (v_dt AT TIME ZONE 'UTC')::date, v_xp_inc, 1, v_daily, v_dt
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

        UPDATE public.user_stats_cache
        SET by_subject = v_by_subject,
            xp = xp + v_xp_inc,
            total_answered = total_answered + 1,
            daily_activity = v_daily,
            last_active = (v_dt AT TIME ZONE 'UTC')::date,
            updated_at = v_dt
        WHERE firebase_uid = NEW.firebase_uid;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 5. Create the AFTER INSERT trigger
DROP TRIGGER IF EXISTS trg_user_attempt_insert ON public.user_attempts;
CREATE TRIGGER trg_user_attempt_insert
AFTER INSERT ON public.user_attempts
FOR EACH ROW
EXECUTE FUNCTION public.on_user_attempt_insert();
