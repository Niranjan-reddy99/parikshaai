-- 2026-12-14: the free Premium day, enforced by the database.
--
-- A student who has answered 10 different questions and checked their phone number
-- with an SMS code can turn on Premium free for 24 hours, ONCE per account and ONCE per
-- phone number. It is stored in user_subscriptions as plan = 'trial' with
-- plan_expires_at = start + 24 hours, so every existing Premium check treats it as
-- Premium and it ends on its own like any other plan.
--
-- The rules live here, not only in the server code, so no bug, retry or race can give
-- a second free day or a longer one:
--   * start_free_premium_day(uid, phone) is the only way to start one. It locks the
--     account and the phone number, checks every rule and writes the rows in one
--     transaction. Only the server's service role may run it; students' browsers
--     (anon / authenticated) cannot. The server passes the phone number only after
--     checking the SMS sign-in token Google gave the student for that number.
--   * free_day_phones keeps a scrambled form (HMAC-SHA256 with a random key kept in
--     the private schema) of each number that has had a free day, never the number
--     itself. Its rows can't be changed or deleted, so a number can never be used again.
--   * A trigger keeps trial_started_at for good once it is set, and refuses any
--     'trial' row without a start time, longer than 24 hours, or without a checked
--     phone number, whoever writes it.
--   * It never replaces a paid plan, even if a payment lands at the same moment.
--
--   trial_started_at   when the free day began; never cleared, so never a second one
--   trial_reminded_at  when the "your free day ends at …" notification was sent
--                      (routers/reminders.py run_trial_reminders, hourly job)
--
-- Also removes table rights that students' browsers never use on the tables that
-- decide who has Premium (row-level security already blocks them; this is a second
-- lock). The server uses the service role, which is unaffected.
--
-- Needs pgcrypto in the extensions schema (Supabase has it by default).
-- Safe to run more than once. Run before deploying the backend that uses it.

BEGIN;

ALTER TABLE public.user_subscriptions
  ADD COLUMN IF NOT EXISTS trial_started_at timestamptz,
  ADD COLUMN IF NOT EXISTS trial_reminded_at timestamptz;

-- The hourly reminder looks up running free days by their end time.
CREATE INDEX IF NOT EXISTS idx_user_subs_trial_end
  ON public.user_subscriptions (plan_expires_at)
  WHERE plan = 'trial';

-- ── The key that scrambles phone numbers ───────────────────────────────────
-- In a schema the website's API does not expose, readable only by the database owner
-- and the functions below. Made once, at random; never written into this file.
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS private.app_secrets (
  name  text PRIMARY KEY,
  value text NOT NULL
);
REVOKE ALL ON TABLE private.app_secrets FROM PUBLIC, anon, authenticated, service_role;

INSERT INTO private.app_secrets (name, value)
VALUES ('free_day_phone_key', encode(extensions.gen_random_bytes(32), 'hex'))
ON CONFLICT (name) DO NOTHING;

-- ── Phone numbers that have had a free day (scrambled) ─────────────────────
CREATE TABLE IF NOT EXISTS public.free_day_phones (
  phone_hash   text PRIMARY KEY CHECK (phone_hash ~ '^[0-9a-f]{64}$'),
  firebase_uid text NOT NULL UNIQUE,
  verified_at  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.free_day_phones ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.free_day_phones FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON TABLE public.free_day_phones TO service_role;

CREATE OR REPLACE FUNCTION public.free_day_phones_keep()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION 'a phone number that had a free Premium day is kept for good'
    USING ERRCODE = 'check_violation';
END
$$;

DROP TRIGGER IF EXISTS free_day_phones_keep ON public.free_day_phones;
CREATE TRIGGER free_day_phones_keep
  BEFORE UPDATE OR DELETE ON public.free_day_phones
  FOR EACH ROW EXECUTE FUNCTION public.free_day_phones_keep();

-- ── Guard on every write to user_subscriptions ─────────────────────────────
CREATE OR REPLACE FUNCTION public.user_subscriptions_guard_free_day()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  -- Once an account has had its free day, that stays recorded for good.
  IF TG_OP = 'UPDATE' AND OLD.trial_started_at IS NOT NULL THEN
    NEW.trial_started_at := OLD.trial_started_at;
  END IF;

  IF NEW.plan = 'trial' THEN
    IF NEW.trial_started_at IS NULL THEN
      RAISE EXCEPTION 'a free Premium day must record trial_started_at'
        USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.plan_expires_at IS NULL
       OR NEW.plan_expires_at > NEW.trial_started_at + interval '24 hours 1 minute' THEN
      RAISE EXCEPTION 'a free Premium day cannot last more than 24 hours, or be given twice'
        USING ERRCODE = 'check_violation';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.free_day_phones f WHERE f.firebase_uid = NEW.firebase_uid) THEN
      RAISE EXCEPTION 'a free Premium day needs a checked phone number'
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  RETURN NEW;
END
$$;

DROP TRIGGER IF EXISTS user_subscriptions_guard_free_day ON public.user_subscriptions;
CREATE TRIGGER user_subscriptions_guard_free_day
  BEFORE INSERT OR UPDATE ON public.user_subscriptions
  FOR EACH ROW EXECUTE FUNCTION public.user_subscriptions_guard_free_day();

-- ── The only way to start a free day ───────────────────────────────────────
-- p_phone is the student's checked number in +91XXXXXXXXXX form, or NULL to ask
-- whether the account could start one (no write happens then).
-- Returns {"ok": true, "ends_at": …, "hours": 24} or {"ok": false, "code": …} where
-- code is 'already_premium', 'used', 'need_answers' (with answered, needed),
-- 'need_phone', 'phone_used', 'bad_phone' or 'bad_uid'.
DROP FUNCTION IF EXISTS public.start_free_premium_day(text);

CREATE OR REPLACE FUNCTION public.start_free_premium_day(p_uid text, p_phone text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  c_hours    CONSTANT int := 24;
  c_answers  CONSTANT int := 10;
  v_uid      text := btrim(coalesce(p_uid, ''));
  v_phone    text := btrim(coalesce(p_phone, ''));
  v_now      timestamptz := now();
  v_ends     timestamptz := now() + make_interval(hours => c_hours);
  v_sub      public.user_subscriptions%ROWTYPE;
  v_have_row boolean;
  v_answered int;
  v_key      text;
  v_hash     text;
  v_owner    text;
  v_written  timestamptz;
BEGIN
  IF v_uid = '' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'bad_uid');
  END IF;
  IF v_phone <> '' AND v_phone !~ '^\+91[6-9][0-9]{9}$' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'bad_phone');
  END IF;

  -- One start at a time per account, even before the account has a row.
  PERFORM pg_advisory_xact_lock(hashtextextended('free_premium_day:' || v_uid, 0));

  -- On a real start, make sure the account has a row and lock it first, so a payment
  -- arriving at this moment waits for this step instead of racing it.
  IF v_phone <> '' THEN
    INSERT INTO public.user_subscriptions (firebase_uid, plan, status, updated_at)
    VALUES (v_uid, 'free', 'active', v_now)
    ON CONFLICT (firebase_uid) DO NOTHING;
  END IF;

  SELECT * INTO v_sub FROM public.user_subscriptions WHERE firebase_uid = v_uid FOR UPDATE;
  v_have_row := FOUND;
  IF v_have_row THEN
    IF v_sub.plan <> 'free' AND v_sub.status = 'active'
       AND (v_sub.plan_expires_at IS NULL OR v_sub.plan_expires_at > v_now) THEN
      RETURN jsonb_build_object('ok', false, 'code', 'already_premium');
    END IF;
    IF v_sub.trial_started_at IS NOT NULL OR v_sub.plan = 'trial' OR v_sub.status = 'expired' THEN
      RETURN jsonb_build_object('ok', false, 'code', 'used');
    END IF;
  END IF;

  -- Ten different questions answered (practice, Today's 10 and mock tests all count).
  SELECT count(*) INTO v_answered
  FROM (SELECT DISTINCT question_id FROM public.user_attempts
        WHERE firebase_uid = v_uid LIMIT c_answers) answered;
  IF v_answered < c_answers THEN
    RETURN jsonb_build_object('ok', false, 'code', 'need_answers',
                              'answered', v_answered, 'needed', c_answers);
  END IF;

  IF v_phone = '' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'need_phone');
  END IF;

  -- One free day per phone number, across all accounts.
  SELECT value INTO v_key FROM private.app_secrets WHERE name = 'free_day_phone_key';
  IF v_key IS NULL OR length(v_key) < 32 THEN
    RAISE EXCEPTION 'the free-day phone key is missing';
  END IF;
  v_hash := encode(extensions.hmac(v_phone, v_key, 'sha256'), 'hex');
  PERFORM pg_advisory_xact_lock(hashtextextended('free_premium_day_phone:' || v_hash, 0));

  SELECT firebase_uid INTO v_owner FROM public.free_day_phones WHERE phone_hash = v_hash;
  IF FOUND AND v_owner <> v_uid THEN
    RETURN jsonb_build_object('ok', false, 'code', 'phone_used');
  END IF;
  IF NOT FOUND THEN
    IF EXISTS (SELECT 1 FROM public.free_day_phones WHERE firebase_uid = v_uid) THEN
      RETURN jsonb_build_object('ok', false, 'code', 'used');
    END IF;
    INSERT INTO public.free_day_phones (phone_hash, firebase_uid, verified_at)
    VALUES (v_hash, v_uid, v_now);
  END IF;

  UPDATE public.user_subscriptions
     SET plan = 'trial', status = 'active', plan_expires_at = v_ends,
         trial_started_at = v_now, trial_reminded_at = NULL, updated_at = v_now
   WHERE firebase_uid = v_uid
  RETURNING plan_expires_at INTO v_written;

  IF v_written IS NULL THEN
    RAISE EXCEPTION 'the free day could not be written';
  END IF;
  RETURN jsonb_build_object('ok', true, 'ends_at', v_written, 'hours', c_hours);
END
$$;

-- Only the server (service role) may start a free day. Supabase gives new
-- functions to anon and authenticated by default, so take that away explicitly.
REVOKE ALL ON FUNCTION public.start_free_premium_day(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.start_free_premium_day(text, text) TO service_role;
REVOKE ALL ON FUNCTION public.user_subscriptions_guard_free_day() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.free_day_phones_keep() FROM PUBLIC, anon, authenticated;

-- ── Second lock on the tables that decide Premium ──────────────────────────
REVOKE ALL ON TABLE public.user_subscriptions FROM anon, authenticated;
REVOKE ALL ON TABLE public.user_attempts      FROM anon, authenticated;
REVOKE ALL ON TABLE public.payments           FROM anon, authenticated;
REVOKE ALL ON TABLE public.user_id_mapping    FROM anon, authenticated;

COMMIT;
