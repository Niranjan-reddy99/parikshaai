# Avatar disclosure and dark-mode illustrations

Scope: staging-redesign and the Firebase redesign preview only.

Profile shows a compact current-avatar summary and Change avatar action. The
portrait grid is mounted only after that action opens a native modal dialog.
The dialog supplies browser focus containment, Escape dismissal and focus return;
its close control is disabled during saving, and Escape cannot interrupt a save.
Unsaved drafts are discarded on reopening. Existing explicit account save,
account-photo fallback and failed leaderboard-sync retry behavior remain intact.

The picker is centered, bounds its width and height to the viewport, and scrolls
on short screens. A consistent three-column grid prevents the desktop profile
container rules from squeezing nine options into a narrow dialog.

Practice/exam SVG cues now use separate paper, ink, wash and accent variables.
Dark mode uses the existing mint and blue palette for readable filled notebook
and timer faces. Home companions retain white notebook paper and a mint backdrop
in both themes. Motion/reduced-motion behavior and mode routing are unchanged.

Validation:
- TypeScript and student production build passed; 354 frontend tests passed.
- Disclosure/cancel test added; existing avatar save, failure, photo fallback and
  sync retry tests updated to open the picker. jsdom receives native dialog method
  stubs for state tests; browser modal behavior is verified separately.
- Mocked Chromium profile checks at 320, 390, 768, 1024 and 1440px in both themes:
  initial choices hidden, centered dialog, no horizontal overflow, Escape close,
  focus return, discard unsaved choice, all profile sections/settings/actions.
- Additional 390x600px check verifies the short-screen dialog and existing actions.
- Mode-card checks at 320, 390, 768 and 1440px: both themes, distinct cues,
  practice/exam routing and locked-paper actions preserved, no overflow.
- Home checks/screenshots at 390 and 1440px include the surrounding app containers.

No live auth/database writes were used in browser or unit checks. No backend,
subscription, question-navigation, scoring or production changes. Rollback by
reverting this source commit on staging-redesign and republishing its preview.
