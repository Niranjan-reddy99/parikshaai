-- 2026-12-14: the free Premium day.
--
-- A student who has answered 10 questions can turn on Premium free for 24 hours,
-- once per account. It is stored in user_subscriptions as plan = 'trial' with
-- plan_expires_at = start + 24 hours, so every existing Premium check treats it as
-- Premium and it ends on its own like any other plan (subscriptions._start_free_day).
--
--   trial_started_at   when the free day began; stays set after it ends, so the same
--                      account never gets a second one
--   trial_reminded_at  when the "your free day ends at …" notification was sent
--                      (routers/reminders.py run_trial_reminders, hourly job)
--
-- Safe to run more than once. Run before deploying the backend that uses it.

ALTER TABLE public.user_subscriptions
  ADD COLUMN IF NOT EXISTS trial_started_at timestamptz,
  ADD COLUMN IF NOT EXISTS trial_reminded_at timestamptz;

-- The hourly reminder looks up running free days by their end time.
CREATE INDEX IF NOT EXISTS idx_user_subs_trial_end
  ON public.user_subscriptions (plan_expires_at)
  WHERE plan = 'trial';
