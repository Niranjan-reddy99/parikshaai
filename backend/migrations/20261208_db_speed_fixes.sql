-- 20261208: database speed fixes from the full audit (docs/AUDIT-2026-12-08.md).
-- No change to who can read or write anything.
--
-- 1. Policies called auth.role() once for every row. Wrapping it in
--    (select ...) makes Postgres call it once per query.
-- 2. Seven foreign keys had no index, so deletes and joins scanned the table.
-- 3. srs_schedule had two identical indexes; one is dropped.

-- 1. Service-role policies: same rule, evaluated once per query
alter policy "Admin access answer_keys" on public.answer_keys
  using ((select auth.role()) = 'service_role');
alter policy "Service role full access api request logs" on public.api_request_logs
  using ((select auth.role()) = 'service_role') with check ((select auth.role()) = 'service_role');
alter policy "Service role full access catalog commission details" on public.catalog_commission_details
  using ((select auth.role()) = 'service_role') with check ((select auth.role()) = 'service_role');
alter policy "Service role full access catalog summary" on public.catalog_summary
  using ((select auth.role()) = 'service_role') with check ((select auth.role()) = 'service_role');
alter policy "Admin insert explanations" on public.explanations
  with check ((select auth.role()) = 'service_role');
alter policy "Admin update explanations" on public.explanations
  using ((select auth.role()) = 'service_role');
alter policy "Service role full access feed summary" on public.feed_summary
  using ((select auth.role()) = 'service_role') with check ((select auth.role()) = 'service_role');
alter policy "Admin access feedback" on public.feedback
  using ((select auth.role()) = 'service_role');
alter policy "Admin access jobs" on public.jobs
  using ((select auth.role()) = 'service_role');
alter policy "Admin access papers" on public.papers
  using ((select auth.role()) = 'service_role');
alter policy "Admin write pattern_clusters" on public.pattern_clusters
  using ((select auth.role()) = 'service_role');
alter policy "Service role full access payments" on public.payments
  using ((select auth.role()) = 'service_role') with check ((select auth.role()) = 'service_role');
alter policy "Admin access question_repairs" on public.question_repairs
  using ((select auth.role()) = 'service_role');
alter policy "Admin delete questions" on public.questions
  using ((select auth.role()) = 'service_role');
alter policy "Admin insert questions" on public.questions
  with check ((select auth.role()) = 'service_role');
alter policy "Admin update questions" on public.questions
  using ((select auth.role()) = 'service_role');
alter policy "Admin access user_id_mapping" on public.user_id_mapping
  using ((select auth.role()) = 'service_role');

-- 2. Indexes for foreign keys
create index if not exists idx_bookmarks_question_id on public.bookmarks (question_id);
create index if not exists idx_papers_supersedes_paper_id on public.papers (supersedes_paper_id);
create index if not exists idx_papers_replacement_paper_id on public.papers (replacement_paper_id);
create index if not exists idx_pattern_clusters_representative_question_id on public.pattern_clusters (representative_question_id);
create index if not exists idx_question_repairs_paper_id on public.question_repairs (paper_id);

-- 3. Duplicate index (idx_srs_uid_due has the same columns)
drop index if exists public.idx_srs_user_due;
