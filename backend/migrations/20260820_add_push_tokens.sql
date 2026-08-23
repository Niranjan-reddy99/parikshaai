-- Web push notifications: FCM registration tokens per user/device.
-- A user can have multiple tokens (multiple browsers/devices), so this is
-- keyed by (firebase_uid, token) rather than one row per user.

CREATE TABLE IF NOT EXISTS push_tokens (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    firebase_uid    VARCHAR(128) NOT NULL,
    token           TEXT NOT NULL,
    platform        VARCHAR(20) NOT NULL DEFAULT 'web',
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_seen_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (token)
);

CREATE INDEX IF NOT EXISTS idx_push_tokens_uid ON push_tokens(firebase_uid);

ALTER TABLE push_tokens ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admin access push_tokens" ON push_tokens FOR ALL USING (auth.role() = 'service_role');
