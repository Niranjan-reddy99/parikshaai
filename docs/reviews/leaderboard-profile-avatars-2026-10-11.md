# Profile avatars in the leaderboard

The personal ranking spotlight, podium and leaderboard rows now use the same
cartoon portrait renderer as Profile. The signed-in user's current photo takes
priority over older API data. Other entries use an optional `photo_url` returned
by the API. Missing, invalid or failed images fall back to initials. Images retain
their circular crop and existing dimensions; scores and ranking logic are unchanged.

Explicit avatar saving also queues the existing `/me/profile-sync` endpoint with
the effective photo, so leaderboard readers can use the selected character.
Sync failures preserve the successful account save and offer a separate retry
without writing auth metadata again. Credential and sync waits are bounded.

The prepared backend change adds `photo_url` to leaderboard entries using the
existing batched name/profile lookup, without adding a per-user query or exposing
emails. Successful profile sync invalidates the cached identity. Name-only updates
preserve the existing photo instead of clearing it. Existing schema and access
rules remain intact; no migration or production data changes were performed.

## Checks

- TypeScript check and student/PWA build pass.
- Fifteen focused frontend tests cover leaderboard avatars, photo fallbacks,
  updated selections, avatar sync/retry, and the existing profile functionality.
- Backend engagement suite: 72 tests pass with inert credentials and mocks.
- Chromium at 320, 390, 768 and 1440 pixels: own avatar in all three locations,
  other avatar from a mocked API, light/dark themes, square portraits and no
  horizontal overflow. Screenshots: `/workspace/design-previews/leaderboard-avatar-*`.
- Live auth writes, background profile persistence and physical devices were
  not exercised in tests.

## Release scope

Only the frontend is published by the existing Firebase redesign preview workflow.
The signed-in user's own avatar works with the current staging API. Showing other
users' photos requires deploying this backend revision to a separate preview API
and connecting the preview to it, or a separately authorized staging backend release.
Neither production nor the existing staging backend is altered by this publication.
Users with avatars saved before this sync change may need to save their choice once
to populate the existing public profile photo field; no bulk data repair was run.

Reverting the commit restores the preceding UI/API shape; the extra optional field
is backward-compatible and persisted profile photos need no rollback.
