-- Security hardening from the 2026-12-07 audit (Supabase security advisor).
--
-- The website never talks to these tables or functions with the public
-- (anon) key: everything goes through the backend, which uses the service
-- role. So taking anon/authenticated access away changes nothing for
-- students and closes these holes:
--
-- 1. Anyone with the public key could call upsert_leaderboard_stat and add
--    points to any student's leaderboard score (it is SECURITY DEFINER, so
--    it skips row-level security). Same for reading ranks by uid.
-- 2. questions_canonical_backup_20261206 (the pre-retag tag backup) had RLS
--    off: anyone could read, change or empty it.
-- 3. question_stats ran with its owner's rights and was writable-by-grant
--    for anon.
-- 4. Functions without a fixed search_path.
--
-- Idempotent: safe to run more than once.

-- 1. Leaderboard functions: backend (service role) only.
REVOKE EXECUTE ON FUNCTION public.upsert_leaderboard_stat(text, text, date, integer, integer, timestamp with time zone) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.get_leaderboard_data(date, text[], integer) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.get_leaderboard_count(date, text[]) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.get_user_leaderboard_rank(text, date, text[]) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.on_user_attempt_insert() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.upsert_leaderboard_stat(text, text, date, integer, integer, timestamp with time zone) TO service_role;
GRANT EXECUTE ON FUNCTION public.get_leaderboard_data(date, text[], integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.get_leaderboard_count(date, text[]) TO service_role;
GRANT EXECUTE ON FUNCTION public.get_user_leaderboard_rank(text, date, text[]) TO service_role;

-- 2. Backup tables from the 2026-12-06 retag: RLS on, no public access.
DO $$
DECLARE t text;
BEGIN
    FOREACH t IN ARRAY ARRAY[
        'questions_canonical_backup_20261206',
        'questions_tag_backup_20261206',
        'user_attempts_tag_backup_20261206'
    ] LOOP
        IF to_regclass('public.' || t) IS NOT NULL THEN
            EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
            EXECUTE format('REVOKE ALL ON public.%I FROM anon, authenticated', t);
        END IF;
    END LOOP;
END $$;

-- 3. question_stats: run with the caller's rights; no public access.
ALTER VIEW public.question_stats SET (security_invoker = true);
REVOKE ALL ON public.question_stats FROM anon, authenticated;

-- 4. Fixed search_path on every flagged function.
ALTER FUNCTION public.get_leaderboard_data(date, text[], integer) SET search_path = public, pg_temp;
ALTER FUNCTION public.get_user_leaderboard_rank(text, date, text[]) SET search_path = public, pg_temp;
ALTER FUNCTION public.get_leaderboard_count(date, text[]) SET search_path = public, pg_temp;
ALTER FUNCTION public.get_random_questions(text, text, text, integer) SET search_path = public, pg_temp;
ALTER FUNCTION public.get_subject_counts() SET search_path = public, pg_temp;
ALTER FUNCTION public.parse_leaderboard_commission(text) SET search_path = public, pg_temp;
ALTER FUNCTION public.update_updated_at() SET search_path = public, pg_temp;
ALTER FUNCTION public.on_user_attempt_insert() SET search_path = public, pg_temp;
ALTER FUNCTION public.upsert_leaderboard_stat(text, text, date, integer, integer, timestamp with time zone) SET search_path = public, pg_temp;
