-- Razorpay payment audit table for launch plans.
-- Safe to run even if the payments table does not exist yet.

CREATE TABLE IF NOT EXISTS payments (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  firebase_uid          TEXT NOT NULL,
  razorpay_order_id     TEXT NOT NULL UNIQUE,
  razorpay_payment_id   TEXT,
  razorpay_signature    TEXT,
  amount_paise          INTEGER NOT NULL,
  plan                  TEXT NOT NULL,
  status                TEXT NOT NULL DEFAULT 'created' CHECK (status IN ('created', 'paid', 'failed')),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  verified_at           TIMESTAMPTZ
);

ALTER TABLE payments
  DROP CONSTRAINT IF EXISTS payments_plan_check;

ALTER TABLE payments
  ADD CONSTRAINT payments_plan_check
  CHECK (plan IN ('half_yearly', 'yearly'));
