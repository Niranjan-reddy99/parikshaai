# More natural profile portraits

Replaces the flat-face avatar presentation with eight fictional, AI-generated
naturalistic portraits created for this app. Faces have individually rendered
eyes, hair, expressions, skin tones and clothing. They are not photographs of
real users. The picker identifies them as fictional portraits.

The generated contact sheet is packaged once as lossless WebP at
`public/avatars/human-portraits-v2.webp` (1774 × 887).
`ProfilePortrait` uses inline SVG viewports to display the appropriate quarter
and half of the sheet. No image pixels were cropped or edited after generation; lossless encoding
preserves every pixel (ImageMagick comparison: zero different pixels);
the browser clips each viewport. The sheet is shared across the eight choices and included in offline precaching.
The original generated file remains under `/workspace/generated_images`.

The same rendering component is used by the picker, desktop/mobile profiles,
desktop/mobile navigation and mobile header. Uploaded/provider photo URLs
continue through normal image rendering. Existing portrait metadata IDs stay
valid and resolve to the new appearance without another account write.
Original small SVG assets remain as compatibility fallbacks. No changes to
authentication, database schema, subscriptions, scores or avatar persistence.

Validation: existing four avatar tests and the full 342-test frontend suite
pass. TypeScript and the preview build pass. Mocked browser checks at 320, 390,
768, 1024 and 1440 px verify the sheet loads, all eight viewports render,
selection/saving and light/dark layout without horizontal overflow. Live
account writes are not performed. Large asset download time on slow networks
has not been measured.

Rollback: revert this source commit on `staging-redesign` and publish its preview
again. Metadata IDs and original SVG assets remain compatible; no migration.
