-- 2026-12-14: the free Premium day, enforced by the database.
--
-- A student who has answered 10 different questions can turn on Premium free for
-- 24 hours, ONCE per account. It is stored in user_subscriptions as plan = 'trial'
-- with plan_expires_at = start + 24 hours, so every existing Premium check treats it
-- as Premium and it ends on its own like any other plan.
--
-- The rules live here, not only in the server code, so no bug, retry or race can
-- give a second free day or a longer one:
--   * start_free_premium_day(uid) is the only way to start one. It locks the account,
--     checks every rule and writes the row in one transaction. Only the server's
--     service role may run it; students' browsers (anon / authenticated) cannot.
--   * A trigger keeps trial_started_at for good once it is set, and refuses any
--     'trial' row without a start time or longer than 24 hours, whoever writes it.
--   * It never replaces a paid plan, even if a payment lands at the same moment.
--   * Only an account that has never had Premium can get it (plan 'free', never
--     'expired'); an account whose paid plan ran out does not.
--
--   trial_started_at   when the free day began; never cleared, so never a second one
--   trial_reminded_at  when the "your free day ends at …" notification was sent
--                      (routers/reminders.py run_trial_reminders, hourly job)
--
-- Also removes table rights that students' browsers never use on the tables that
-- decide who has Premium (row-level security already blocks them; this is a second
-- lock). The server uses the service role, which is unaffected.
--
-- Safe to run more than once. Run before deploying the backend that uses it.

BEGIN;

ALTER TABLE public.user_subscriptions
  ADD COLUMN IF NOT EXISTS trial_started_at timestamptz,
  ADD COLUMN IF NOT EXISTS trial_reminded_at timestamptz;

-- The hourly reminder looks up running free days by their end time.
CREATE INDEX IF NOT EXISTS idx_user_subs_trial_end
  ON public.user_subscriptions (plan_expires_at)
  WHERE plan = 'trial';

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
  END IF;

  RETURN NEW;
END
$$;

DROP TRIGGER IF EXISTS user_subscriptions_guard_free_day ON public.user_subscriptions;
CREATE TRIGGER user_subscriptions_guard_free_day
  BEFORE INSERT OR UPDATE ON public.user_subscriptions
  FOR EACH ROW EXECUTE FUNCTION public.user_subscriptions_guard_free_day();

-- ── The only way to start a free day ───────────────────────────────────────
-- Returns {"ok": true, "ends_at": …} or {"ok": false, "code": …} where code is
-- 'already_premium', 'used', 'need_answers' (with answered, needed) or 'bad_uid'.
CREATE OR REPLACE FUNCTION public.start_free_premium_day(p_uid text)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  c_hours   CONSTANT int := 24;
  c_answers CONSTANT int := 10;
  v_uid     text := btrim(coalesce(p_uid, ''));
  v_now     timestamptz := now();
  v_ends    timestamptz := now() + make_interval(hours => c_hours);
  v_sub     public.user_subscriptions%ROWTYPE;
  v_answered int;
  v_written timestamptz;
BEGIN
  IF v_uid = '' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'bad_uid');
  END IF;

  -- One start at a time per account, even before the account has a row.
  PERFORM pg_advisory_xact_lock(hashtextextended('free_premium_day:' || v_uid, 0));

  SELECT * INTO v_sub FROM public.user_subscriptions WHERE firebase_uid = v_uid FOR UPDATE;
  IF FOUND THEN
    IF v_sub.plan <> 'free' AND v_sub.status = 'active'
       AND (v_sub.plan_expires_at IS NULL OR v_sub.plan_expires_at > v_now) THEN
      RETURN jsonb_build_object('ok', false, 'code', 'already_premium');
    END IF;
    -- Had a free day already, or had any Premium plan that has run out (even one the
    -- server has not marked 'expired' yet): no free day.
    IF v_sub.trial_started_at IS NOT NULL OR v_sub.plan <> 'free' OR v_sub.status = 'expired' THEN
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

  -- Write only if the account still qualifies: a payment that landed in the
  -- meantime is never replaced by a free day.
  INSERT INTO public.user_subscriptions AS s
    (firebase_uid, plan, status, plan_expires_at, trial_started_at, trial_reminded_at, updated_at)
  VALUES (v_uid, 'trial', 'active', v_ends, v_now, NULL, v_now)
  ON CONFLICT (firebase_uid) DO UPDATE
    SET plan = 'trial', status = 'active', plan_expires_at = EXCLUDED.plan_expires_at,
        trial_started_at = EXCLUDED.trial_started_at, trial_reminded_at = NULL,
        updated_at = EXCLUDED.updated_at
    WHERE s.trial_started_at IS NULL
      AND s.plan = 'free'
      AND s.status <> 'expired'
  RETURNING s.plan_expires_at INTO v_written;

  IF v_written IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'already_premium');
  END IF;
  RETURN jsonb_build_object('ok', true, 'ends_at', v_written, 'hours', c_hours);
END
$$;

-- Only the server (service role) may start a free day. Supabase gives new
-- functions to anon and authenticated by default, so take that away explicitly.
REVOKE ALL ON FUNCTION public.start_free_premium_day(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.start_free_premium_day(text) TO service_role;
REVOKE ALL ON FUNCTION public.user_subscriptions_guard_free_day() FROM PUBLIC, anon, authenticated;

-- ── Second lock on the tables that decide Premium ──────────────────────────
REVOKE ALL ON TABLE public.user_subscriptions FROM anon, authenticated;
REVOKE ALL ON TABLE public.user_attempts      FROM anon, authenticated;
REVOKE ALL ON TABLE public.payments           FROM anon, authenticated;
REVOKE ALL ON TABLE public.user_id_mapping    FROM anon, authenticated;

-- Let the API see the new function straight away.
NOTIFY pgrst, 'reload schema';

COMMIT;
