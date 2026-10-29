# Magazine discovery in Study Notes and Study Material

The standalone magazine banner above Study Material is replaced by published
magazines in the existing book carousel and overview. The public landing page
also places them in its existing Study Notes card grid. Titles, page counts,
sample limits and cover requests use the published catalogue; no issue slug or
availability is hardcoded into production UI data.

The cards distinguish online reading from handbook downloads. Magazine actions
open the existing referral-unlocked reader. Its original PDF remains private.
The six existing resources, their downloads and preview dialogs are preserved.
Up to three recent magazines are listed, with direct access to the full magazine
library. A published older issue requested by a deep link is also included.

Catalogue loading is deferred until the landing shelf approaches the viewport.
Study Material loads metadata independently and exposes a retry on failure.
A magazine deep link waits for its details instead of showing the wrong book;
choosing a different resource during loading is respected. Selection is keyed
by resource ID, and the active category tab scrolls horizontally into view.

Verification:

- 505 frontend tests passed; type check and magazine-enabled learner build pass.
- Full-app Chromium checks cover landing shelf → library card → sample reader
  at 360/390px mobile and 1440px desktop, with light and dark themes. They verify
  deferred catalogue loading, all six existing shelf cards, actual-cover CORS
  loading, correct deep links, no magazine PDF-download button, and no page
  errors or outer horizontal overflow. Final mobile/desktop checks also verify
  the selected magazine tab remains visible.
- Browser metadata/auth responses were fixtures, using the supplied booklet's
  local sample cover. Actual staging response headers independently confirm
  anonymous CORS access for the public sample cover. No real login, referral
  signup, publication, premium or payment operation was performed.
- Covers have an original lightweight SVG fallback. No dependencies were added.

The existing magazine feature flag controls requests and visibility. Changes
are prepared on staging-redesign for staging integration only. No backend or
database migration is required for this discovery update.
