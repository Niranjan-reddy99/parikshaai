# Cartoon profile avatars

The user requested animated characters instead of realistic human portraits.
This update is restricted to `staging-redesign` and its existing preview channel.

## Changes

- Eight fictional adult cartoon characters replace the realistic portrait sheet.
- The selected profile preview blinks gently every six seconds; gallery choices
  nod briefly on hover or keyboard focus. Navigation portraits remain still.
- Reduced-motion preferences disable both animations.
- Existing avatar IDs, account photos, uploads, and explicit Save behavior stay
  compatible. No migrations or changes to subscriptions, results, or attempts.
- The generated artwork is packaged as a lossless 1.4 MiB WebP sheet, below the
  service worker's per-file caching limit. The preceding image is retained for
  compatibility with previously loaded clients.

## Verification

- TypeScript check, four avatar picker tests, and student production/PWA build pass.
- Chromium checks at 320, 390, 768, 1024, and 1440 pixels: eight rendered choices,
  image loading, selection, explicit metadata save with a mocked auth client,
  light/dark themes, and no horizontal overflow.
- Browser checks confirm blinking and hover animation names with normal motion
  and disabled animations with reduced motion. Closed-eye preview inspected.
- Live Supabase account writes and physical devices were not exercised.

Local screenshots are in `/workspace/design-previews/cartoon-profile-avatars-*`.
