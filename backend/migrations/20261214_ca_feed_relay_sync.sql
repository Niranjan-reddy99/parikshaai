-- 20261214 (second change): make the current-affairs feed relay synchronous.
--
-- The first relay (20261214_ca_feed_relay.sql) queued net.http_get and polled for
-- the answer. pg_net works through its queue in batches, and the daily build is
-- itself started by a pg_net call (pg_cron -> POST /ca/run, up to 290 s), so the
-- relay's requests waited behind the build that was waiting for them. Seen live on
-- 14 Dec 2026: the five Indian Express requests were answered (HTTP 200) only after
-- the calling request had finished and the backend had given up.
--
-- This version uses the `http` extension, which fetches inside the call and
-- returns the answer at once. The API stops any call after 8 s (statement_timeout
-- of the authenticator role), so the fetch is capped at 7.5 s.
--
-- Only the service role may call it, and only for https://indianexpress.com
-- addresses, so it cannot be used to fetch anything else.

create extension if not exists http with schema extensions;

drop function if exists public.ca_relay_start(text, jsonb, integer);
drop function if exists public.ca_relay_take(bigint);

create or replace function public.ca_relay_fetch(p_url text, p_headers jsonb default '{}'::jsonb,
                                                 p_timeout_ms integer default 7000)
returns table (status_code integer, content text, error_msg text)
language plpgsql
security definer
set search_path = pg_catalog, public, extensions
as $$
declare
  hdrs extensions.http_header[];
  resp extensions.http_response;
begin
  if p_url is null or p_url !~ '^https://(www\.)?indianexpress\.com/\S*$' or length(p_url) > 500 then
    raise exception 'ca_relay_fetch: address not allowed';
  end if;
  select coalesce(array_agg(extensions.http_header(e.key, e.value)), '{}')
    into hdrs
    from jsonb_each_text(coalesce(p_headers, '{}'::jsonb)) as e;
  perform extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS',
                                      greatest(1000, least(coalesce(p_timeout_ms, 7000), 7500))::text);
  begin
    resp := extensions.http(('GET', p_url, hdrs, null, null)::extensions.http_request);
  exception when others then
    return query select null::integer, null::text, left(sqlerrm, 200);
    return;
  end;
  return query select resp.status, resp.content::text, null::text;
end;
$$;

revoke execute on function public.ca_relay_fetch(text, jsonb, integer) from public, anon, authenticated;
grant execute on function public.ca_relay_fetch(text, jsonb, integer) to service_role;
