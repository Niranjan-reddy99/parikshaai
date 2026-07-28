-- ============================================================
-- Migration: Firebase → Supabase Auth user mapping table
-- Run in Supabase SQL Editor before starting auth migration
-- ============================================================

CREATE TABLE IF NOT EXISTS user_id_mapping (
    firebase_uid    VARCHAR(128) PRIMARY KEY,
    supabase_uid    UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    email           VARCHAR(320) UNIQUE NOT NULL,
    display_name    TEXT,
    migrated_at     TIMESTAMPTZ,
    created_at      TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_mapping_email    ON user_id_mapping(email);
CREATE INDEX IF NOT EXISTS idx_mapping_supabase ON user_id_mapping(supabase_uid) WHERE supabase_uid IS NOT NULL;

ALTER TABLE user_id_mapping ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admin access user_id_mapping" ON user_id_mapping;
CREATE POLICY "Admin access user_id_mapping"
    ON user_id_mapping FOR ALL USING (auth.role() = 'service_role');

-- ============================================================
-- Add user_id UUID column to all user-data tables.
-- Uses DO block so missing tables don't abort the whole script.
-- Non-breaking: runs alongside firebase_uid, nothing deleted.
-- ============================================================

DO $$
DECLARE
    tbl TEXT;
    tables TEXT[] := ARRAY[
        'user_attempts',
        'exam_sessions',
        'user_subscriptions',
        'user_stats_cache',
        'user_profiles',
        'srs_schedule',
        'bookmarks',
        'payments',
        'leaderboard_stats',
        'api_request_logs'
    ];
BEGIN
    FOREACH tbl IN ARRAY tables LOOP
        IF EXISTS (
            SELECT 1 FROM information_schema.tables
            WHERE table_schema = 'public' AND table_name = tbl
        ) THEN
            EXECUTE format(
                'ALTER TABLE %I ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL',
                tbl
            );
            RAISE NOTICE 'Added user_id to %', tbl;
        ELSE
            RAISE NOTICE 'SKIP: table % does not exist', tbl;
        END IF;
    END LOOP;
END $$;

-- ============================================================
-- Indexes for new user_id columns (only on tables that exist)
-- ============================================================

DO $$
DECLARE
    tbl TEXT;
    idx TEXT;
    tables TEXT[] := ARRAY[
        'user_attempts',
        'exam_sessions',
        'user_subscriptions',
        'user_stats_cache',
        'user_profiles',
        'srs_schedule',
        'bookmarks',
        'payments',
        'leaderboard_stats',
        'api_request_logs'
    ];
    indexes TEXT[] := ARRAY[
        'idx_ua_user_id',
        'idx_es_user_id',
        'idx_us_user_id',
        'idx_usc_user_id',
        'idx_up_user_id',
        'idx_srs_user_id',
        'idx_bm_user_id',
        'idx_pay_user_id',
        'idx_lb_user_id',
        'idx_arl_user_id'
    ];
    i INT;
BEGIN
    FOR i IN 1..array_length(tables, 1) LOOP
        tbl := tables[i];
        idx := indexes[i];
        IF EXISTS (
            SELECT 1 FROM information_schema.tables
            WHERE table_schema = 'public' AND table_name = tbl
        ) THEN
            EXECUTE format(
                'CREATE INDEX IF NOT EXISTS %I ON %I(user_id) WHERE user_id IS NOT NULL',
                idx, tbl
            );
            RAISE NOTICE 'Created index % on %', idx, tbl;
        END IF;
    END LOOP;
END $$;
