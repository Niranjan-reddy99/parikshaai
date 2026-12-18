-- Current affairs: up to 12 stories a day instead of 10 (owner, 18 Dec 2026:
-- "even it is 12 stories, no problem ... it's all about quality").
-- backend/current_affairs.py MAX_CARDS must never exceed this limit.
-- Run before the backend that sets MAX_CARDS = 12 goes live.
alter table public.ca_items drop constraint if exists ca_items_rank_check;
alter table public.ca_items add constraint ca_items_rank_check check (rank >= 1 and rank <= 12);
