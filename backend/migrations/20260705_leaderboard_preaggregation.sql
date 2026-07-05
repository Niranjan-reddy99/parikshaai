-- Leaderboard Pre-Aggregation Optimization
-- Creates the leaderboard_stats table, indexes, and database functions for high-performance querying.

-- 1. Create stats table if not exists
CREATE TABLE IF NOT EXISTS public.leaderboard_stats (
    firebase_uid text NOT NULL,
    commission text NOT NULL,
    period_start date NOT NULL,
    attempted_count integer NOT NULL DEFAULT 0,
    correct_count integer NOT NULL DEFAULT 0,
    score integer NOT NULL DEFAULT 0,
    last_attempt_at timestamptz,
    PRIMARY KEY (firebase_uid, commission, period_start)
);

-- 2. Create index on commission, period_start, and ranking criteria (score DESC, correct_count DESC)
CREATE INDEX IF NOT EXISTS idx_leaderboard_rank
ON public.leaderboard_stats (commission, period_start, score DESC, correct_count DESC);

-- 3. Atomic upsert helper function
CREATE OR REPLACE FUNCTION public.upsert_leaderboard_stat(
    p_uid text,
    p_commission text,
    p_period_start date,
    p_points integer,
    p_correct_inc integer,
    p_attempted_at timestamptz
) RETURNS void AS $$
BEGIN
    INSERT INTO public.leaderboard_stats (
        firebase_uid, commission, period_start, attempted_count, correct_count, score, last_attempt_at
    ) VALUES (
        p_uid, p_commission, p_period_start, 1, p_correct_inc, p_points, p_attempted_at
    )
    ON CONFLICT (firebase_uid, commission, period_start)
    DO UPDATE SET
        attempted_count = public.leaderboard_stats.attempted_count + 1,
        correct_count = public.leaderboard_stats.correct_count + p_correct_inc,
        score = public.leaderboard_stats.score + p_points,
        last_attempt_at = GREATEST(public.leaderboard_stats.last_attempt_at, p_attempted_at);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 4. High-performance leaderboard fetch
CREATE OR REPLACE FUNCTION public.get_leaderboard_data(
    p_period_start date,
    p_commissions text[] DEFAULT NULL,
    p_limit integer DEFAULT 50
) RETURNS TABLE (
    firebase_uid text,
    attempted_count bigint,
    correct_count bigint,
    score bigint,
    last_attempt_at timestamptz,
    rank bigint
) AS $$
BEGIN
    RETURN QUERY
    WITH aggregated AS (
        SELECT 
            ls.firebase_uid,
            SUM(ls.attempted_count)::bigint as att_cnt,
            SUM(ls.correct_count)::bigint as corr_cnt,
            SUM(ls.score)::bigint as scr,
            MAX(ls.last_attempt_at) as last_att
        FROM public.leaderboard_stats ls
        WHERE ls.period_start = p_period_start
          AND (p_commissions IS NULL OR ls.commission = ANY(p_commissions))
        GROUP BY ls.firebase_uid
    ),
    ranked AS (
        SELECT 
            a.firebase_uid,
            a.att_cnt,
            a.corr_cnt,
            a.scr,
            a.last_att,
            ROW_NUMBER() OVER (ORDER BY a.scr DESC, a.corr_cnt DESC, a.last_att ASC) as rnk
        FROM aggregated a
    )
    SELECT * FROM ranked
    ORDER BY rnk
    LIMIT p_limit;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 5. Current user rank fetch
CREATE OR REPLACE FUNCTION public.get_user_leaderboard_rank(
    p_uid text,
    p_period_start date,
    p_commissions text[] DEFAULT NULL
) RETURNS TABLE (
    firebase_uid text,
    attempted_count bigint,
    correct_count bigint,
    score bigint,
    last_attempt_at timestamptz,
    rank bigint
) AS $$
BEGIN
    RETURN QUERY
    WITH aggregated AS (
        SELECT 
            ls.firebase_uid,
            SUM(ls.attempted_count)::bigint as att_cnt,
            SUM(ls.correct_count)::bigint as corr_cnt,
            SUM(ls.score)::bigint as scr,
            MAX(ls.last_attempt_at) as last_att
        FROM public.leaderboard_stats ls
        WHERE ls.period_start = p_period_start
          AND (p_commissions IS NULL OR ls.commission = ANY(p_commissions))
        GROUP BY ls.firebase_uid
    ),
    ranked AS (
        SELECT 
            a.firebase_uid,
            a.att_cnt,
            a.corr_cnt,
            a.scr,
            a.last_att,
            ROW_NUMBER() OVER (ORDER BY a.scr DESC, a.corr_cnt DESC, a.last_att ASC) as rnk
        FROM aggregated a
    )
    SELECT * FROM ranked
    WHERE ranked.firebase_uid = p_uid;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 6. Leaderboard total count fetch
CREATE OR REPLACE FUNCTION public.get_leaderboard_count(
    p_period_start date,
    p_commissions text[] DEFAULT NULL
) RETURNS bigint AS $$
DECLARE
    v_count bigint;
BEGIN
    SELECT COUNT(DISTINCT firebase_uid) INTO v_count
    FROM public.leaderboard_stats
    WHERE period_start = p_period_start
      AND (p_commissions IS NULL OR commission = ANY(p_commissions));
    RETURN v_count;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

