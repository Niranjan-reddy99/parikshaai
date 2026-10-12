# Incremental staging integration — 12 October 2026

The user authorized merging staging-redesign into staging in small checked
batches. Production main is excluded. No migrations or production data edits
were performed.

## Baseline and integration

Staging started at b419f86688d43df25867bb7b9e3882056ccf6044, the redesign's
original base. Its frontend type check and 307 tests passed with the available
dependencies. The stability batch repaired the frozen-install metadata;
`npm ci --no-audit --no-fund` then passed with an explicitly writable npm cache.

Seven separate merge commits preserve the complete source history, including
the final redesign source a9291da. Type checks and the full frontend suite passed
at each checkpoint:

| Batch | Merge | Frontend tests |
| --- | --- | --- |
| Stability foundation | 70554af | 318 |
| Design, onboarding and navigator | b7fd089 | 327 |
| Current affairs and sourced edition | 75bb569 | 338 |
| Profile, avatars and leaderboard | f3d0be9 | 353 |
| Home and theme | c1cf024 | 358 |
| Study materials and AI controls | f1678c7 | 362 |
| Complete landing page and startup | 13b0316 | 367 |

The final merge's tree matched staging-redesign exactly. The narrow existing
main topic-navigator fix 4f43452 was then cherry-picked with provenance as
10df90d; other main changes were not merged.

## Final stabilization

- Linked question IDs no longer exempt free users from the existing free-paper
  restriction. Two backend regressions cover free and paid linked practice.
- Published-feed tests explicitly disable the curated-edition flag in their
  fixture; dedicated curated tests still enable and verify it. Both deployment
  flag states remain covered.
- Staging deploy uses Node 22, npm ci, type checking and frontend tests before
  publication. It rejects missing settings, the production API and a Supabase
  project matching the available production URL. No secret values are logged.
- The staging build is noindex and includes the visibly labelled, dated curated
  PIB edition already present in the redesign preview; it is not daily ingestion.
- Firebase publication remains restricted to hosting:staging. Successful source
  SHA, URL and publication time are recorded in docs/previews/staging.json.
  This record verifies frontend publication, not a Render backend release.
- AGENTS.md records this specific staging authorization without authorizing main.

## Final verification

- 368 frontend tests across 43 files, type checking, student/SEO/PWA and admin
  builds passed, including a run with Node 22 and staging build flags.
- 542 backend tests passed under the existing Python 3.12 virtual environment
  with inert credentials and mocked providers. CI uses Python 3.13; that remote
  result must be checked separately.
- Browser checks with mocked authentication/services cover the landing page,
  profile, study materials, current-affairs shorts and leaderboard at 320–1440px,
  plus Home at 390/1440px, both themes, overflow and relevant interactions.
- Workflow YAML and embedded JavaScript parse. Inert guard checks accept proper
  staging settings and reject absent keys, production API and a shared project.
- Dependency/chunk-size and jsdom canvas warnings remain visible; none are
  suppressed to obtain passing results.

## Remaining limitations

Real OAuth, purchases, account synchronization, low-end physical devices and
live data are not established by local mocks. Verify the staging Render release
separately before claiming PDF downloads or other-user avatar API support.
Silent/deferred attempt saves, refresh recovery, incomplete-question/scoring
safety, 30-row aggregate retention and payment activation transactionality
remain separately scoped reliability work. Topic-route entitlement parity also
still needs its own audit; the linked-practice fix is not a claim that every
question endpoint has identical access policy.

## Rollback

The original staging checkpoint is b419f86688d43df25867bb7b9e3882056ccf6044.
Revert the integration follow-ups and cherry-pick first, then the seven merge
commits in reverse order using parent 1; publish the resulting staging branch.
Do not reset or force-push shared staging. Firebase's previous staging release
can be restored independently if an immediate frontend rollback is needed.
Any Render release must be rolled back independently. Existing subscriptions,
attempts, profile fields and question records need no schema rollback.
