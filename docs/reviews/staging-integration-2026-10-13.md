# Remaining redesign changes integrated into staging

The user authorized pushing the current redesign changes to staging. Production
main is excluded. Staging began at 4f258d4; redesign source was 368ef99, whose
latest application change was 22cdd43.

Four merge commits integrate the remaining work in separate checked batches:

| Batch | Merge | Frontend tests |
| --- | --- | --- |
| Chat/profile cleanup and current-affairs actions | beaf427 | 368 |
| Current-affairs layout, availability and startup | 93c55e4 | 377 |
| Progress dashboard and restored daily-practice card | d8756aa | 400 |
| Video thumbnails, typography and animated journey | 5b04678 | 412 |

All merges completed without conflicts. TypeScript and the frontend suite passed
at every checkpoint, including the baseline's 368 tests. Before adding this
integration record, the final staging tree exactly matched staging-redesign.
The shared staging-only safeguards and prior navigator/access fixes are retained
because staging is an ancestor of the redesign source.

Final student/SEO/PWA and admin builds passed using inert local client settings.
The student build enabled the existing staging preview flags and staging API
origin. Browser checks recorded in the source review documents remain applicable
to the identical application tree; no new live OAuth, payment, AI or database
testing is claimed here.

No backend, admin source, dependency, migration, deployment configuration or
database changes are included. Backend tests were not repeated for this frontend
integration. The local admin's database target remains independently configured;
this merge does not redirect it or repair its scraping/date/cache issues. The
dated curated current-affairs preview is retained and does not establish daily
ingestion.

Push only staging. Its existing workflow checks isolated staging settings, runs
type checking/tests/build with Node 22, deploys hosting:staging and records the
successful source SHA in docs/previews/staging.json. That record confirms frontend
publication; a Render backend release must be verified separately.

For rollback, revert the integration follow-up and the four merge commits in
reverse order using parent 1, then republish staging. Do not reset or force-push
shared staging. Database and subscription rollback are unnecessary for these
frontend changes.
