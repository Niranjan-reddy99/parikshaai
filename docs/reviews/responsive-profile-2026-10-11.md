# Responsive profile redesign

## User-visible changes

Both profile routes now use one responsive page. It includes a personal profile
card, cartoon avatar picker, Overview / Preparation / Account sections, daily
goal progress, and membership information. Desktop uses a main column and side
cards; narrow content areas stack them. Container queries account for the width
occupied by the existing desktop sidebar. Brand colors, app navigation, and
question/session navigator placement are unchanged.

The new page retains name editing, image uploads (under 3 MB), explicit avatar
saving, existing XP/level/streak data, subject and pattern summaries, primary
exam selection, multiple exam interests, daily goals, seven-day activity,
support, legal navigation, and sign-out. Mobile now also offers the desktop
goal options and subject/pattern summaries; desktop offers photo uploads and
the mobile primary-target preference. Existing preference keys remain intact.

Empty accuracy displays a dash, with a useful first-practice action. No progress
or achievements are fabricated. Membership UI reads the existing premium prop;
paid users navigate to their membership page and free users retain the upgrade
action. Access restrictions, payment handling, scoring, and attempts are untouched.

Preference failures are visible. Failed name saves keep the draft for retry.
Photo metadata failures preserve the current portrait. Backend profile sync is
distinguished from an account update; unsuccessful sync does not write its
success timestamp. No migration or production data changes are involved.

## Validation

- TypeScript check and production student/PWA/SEO build pass.
- Complete frontend suite: 349 tests in 38 files pass.
- Seven profile integration tests and four existing avatar tests pass; focused
  checks were repeated after refining the paid-membership action.
- Chromium checks at 320, 390, 768, 1024 and 1440 pixels cover all three sections,
  light/dark themes, no horizontal overflow, settings persistence, name-editor
  focus and sign-out callbacks. Desktop checks also reserve 260 pixels for a
  sidebar. Both motion and reduced-motion styling use the existing preferences.
- Account writes/storage uploads/backend requests in tests use mocks. Live
  Supabase saving, OAuth and physical-device checks remain manual verification.

Screenshots: `/workspace/design-previews/profile-page-*`.

## Release and rollback

Publish only `staging-redesign` to its existing Firebase redesign preview channel
through the branch workflow. Confirm deployment metadata matches the source
commit. Open Profile in the preview and try the three sections before promoting
anything elsewhere. Roll back by reverting this source commit on the same branch
and publishing that preview again; existing user preferences and avatar IDs need
no rollback or data repair. Production and the live staging channel are excluded.
