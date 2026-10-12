# Home feature consolidation

Scope: `staging-redesign` and its Firebase redesign preview only.

Home now has one primary start/continue action and one daily-goal display. Subject
and exam browsing remain. Removed the repeated PreparationPanel, desktop calendar
and second settings card, header goal chip, mobile analytics strip, and duplicate
mobile free-paper card. The desktop content fills the space formerly occupied by
the sidebar; subject cards adapt to the available width.

A compact shared revision card appears only when recentAttempts contains a real
incorrect answer with question text. Its action opens the existing My Progress
view. It does not create a new session or invent a revision recommendation.

Seven-day question counts now appear in desktop My Progress; mobile My Progress
already has a weekly activity view. Counts use the existing local stats and local
calendar dates. Exam targeting and daily-goal settings remain reachable from the
primary Home card and use the same stored preference keys.

Validation:
- TypeScript check passed; all 353 existing frontend tests passed.
- Student production build passed with the preview current-affairs flag.
- Chromium component checks with mocked API traffic at 320, 390, 768, 1024 and
  1440px: empty history, recent mistake, and completed daily goal; both themes;
  one primary action; conditional revision visibility; practice/review callbacks;
  mobile catalog action; goal settings open and persist; no horizontal overflow.
- Desktop seven-day counts show seven dates and the actual fixture count for today.
- Screenshots inspected at 390px and 1440px. Live OAuth, payments and database
  persistence are outside this layout change and were not exercised by the mocks.

No backend, scoring, subscription, attempt persistence, navigation placement,
brand colors or fonts changed. Existing unused PreparationPanel files remain to
avoid unrelated deletion. Rollback: revert this source commit on staging-redesign
and let its preview workflow republish. No migrations or data repair are needed.

## Theme container follow-up

A user screenshot exposed dark cards/text on a white desktop canvas. The desktop
`.app-content-scroll` background was hard-coded white. It now uses `--bg-canvas`,
so it follows the same HTML theme as its content without changing the palette.
The practice hero intentionally retains its navy/teal treatment in light mode.

Follow-up Chromium checks include the real app-shell/frame/content-scroll/inner
container hierarchy (with mock navigation and data), rather than mounting Home
alone. At all five widths and both themes, computed canvas colors match theme
variables after the theme transition; existing Home interactions still pass.
Light/dark desktop and mobile screenshots were inspected; TypeScript and the
student production build passed. No auth or user-data changes.
