# Journey alignment and visible playback

The reported offset was caused by vertically centering the preview against a
column containing three cards plus a CTA. Larger card copy accentuated it. The
journey had manual preview changes and a one-time entrance animation triggered
by the section heading; neither produced ongoing visible motion while reading
the preview.

## Repair

- Align the cards and preview at both edges on desktop. Move the CTA to a shared
  footer, give the three cards equal-height rows, and retain the larger body text.
- Reserve the largest preview's natural height using overlapping grid cells.
  Only the selected preview is visible and accessible; inactive previews are
  hidden and inert. Switching steps does not move the section below it.
- Advance the walkthrough every five seconds only while its preview is visible.
  Show paper movement, a drawn arrow, an insight reaction, and revision cues.
- Provide a pause/play control. Manual selection pauses playback and preserves
  the chosen step. Pause off screen and in a background tab, clear timers on
  cleanup, and preserve remaining reading time when resuming.
- On mobile, selecting a step scrolls its preview beneath the header. Respect
  reduced-motion settings with manual exploration and a clear disabled-motion
  label. Give the header an opaque existing-theme background so headings do not
  show through the navigation bar.

## Evidence and scope

TypeScript check and student build passed with inert local environment settings.
The full frontend suite passed 412 tests across 52 files. Five new playback tests
cover visible autoplay, pause/resume timing, manual selection, off-screen pause,
and reduced motion; existing journey/login interactions also passed.

Compiled Chromium checks covered 320, 390, 768, 1024, and 1440 px in both themes.
They verified equal desktop card heights, aligned column edges, stable height
across all previews, one accessible preview, no horizontal overflow, and the
existing login action. Additional motion-enabled checks at 390 and 1440 px
verified automatic step changes, running CSS animation, pause/play, keyboard
activation, and off-screen pause. No JavaScript page errors were observed.

External API requests were mocked. Live OAuth, subscriptions, exam scoring,
payments, and physical mobile devices were not tested by these checks. No backend
or database changes are included. Publish using the isolated redesign preview;
rollback by reverting this commit on staging-redesign and republishing.
