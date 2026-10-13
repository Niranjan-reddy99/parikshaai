# Larger landing typography and interactive mode previews

The previous spacing update left important reading text at 11–15 px, including
mobile overrides. Existing illustrations also lacked a clear interaction in the
practice/exam cards. This change addresses those two issues on staging-redesign.

## Visible changes

- Hero heading: up to 64 px on desktop, 42 px on standard phones, and 38 px at
  narrow widths, replacing the previous 56/36/33 px sizes.
- Section headings: up to 48 px; walkthrough heading up to 44 px. Primary
  descriptions are 16–18 px. Walkthrough step descriptions increase to 14 px,
  card copy and pricing features to 15–17 px, and mode headings to 26 px.
- Increase the hero sample's question and answer sizes. Stack its answer buttons
  on small phones so larger labels retain comfortable touch targets.
- Add short practice/exam previews with explicit play, stop, and replay controls.
  Practice illustrates answer selection; exam illustrates a review flag. The
  notebook and timer move during the 2.4-second sequence and then stop.
- Add mode-card and walkthrough entrances, a drawn heading underline, answer
  check feedback, and directional hover feedback. Keep the existing palette,
  typefaces, compact section spacing, and app navigation behavior.

The previews are labelled illustrative. They do not start exams, submit answers,
record progress, or write user data. Reduced-motion preferences disable the CSS
animations and show a completed preview immediately when requested. Playback is
keyboard accessible; outstanding preview timers are cleared on unmount.

## Verification

- TypeScript check and student preview build passed with inert local settings.
- Existing frontend suite: 403 tests passed across 50 files.
- New preview suite: four tests passed for explicit playback, bounded completion,
  review flag/stop/restart, timer cleanup, and reduced-motion behavior.
- Compiled-browser checks at 320, 390, 768, 1024, and 1440 px verified both
  themes, actual computed text sizes, reduced-motion interactions, no horizontal
  overflow, poster fallback, mobile navigation, and login action.
- Additional checks at 390 and 1440 px with motion enabled verified the actual
  timer/notebook CSS animations, review flag, bounded finish, keyboard playback,
  and stop control, with no JavaScript page errors. Screenshots were inspected.

Browser checks mock external APIs and YouTube. They do not establish live OAuth,
AI, payment, video playback, or physical-device behavior. Backend and database
code are unchanged. Publish through the existing redesign-preview workflow;
rollback by reverting this commit on staging-redesign and republishing.
