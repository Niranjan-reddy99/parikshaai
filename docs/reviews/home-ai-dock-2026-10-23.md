# Home AI shortcut above mobile navigation — 23 October 2026

The user requested the animated Ask Pariksha AI shortcut immediately above the mobile bottom navigator, matching production's placement. Prepared on `staging-redesign` for selective staging publication.

- Moved the existing shortcut out of the scrollable Home content into a separate app-shell row immediately before bottom navigation. It stays visible as Home scrolls, while reserving its own height so it does not cover page controls or the final content.
- Shows only on Home when mobile bottom navigation is visible. Existing conditions hide it during the navigation menu, onboarding and focused practice/exam/AI screens. The existing AI navigation callback is preserved.
- Extracted the button and styles into a small shared component rather than eagerly importing the Home view into App. Kept the filled teal pill, visibility-triggered finite animation, reduced-motion support and keyboard button semantics. Visible label is Ask Pariksha AI.
- Bottom navigation destinations, safe-area handling, AI requests, premium access, payments and main are unchanged.

Validation: all 455 frontend tests passed, along with type checking and learner/admin builds. Existing AI-button logic tests moved with the component. A local shell fixture using the actual navigation styles and button passed 24 layout/motion cases: 360×640, 393×852 and 844×390, light/dark, simulated native/browser insets, reduced/normal motion. Verified stable placement while scrolling, navigation/content separation, reachable final content, no horizontal overflow/page errors and keyboard activation. These are isolated browser checks, not a live authenticated full-app or physical-phone test. Temporary fixture files were removed before final builds. Publication must be confirmed separately from the staging push.
