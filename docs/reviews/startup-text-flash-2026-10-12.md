# Public-page startup text flash

Root cause: generate-seo-pages replaced the initial branded loading shell with
crawler-readable text inside #root. Browsers painted that text before the React
entry loaded and replaced it with the actual application.

The generator now preserves the original loading shell alongside readable HTML.
An inline head script sets a startup marker before first paint, showing the
branded shell while React loads. The saved light/dark preference is applied at
that point. Once React replaces the static content, a short-lived observer clears
the marker and timeout. No artificial delay is added to mounting the app.

With JavaScript disabled, the marker is never set and the readable HTML stays
visible. If the app bundle cannot start, the marker expires after 12 seconds,
restoring the text fallback instead of leaving an endless loading screen.
Structured data, canonical URLs, pricing/FAQ content and preview noindex rules
remain intact. Reduced-motion preferences disable the initial-loader animation.

Validation:
- TypeScript, student production build and all three public-content tests passed.
- Browser checks use the built/postprocessed HTML, not the Vite development shell.
- Chromium at 320, 390 and 1440px in light/dark modes: deliberately held the entry
  bundle, verified the branded shell, sampled every animation frame for visible
  static text, released the bundle, then refreshed. Zero static-text frames during
  these normal startup/refresh checks, and no horizontal overflow.
- JavaScript-disabled pricing remains readable and retains FAQ schema.
- Aborted entry bundle restores readable content after the timeout.
- Auth/API traffic was mocked; live account sessions were not used.

Release is confined to staging-redesign's Firebase preview. No backend, account
or production changes. Rollback by reverting this source commit and republishing.
