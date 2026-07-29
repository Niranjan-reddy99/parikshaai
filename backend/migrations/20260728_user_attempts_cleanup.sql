-- Keep only the 30 most recent rows per user in user_attempts.
-- Safe because user_stats_cache (maintained by trigger on every INSERT) holds
-- all aggregates: total_answered, by_subject, daily_activity, xp, streak.
-- Raw rows are only needed for recentAttempts display (last 20 with question text).

-- Enable pg_cron extension if not already enabled (requires Supabase Pro or pg_cron addon)
CREATE EXTENSION IF NOT EXISTS pg_cron;

-- Schedule daily cleanup at 02:00 UTC
SELECT cron.schedule(
    'cleanup-user-attempts',
    '0 2 * * *',
    $$
    DELETE FROM public.user_attempts
    WHERE id IN (
        SELECT id FROM (
            SELECT
                id,
                ROW_NUMBER() OVER (
                    PARTITION BY firebase_uid
                    ORDER BY attempted_at DESC
                ) AS rn
            FROM public.user_attempts
        ) ranked
        WHERE rn > 30
    );
    $$
);
