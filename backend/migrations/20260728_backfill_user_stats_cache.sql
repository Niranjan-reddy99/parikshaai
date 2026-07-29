-- Backfill user_stats_cache from all historical user_attempts rows.
-- Needed because the trigger (20260706) only counts attempts since it was installed.
-- This recomputes total_answered, by_subject, daily_activity, xp from the full history.
--
-- BUG FIX (2026-07-28): Original JOIN between user_attempts and per-subject subquery
-- caused row multiplication (attempts × subjects), inflating total_answered.
-- Correct approach: aggregate at subject level first, sum at user level in outer query.

INSERT INTO public.user_stats_cache (
    firebase_uid,
    total_answered,
    by_subject,
    daily_activity,
    xp,
    last_active,
    updated_at
)
SELECT
    firebase_uid,
    SUM(total_count)::int                                       AS total_answered,
    jsonb_object_agg(
        subject_key,
        jsonb_build_object(
            'correct',   correct_count,
            'incorrect', incorrect_count,
            'total',     total_count
        )
    )                                                           AS by_subject,
    (
        SELECT jsonb_object_agg(date_key, day_count)
        FROM (
            SELECT
                to_char(attempted_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS date_key,
                COUNT(*)                                                 AS day_count
            FROM public.user_attempts inner_ua
            WHERE inner_ua.firebase_uid = subj.firebase_uid
            GROUP BY 1
        ) daily
    )                                                           AS daily_activity,
    SUM(correct_count * 10 + incorrect_count * 2)              AS xp,
    (
        SELECT MAX(attempted_at)::date
        FROM public.user_attempts inner_ua
        WHERE inner_ua.firebase_uid = subj.firebase_uid
    )                                                           AS last_active,
    NOW()                                                       AS updated_at
FROM (
    SELECT
        firebase_uid,
        COALESCE(subject, 'General')                           AS subject_key,
        COUNT(*)                                               AS total_count,
        COUNT(*) FILTER (WHERE is_correct)                     AS correct_count,
        COUNT(*) FILTER (WHERE NOT is_correct)                 AS incorrect_count
    FROM public.user_attempts
    GROUP BY firebase_uid, COALESCE(subject, 'General')
) subj
GROUP BY firebase_uid
ON CONFLICT (firebase_uid) DO UPDATE SET
    total_answered = EXCLUDED.total_answered,
    by_subject     = EXCLUDED.by_subject,
    daily_activity = EXCLUDED.daily_activity,
    xp             = EXCLUDED.xp,
    last_active    = EXCLUDED.last_active,
    updated_at     = EXCLUDED.updated_at;
