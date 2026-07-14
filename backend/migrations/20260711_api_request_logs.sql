-- Lightweight API observability for ParikshaGPT.
-- Stores only slow requests and 5xx errors. Normal fast traffic is counted
-- in backend memory and is not written here.

create table if not exists public.api_request_logs (
  id bigserial primary key,
  method text not null,
  path text not null,
  route text,
  status_code integer not null,
  duration_ms integer not null,
  is_slow boolean not null default false,
  is_5xx boolean not null default false,
  is_2xx boolean not null default false,
  firebase_uid text,
  error_type text,
  created_at timestamptz not null default now()
);

alter table public.api_request_logs enable row level security;

drop policy if exists "Service role full access api request logs"
  on public.api_request_logs;

create policy "Service role full access api request logs"
  on public.api_request_logs
  for all
  to public
  using (auth.role() = 'service_role')
  with check (auth.role() = 'service_role');

create index if not exists idx_api_request_logs_created_at
  on public.api_request_logs (created_at desc);

create index if not exists idx_api_request_logs_path_created_at
  on public.api_request_logs (path, created_at desc);

create index if not exists idx_api_request_logs_slow_created_at
  on public.api_request_logs (created_at desc)
  where is_slow = true;

create index if not exists idx_api_request_logs_5xx_created_at
  on public.api_request_logs (created_at desc)
  where is_5xx = true;

create index if not exists idx_api_request_logs_uid_created_at
  on public.api_request_logs (firebase_uid, created_at desc)
  where firebase_uid is not null;

-- Used by /admin/metrics to answer "how many signed-in users used the app
-- recently?" Profile sync updates this on login/session restore.
alter table if exists public.user_profiles
  add column if not exists last_seen_at timestamptz;

create index if not exists idx_user_profiles_last_seen_at
  on public.user_profiles (last_seen_at desc)
  where last_seen_at is not null;
