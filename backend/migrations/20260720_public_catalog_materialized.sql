-- Materialized public metadata for user-facing catalog and PYQ feed pages.
-- These tables are maintained by the backend after publish/warmup so public
-- navigation can read prepared JSON instead of rebuilding from questions.

create table if not exists public.catalog_commission_details (
  commission text primary key,
  full_name text not null,
  questions integer not null default 0 check (questions >= 0),
  years integer not null default 0 check (years >= 0),
  papers integer not null default 0 check (papers >= 0),
  logo text,
  sort_order integer not null default 999,
  exam_map jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.catalog_commission_details enable row level security;

drop policy if exists "Service role full access catalog commission details"
  on public.catalog_commission_details;

create policy "Service role full access catalog commission details"
  on public.catalog_commission_details
  for all
  to public
  using (auth.role() = 'service_role')
  with check (auth.role() = 'service_role');

create index if not exists idx_catalog_commission_details_sort
  on public.catalog_commission_details (sort_order, commission);


create table if not exists public.feed_summary (
  id text primary key default 'public',
  total_questions integer not null default 0 check (total_questions >= 0),
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  constraint feed_summary_singleton check (id = 'public')
);

alter table public.feed_summary enable row level security;

drop policy if exists "Service role full access feed summary"
  on public.feed_summary;

create policy "Service role full access feed summary"
  on public.feed_summary
  for all
  to public
  using (auth.role() = 'service_role')
  with check (auth.role() = 'service_role');
