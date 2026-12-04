-- Student avatars: the illustrated avatar a student chose (POST /me/avatar).
--
-- Leaderboards show this to other students; NULL means they use their own photo,
-- which leaderboards show as initials (a photo is never shown to strangers).
-- Valid ids are listed in backend/avatars.py. Idempotent: safe to run more than once.

ALTER TABLE public.user_profiles ADD COLUMN IF NOT EXISTS avatar_id text;
