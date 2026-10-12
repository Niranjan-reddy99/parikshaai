# Restore Study Material from main

Source: origin/main at 4f43452. Scope: staging-redesign and its Firebase redesign
preview; no merge, push or deployment to main/staging branches.

Restored the main StudyMaterialView's six categories: Biology, Physics,
Chemistry, PIB September 2026, Telangana SI PYQ analysis, and the unpublished
Telangana Movement handbook. Restored 25 sample images and five backend PDFs;
all 30 copied assets match their main Git blob hashes exactly. Existing covers
were already present. Material descriptions/content were not generated or rewritten.

Added Study Material (FREE) to desktop sidebar and mobile navigation drawer.
Added the /study-material route for signed-in and public browsing, deep-link
restoration, browser history and Android back behavior. Landing-page notes now
open the local library instead of sending preview users to production.

Sample previews use a native dialog with keyboard focus containment, Escape
close, an accessible close label and viewport bounds. The download label uses
that handbook's actual page count rather than always claiming 22 pages.

Restored main's authenticated download endpoint and fixed allowlist of local
PDFs in backend/routers/public.py. PDFs remain backend assets; they are not
placed in public Firebase storage. Unsigned users must sign in, and paid access
is not required. Unknown/unpublished IDs and missing files return 404.

Validation:
- TypeScript and student production build passed; all 362 frontend tests passed.
- Four new view tests cover public browsing/sign-in, sample pagination, unpublished
  material gating, and authenticated request headers plus unavailable backend UI.
- All 87 public-router backend tests passed with inert credentials, including
  byte-exact serving of all five PDFs, missing auth, unknown IDs and missing file.
- Chromium at 320, 390, 768, 1024 and 1440px: real App public deep link, both themes,
  six categories, sample image loading/pagination/Escape, sign-in prompt and no
  horizontal overflow. Screenshots reviewed on mobile and desktop.
- All 27 cover/sample paths referenced by the view exist locally.

Release limitation: the current live staging backend returns 404 for the new
route. The preview workflow publishes Firebase frontend only; it does not deploy
Render. Render deployment credentials/capabilities are unavailable here, and the
GitHub repository secret-list API is forbidden. This change prepares the endpoint
and PDF assets, but does not claim that live staging downloads work. Download 404s
now explain environment unavailability while sample pages remain usable.

Deployment: publish the frontend on the existing Firebase redesign channel.
Separately review/release the backend endpoint plus PDF assets to a staging Render
service with staging auth settings, then test a signed-in free user's PDF download.
Do not deploy production or silently substitute the production API for staging.
Rollback: revert this feature commit on staging-redesign and republish the preview;
if the backend is later released, restore its prior staging release. No migrations
or existing subscription/attempt/question data changes are needed.
