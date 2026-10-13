# Previous daily-practice design restored

Restored the desktop focus card with the circular goal display and original companion placement, and the previous mobile start-card layout, following user feedback. Removed the replacement checkpoint-card component and stylesheet. My Progress and other app pages are unchanged.

Retained the targeted reliability corrections: valid stored daily goals, exact count-based completion, usable callback fallback, and an accurate Continue practice label for starting another short set. The circular percentage cannot announce 100% before the actual target is reached. Added accessible goal values to the restored markup.

TypeScript lint and student build passed. The full frontend suite passed 400 tests in 49 files; the four goal-integration tests were repeated after final restoration refinements. Browser fixtures passed at 320, 390, 768, 1024 and 1440px in both themes for actual counts, practice/free-paper actions and goal editing. Built app checks passed at 390 and 1440px in both themes, including refresh and mobile-navigation clearance, with no horizontal overflow or uncaught JavaScript errors. The restored desktop dark card was visually reviewed.

Browser checks use mocked sessions/API responses and synthetic activity. Release only to the staging-redesign preview; production is excluded.
