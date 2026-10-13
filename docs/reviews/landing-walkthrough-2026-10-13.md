# Landing walkthrough and spacing

The walkthrough did not have an image-loading failure: its previous play card
rendered text and an icon without requesting a thumbnail. The large section
padding and column gaps made this placeholder dominate the page.

## Changes

- Load the configured video's high-resolution thumbnail, then its standard
  thumbnail. Reject YouTube's tiny unavailable-image placeholder.
- Fall back to a 25 KB local JPEG captured from the existing public illustrative
  product preview. Label it as a product preview, rather than a video frame.
  If every image fails, keep the play button usable with a branded background.
- Create the privacy-enhanced YouTube iframe only when the visitor requests
  playback. Keep an external YouTube link for opening the configured video.
- Reduce shared landing section padding from 78 to 50 px on desktop and from
  55 to 36 px on mobile. Tighten column gaps, reduce the background glow, and
  replace the generic walkthrough card with a poster and three concise steps.
- Preserve brand colors, pricing, content, navigation destinations, and login
  actions. Give the video chrome readable contrast in both themes.

## Validation

- TypeScript check passed.
- Frontend suite: 403 tests across 50 files passed, including three thumbnail
  fallback/playback-request tests.
- Student preview build passed with inert local environment settings.
- Compiled Chromium checks at 320, 390, 768, 1024, and 1440 px used the actual
  app theme toggle. Both themes passed overflow, decoded local poster, compact
  spacing, player-on-request, mobile navigation, and login-action checks with
  no JavaScript page errors.

Remote API/image/iframe requests were mocked during browser checks. External
thumbnail requests are unavailable from this execution environment, so actual
YouTube thumbnail availability and video playback remain unverified. The local
fallback was decoded and visually inspected in both themes. No backend,
subscription, exam, production, or database changes are included.

Deployment uses the existing staging-redesign preview workflow. Rollback is a
revert of this commit on staging-redesign followed by the same preview workflow.
