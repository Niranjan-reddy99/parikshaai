-- Add only the briefing fields sent by the current pipeline. Existing IDs,
-- subscriptions, attempts, bookmarks, visibility, and results are unchanged.
BEGIN;
ALTER TABLE public.current_affairs_items
    ADD COLUMN IF NOT EXISTS highlights JSONB NOT NULL DEFAULT '[]'::jsonb,
    ADD COLUMN IF NOT EXISTS trap_warning TEXT,
    ADD COLUMN IF NOT EXISTS static_gk_link TEXT,
    ADD COLUMN IF NOT EXISTS prelims_pointers JSONB NOT NULL DEFAULT '[]'::jsonb,
    ADD COLUMN IF NOT EXISTS micro_quiz JSONB;
NOTIFY pgrst, 'reload schema';
COMMIT;
