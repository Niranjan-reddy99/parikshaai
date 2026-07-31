-- These 6 tables existed live in production but were never captured in any
-- migration file in this repo — created directly (dashboard SQL editor or an
-- ad-hoc script) at some point and never committed. Discovered while building
-- a staging environment: replaying schema.sql + every tracked migration onto
-- a fresh Supabase project left these missing entirely. Recreated here via
-- `pg_dump --schema-only` against prod so the repo is a true, complete record
-- of the live schema and any future fresh environment (staging, DR) matches.

-- --- user_profiles ---
CREATE TABLE IF NOT EXISTS user_profiles (
    firebase_uid text NOT NULL,
    display_name text,
    email text,
    photo_url text,
    auth_provider text DEFAULT 'firebase'::text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    last_seen_at timestamp with time zone,
    user_id uuid
);

ALTER TABLE ONLY user_profiles
    ADD CONSTRAINT user_profiles_pkey PRIMARY KEY (firebase_uid);

CREATE INDEX IF NOT EXISTS idx_up_user_id ON user_profiles USING btree (user_id) WHERE (user_id IS NOT NULL);
CREATE INDEX IF NOT EXISTS idx_user_profiles_email ON user_profiles USING btree (email);
CREATE INDEX IF NOT EXISTS idx_user_profiles_last_seen_at ON user_profiles USING btree (last_seen_at DESC) WHERE (last_seen_at IS NOT NULL);

ALTER TABLE ONLY user_profiles
    ADD CONSTRAINT user_profiles_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE user_profiles ENABLE ROW LEVEL SECURITY;

-- --- exam_sessions ---
CREATE TABLE IF NOT EXISTS exam_sessions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    firebase_uid text NOT NULL,
    session_key text NOT NULL,
    exam_name text NOT NULL,
    paper_id text,
    exam_year integer,
    shift_label text,
    duration_seconds integer,
    score numeric DEFAULT 0 NOT NULL,
    total_count integer DEFAULT 0 NOT NULL,
    started_at timestamp with time zone,
    submitted_at timestamp with time zone NOT NULL,
    answers jsonb DEFAULT '{}'::jsonb NOT NULL,
    questions jsonb DEFAULT '[]'::jsonb NOT NULL,
    legacy_firestore_id text,
    source text DEFAULT 'firestore_migration'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    user_id uuid
);

ALTER TABLE ONLY exam_sessions ADD CONSTRAINT exam_sessions_pkey PRIMARY KEY (id);
ALTER TABLE ONLY exam_sessions ADD CONSTRAINT exam_sessions_legacy_firestore_id_key UNIQUE (legacy_firestore_id);
ALTER TABLE ONLY exam_sessions ADD CONSTRAINT exam_sessions_session_key_key UNIQUE (session_key);
ALTER TABLE ONLY exam_sessions
    ADD CONSTRAINT exam_sessions_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_es_user_id ON exam_sessions USING btree (user_id) WHERE (user_id IS NOT NULL);
CREATE INDEX IF NOT EXISTS idx_exam_sessions_paper ON exam_sessions USING btree (paper_id);
CREATE INDEX IF NOT EXISTS idx_exam_sessions_user_paper ON exam_sessions USING btree (firebase_uid, paper_id);
CREATE INDEX IF NOT EXISTS idx_exam_sessions_user_recent ON exam_sessions USING btree (firebase_uid, submitted_at DESC);

ALTER TABLE exam_sessions ENABLE ROW LEVEL SECURITY;

-- --- pattern_books / pattern_questions ---
CREATE TABLE IF NOT EXISTS pattern_books (
    id uuid DEFAULT extensions.uuid_generate_v4() NOT NULL,
    title character varying(300) NOT NULL,
    chapter character varying(200),
    exam_target character varying(100),
    source_file character varying(500),
    question_count integer DEFAULT 0,
    created_at timestamp with time zone DEFAULT now()
);

ALTER TABLE ONLY pattern_books ADD CONSTRAINT pattern_books_pkey PRIMARY KEY (id);
ALTER TABLE ONLY pattern_books ADD CONSTRAINT pattern_books_title_key UNIQUE (title);
ALTER TABLE pattern_books ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS pattern_questions (
    id uuid DEFAULT extensions.uuid_generate_v4() NOT NULL,
    book_id uuid NOT NULL,
    question_number integer,
    question_text text NOT NULL,
    option_a text,
    option_b text,
    option_c text,
    option_d text,
    correct_answer character(1),
    difficulty character varying(10) DEFAULT 'Medium'::character varying,
    pattern_tag character varying(200),
    source_page integer,
    created_at timestamp with time zone DEFAULT now(),
    explanation text
);

ALTER TABLE ONLY pattern_questions ADD CONSTRAINT pattern_questions_pkey PRIMARY KEY (id);
ALTER TABLE ONLY pattern_questions
    ADD CONSTRAINT pattern_questions_book_id_fkey FOREIGN KEY (book_id) REFERENCES pattern_books(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_pq_book ON pattern_questions USING btree (book_id);

ALTER TABLE pattern_questions ENABLE ROW LEVEL SECURITY;

-- --- referral_codes / referrals ---
CREATE TABLE IF NOT EXISTS referral_codes (
    uid text NOT NULL,
    code text NOT NULL,
    created_at timestamp with time zone DEFAULT now()
);

ALTER TABLE ONLY referral_codes ADD CONSTRAINT referral_codes_pkey PRIMARY KEY (uid);
ALTER TABLE ONLY referral_codes ADD CONSTRAINT referral_codes_code_key UNIQUE (code);
ALTER TABLE referral_codes ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS referrals (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    referrer_uid text NOT NULL,
    referee_uid text NOT NULL,
    signed_up_at timestamp with time zone DEFAULT now(),
    purchased_at timestamp with time zone,
    reward_granted boolean DEFAULT false
);

ALTER TABLE ONLY referrals ADD CONSTRAINT referrals_pkey PRIMARY KEY (id);
ALTER TABLE ONLY referrals ADD CONSTRAINT referrals_referee_uid_key UNIQUE (referee_uid);
ALTER TABLE referrals ENABLE ROW LEVEL SECURITY;
