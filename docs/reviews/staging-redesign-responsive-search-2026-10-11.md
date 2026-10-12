# Responsive public experience and search readiness — 2026-10-11

All changes are isolated to `staging-redesign`. Production `main` and the existing `staging` deployment are not updated by this work.

## Content comparison

The user confirmed https://parikshagpt.in as the reference. Comparison used its production branch source at `4118f2bcda941a2887179635e1adefcdf241c91a`; this is a source comparison, not a successful crawl of the live website (external browser access from this environment is blocked).

The production landing page includes six Study Notes resources absent from this branch. Their covers and summaries are restored in a responsive revision shelf, with desktop/mobile navigation links. Downloads link explicitly to the main site's library. This branch does not have production's `/study-material` application view, download endpoint or PDF assets. Porting and validating that authenticated service requires separate backend work; this change does not imply that staging downloads work.

Existing public content covers official papers, supported commissions, practice versus timed exams, explanations, Pattern Intelligence, bookmarks, attempt review, pricing and contact. Availability claims are qualified by the live verified catalog. Public sample questions are distinguished from the official question bank. Pricing descriptions previously advertised 50% while checkout uses 70% launch pricing; metadata now agrees with checkout.

## Experience

The existing playful study club experience is preserved: interactive aspirant avatars, sample questions with reactions, earned stickers, doodles, a welcome tour and motion controls. Colors and app fonts are preserved; only the already-authorized public hero uses the heading typeface.

Added a keyboard skip link and a semantic main landmark. Notes cards stack on phones, use two columns on intermediate screens and three on desktop; cover images have alt text, dimensions and lazy loading. Header controls receive larger touch targets on touch devices. App motion now respects the operating system's reduced-motion preference; a critical exam timer does not flash under that preference.

Small-phone checks exposed overlapping exam timer/submit controls and subject rows that squeezed their statistics off screen. Narrow exam headers now separate submit onto its own row. Results become expandable, labelled subject/topic cards on phones, keeping counts and accuracy readable; buttons expose expansion state.

## SEO, AEO and GEO groundwork

All eight public marketing routes receive route-specific titles, descriptions, canonical and social metadata, plus readable semantic HTML at build time. Before this change, crawler-facing HTML contained only a loading screen. React replaces the readable fallback when the application mounts; this is not server-side rendering of the authenticated app.

Visible FAQs, structured answers, prices and `llms.txt` now use shared sources. Old ₹499/₹899 schema and machine-readable prices are replaced by checkout's ₹299/₹599. Structured data includes Organization, WebSite, WebPage, SoftwareApplication offers, FAQPage and breadcrumbs. Removed unsupported search-action metadata and unverified iOS/offline claims. No invented reviews or ratings are added. `llms.txt` is optional guidance, not a standard that guarantees citations. Structured data and answer-friendly copy do not guarantee search ranking, FAQ rich results or inclusion in AI answers.

Preview builds set `noindex, nofollow`, and their robots file disallows crawling. Existing preview hosting headers also prevent indexing. Canonicals identify the intended production URLs; the isolated test site should not compete with production. Production deployment would need a later explicit authorization. The existing legal route remains a client-rendered page; this build prerenders the eight public marketing routes only.

## Validation and limits

- TypeScript lint, 325 frontend tests and student production build passed.
- Chromium checked eight public routes at 320, 390, 768, 1024 and 1440 pixels (40 combinations): no horizontal overflow.
- Practice, timed exam and results components were rendered with long sample questions, options and subject/topic names at those same widths. Expanded topic breakdowns were included. These are fixture-based layout checks, not authenticated integration tests.
- Sixteen built-page checks with JavaScript disabled (eight routes at 320 and 1440 pixels) confirmed one main heading, eight FAQs, correct prices, valid structured answers, no horizontal overflow and preview noindex metadata. The built JavaScript bundle also opens the welcome tour without application errors.
- Responsive tour checks cover avatar selection, quiz feedback, completion, dark theme, reduced motion, keyboard focus and mobile widths.

Live OAuth, account isolation in the provider dashboard, paid fulfillment, AI responses, database writes and physical device behavior remain integration checks. See `staging-redesign-stability-2026-10-11.md` for the broader feature review and remaining backend risks. This report does not certify every authenticated screen or live feature end to end.
