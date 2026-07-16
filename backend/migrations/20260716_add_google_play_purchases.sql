-- Google Play Billing purchase audit table.
-- Run this in Supabase before enabling Android in-app purchases in production.

CREATE TABLE IF NOT EXISTS google_play_purchases (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  firebase_uid       TEXT NOT NULL,
  package_name       TEXT NOT NULL,
  product_id         TEXT NOT NULL,
  purchase_token     TEXT NOT NULL UNIQUE,
  order_id           TEXT,
  plan               TEXT NOT NULL CHECK (plan IN ('half_yearly', 'yearly')),
  status             TEXT NOT NULL DEFAULT 'verified' CHECK (status IN ('verified', 'failed')),
  raw_response       JSONB,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  verified_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  plan_expires_at    TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_google_play_purchases_firebase_uid
  ON google_play_purchases (firebase_uid);

CREATE INDEX IF NOT EXISTS idx_google_play_purchases_product_id
  ON google_play_purchases (product_id);

ALTER TABLE google_play_purchases ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own Google Play purchases"
  ON google_play_purchases FOR SELECT
  USING (firebase_uid = current_setting('request.jwt.claims', true)::json->>'sub');

