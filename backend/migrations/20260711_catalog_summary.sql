-- Precomputed public catalog summary for the Home "All question banks" cards.
-- This table is maintained by the backend after admin question/paper changes.
-- It lets /meta/catalog read a handful of rows instead of scanning questions.

create table if not exists public.catalog_summary (
  commission text primary key,
  full_name text not null,
  questions integer not null default 0 check (questions >= 0),
  years integer not null default 0 check (years >= 0),
  papers integer not null default 0 check (papers >= 0),
  logo text,
  sort_order integer not null default 999,
  updated_at timestamptz not null default now()
);

alter table public.catalog_summary enable row level security;

drop policy if exists "Service role full access catalog summary" on public.catalog_summary;
create policy "Service role full access catalog summary"
on public.catalog_summary
for all
to public
using (auth.role() = 'service_role')
with check (auth.role() = 'service_role');

create index if not exists idx_catalog_summary_sort
on public.catalog_summary (sort_order, commission);
