-- 20261214: feed relay for current affairs.
--
-- Indian Express answers HTTP 403 to every request from the Cloud Run backend
-- (Google Cloud addresses), with or without browser headers, but serves the same
-- public RSS feeds to Supabase's pg_net (checked 13-14 Dec 2026 with
-- /ca/feeds-check and net.http_get). The backend asks the database to fetch
-- those addresses instead:
--
--   ca_relay_start(url, headers, timeout_ms) -> request id   (queues net.http_get)
--   ca_relay_take(id)                       -> the answer, once pg_net has it
--                                              (the row is removed as it is read)
--
-- Only the service role may call them, and only for https://indianexpress.com
-- addresses, so they cannot be used to fetch anything else.

create or replace function public.ca_relay_start(p_url text, p_headers jsonb default '{}'::jsonb,
                                                 p_timeout_ms integer default 15000)
returns bigint
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if p_url is null or p_url !~ '^https://(www\.)?indianexpress\.com/\S*$' or length(p_url) > 500 then
    raise exception 'ca_relay_start: address not allowed';
  end if;
  return net.http_get(
    url := p_url,
    headers := coalesce(p_headers, '{}'::jsonb),
    timeout_milliseconds := greatest(1000, least(coalesce(p_timeout_ms, 15000), 30000))
  );
end;
$$;

create or replace function public.ca_relay_take(p_id bigint)
returns table (status_code integer, content text, error_msg text, timed_out boolean)
language sql
security definer
set search_path = pg_catalog, public
as $$
  delete from net._http_response r
  where r.id = p_id
  returning r.status_code, r.content, r.error_msg, r.timed_out;
$$;

revoke execute on function public.ca_relay_start(text, jsonb, integer) from public, anon, authenticated;
revoke execute on function public.ca_relay_take(bigint) from public, anon, authenticated;
grant execute on function public.ca_relay_start(text, jsonb, integer) to service_role;
grant execute on function public.ca_relay_take(bigint) to service_role;
