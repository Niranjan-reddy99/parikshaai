---
name: changelog
description: >
  Keep CHANGELOG.md at the repo root up to date, in plain language, every time a real
  code change is made — a new feature, a bug fix, a refactor, a removed file, a schema
  change. This is how professional engineering teams keep a readable history of "what
  changed and why" without anyone having to read raw git log or diffs. Invoke this
  automatically right after finishing any non-trivial change, before reporting the task
  done. Also triggers on "/changelog", "update the changelog", "log this change".
---

## When to use this

Update `CHANGELOG.md` after finishing a change that a non-technical person (or a future
Claude session) would care about:

- New feature or endpoint
- Bug fix (real behavior change, not a typo)
- Refactor that changes structure (files split/moved/renamed)
- Dependency added/removed, schema/migration change
- Anything that changed what the app does, how safe it is, or how it's organized

Skip it for: pure exploration/reading with no change, comment-only edits, formatting-only
edits, work-in-progress that isn't done yet, or edits inside `.claude/`, scratch files, or
this skill itself.

## What to write

Open `CHANGELOG.md` at the repo root (create it with the header below if it doesn't
exist yet). Add a new entry under today's date — create a new date heading if the most
recent one isn't today; otherwise append under the existing one.

Each entry is **one or two plain sentences** — no jargon, no file-path dumps, no commit
hashes. Say what changed and, if it's not obvious, why. Write it the way you'd explain
it to the person who owns this project, not the way you'd write a commit message.

Group entries under one of: `Added`, `Fixed`, `Changed`, `Removed`. Skip empty groups.

Newest date at the top of the file. Never delete or rewrite past entries — this file
only grows.

## Format

```markdown
# Changelog

Plain-language history of real changes to this project. Newest first.

## 2026-08-03

### Fixed
- Payment sign-up code was saving a customer's account under the wrong ID after the
  move to the new login system, so a handful of future payments could look unpaid.
  Not live yet — found during investigation, fix pending.

### Added
- A `changelog` skill that keeps this file updated automatically going forward.

## 2026-08-01

### Changed
- Split the old 9,248-line backend file into focused files (auth, payments, admin,
  etc.) so each part can be read, tested, and fixed on its own.

### Fixed
- Two backend bugs and five frontend bugs found while adding the first automated
  tests for this project (725 tests total).
```

## After writing

Don't commit automatically — leave the file changed and let the normal review/commit
flow (or the user) decide when to commit it, same as any other file you touch.
