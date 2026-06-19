-- Production hardening: user-owned data is accessed through the backend only.
-- The backend uses the Supabase service role key and enforces Firebase UID
-- ownership in application code. Direct anon/authenticated Supabase access to
-- these tables must not be broadly readable or writable.

ALTER TABLE IF EXISTS user_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS user_stats_cache ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS srs_schedule ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS bookmarks ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS user_subscriptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users read own attempts" ON user_attempts;
DROP POLICY IF EXISTS "Users insert own attempts" ON user_attempts;
DROP POLICY IF EXISTS "Service role full access user_attempts" ON user_attempts;
CREATE POLICY "Service role full access user_attempts"
    ON user_attempts
    FOR ALL
    USING (auth.role() = 'service_role')
    WITH CHECK (auth.role() = 'service_role');

DROP POLICY IF EXISTS "Users read own stats cache" ON user_stats_cache;
DROP POLICY IF EXISTS "Users write own stats cache" ON user_stats_cache;
DROP POLICY IF EXISTS "Service role full access user_stats_cache" ON user_stats_cache;
CREATE POLICY "Service role full access user_stats_cache"
    ON user_stats_cache
    FOR ALL
    USING (auth.role() = 'service_role')
    WITH CHECK (auth.role() = 'service_role');

DROP POLICY IF EXISTS "Users access own srs" ON srs_schedule;
DROP POLICY IF EXISTS "Service role full access srs_schedule" ON srs_schedule;
CREATE POLICY "Service role full access srs_schedule"
    ON srs_schedule
    FOR ALL
    USING (auth.role() = 'service_role')
    WITH CHECK (auth.role() = 'service_role');

DROP POLICY IF EXISTS "Users access own bookmarks" ON bookmarks;
DROP POLICY IF EXISTS "Service role full access bookmarks" ON bookmarks;
CREATE POLICY "Service role full access bookmarks"
    ON bookmarks
    FOR ALL
    USING (auth.role() = 'service_role')
    WITH CHECK (auth.role() = 'service_role');

DROP POLICY IF EXISTS "Users read own subscription" ON user_subscriptions;
DROP POLICY IF EXISTS "Service role full access" ON user_subscriptions;
DROP POLICY IF EXISTS "Service role full access user_subscriptions" ON user_subscriptions;
CREATE POLICY "Service role full access user_subscriptions"
    ON user_subscriptions
    FOR ALL
    USING (auth.role() = 'service_role')
    WITH CHECK (auth.role() = 'service_role');
