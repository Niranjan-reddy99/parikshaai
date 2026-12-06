-- 2026-12-06 — Stop the public key reading questions, answers and explanations.
--
-- Why: the website's public (anon / publishable) key is shipped in the app bundle,
-- so anyone can call Supabase's REST API with it. Until now the policies
-- "Public read active questions" and "Public read explanations" let that key read
-- every active question with its correct_answer, and every explanation, including
-- Premium papers. The app itself never reads these tables directly: every question,
-- answer and explanation goes through the FastAPI backend, which uses the
-- service-role key (bypasses RLS) and applies the free/Premium rules.
-- The public /papers pages now get their data from GET /meta/paper-pages on the
-- backend (backend/routers/paper_pages.py), which returns only 10 sample answers
-- per paper.
--
-- What this does:
--   1. Drops the two public SELECT policies. With RLS on and no SELECT policy,
--      anon and signed-in users read nothing from these tables.
--   2. Revokes every table privilege from anon and authenticated on both tables,
--      so the REST API refuses the request outright (also removes the unused
--      INSERT/UPDATE/DELETE/TRUNCATE grants).
--   3. Revokes EXECUTE on the helper functions that read questions, so they can
--      only be called with the service-role key, as the backend already does.
-- The service-role policies and grants are left as they are.
--
-- Rollback (only if something unexpected depends on public reads):
--   grant select on public.questions, public.explanations to anon, authenticated;
--   create policy "Public read active questions" on public.questions for select using (is_active = true);
--   create policy "Public read explanations" on public.explanations for select using (true);

begin;

drop policy if exists "Public read active questions" on public.questions;
drop policy if exists "Public read explanations" on public.explanations;

-- Keep RLS on, so a grant added by mistake later still exposes nothing.
alter table public.questions enable row level security;
alter table public.explanations enable row level security;

revoke all on table public.questions from anon, authenticated;
revoke all on table public.explanations from anon, authenticated;

do $$
declare
  fn regprocedure;
begin
  for fn in
    select p.oid::regprocedure
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('get_random_questions', 'get_subject_counts', 'match_questions_by_embedding')
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', fn);
    execute format('grant execute on function %s to service_role', fn);
  end loop;
end
$$;

commit;
