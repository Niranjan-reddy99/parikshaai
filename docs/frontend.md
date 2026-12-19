# Website and apps

Last checked: **14 Dec 2026** (commit `f1798ee`).

React 19, TypeScript, Vite, Tailwind. One code base serves the laptop website, the phone website
(installable as a PWA) and the Android app (Capacitor).

## Entry points

| Page | Entry file | Address |
|---|---|---|
| The app (every page below) | `index.html` → `src/main.tsx` → `src/App.tsx` | `parikshagpt.in/...` |
| Daily Sprint (standalone game) | `sprint/index.html` → `src/sprint/main.tsx` | `/sprint` |
| Admin app (local only) | `frontend/index.html` → `frontend/src/App.tsx` | `127.0.0.1:4001` |

`src/App.tsx` holds the shared state (signed-in user, selected exam, current page) and switches
between pages. It is not a router library: each page is a "view", and the address is `/<view>`
(see `buildViewPath` in `App.tsx`). Firebase Hosting sends every app address to `index.html`
(`firebase.json`, `rewrites`).

**Phone vs laptop.** On screens under 768 px, and always in the Android app, `App.tsx` loads the
`*.android.tsx` version of a page where one exists (`DashboardView`, `HomeView`, `CommissionView`,
`ExamDetailView`, `BrowseView`, `PremiumView`, `ProfileView`, `Navbar`). The test is `isMobileUI` in
`src/lib/platform.ts`. `AuthWelcome.android.tsx` is the phone-only sign-in welcome screen.

## Pages

Pages that work without signing in: Home (landing), Current Affairs, Study Material, Legal,
Test Series (list and test pages; registering and writing need sign-in) (`GUEST_VIEWS` in `App.tsx`). Every other page asks the student to sign in.

| View | Address | File | What the student does there |
|---|---|---|---|
| home | `/` (landing when signed out) / `/home` | `LandingPage.tsx`, `HomeView(.android).tsx` | start page |
| dashboard | `/dashboard` | `DashboardView(.android).tsx` | overview and progress |
| commission | `/commission/<board>` | `CommissionView(.android).tsx` | one exam board's exams |
| exam-detail | `/exam-detail/<board>/<exam>/<year>/<type>` | `ExamDetailView(.android).tsx` | one paper: practise or take a mock |
| practice | `/practice` | `PracticeView.tsx`, `views/practice/` | practise questions with answers and explanations |
| mock | `/mock` | `MockView.tsx`, `views/mock/` | timed mock test |
| results / results-review | `/results`, `/results-review` | `ResultsView.tsx`, `ResultsQuestionReviewPage.tsx` | score and answer review |
| report | `/report` | `ReportView.tsx` | AI paper analysis (not working; see Known gaps) |
| browse | `/browse` | `BrowseView(.android).tsx` | browse papers and topics |
| feed | `/feed` | `FeedView.tsx` | PYQ feed |
| pattern-practice | `/pattern-practice` | `PatternPracticeView.tsx` | SSC pattern books |
| current-affairs | `/current-affairs`, `/current-affairs/<date>` | `CurrentAffairsView.tsx`, `views/currentAffairs/` | daily current affairs (cards, MCQs, phone "shorts" reader) |
| study-material | `/study-material` | `StudyMaterialView.tsx` | study notes |
| bookmarks | `/bookmarks` | `BookmarksView.tsx` | saved questions |
| leaderboard | `/leaderboard` | `LeaderboardView.tsx` | rankings |
| badges | `/badges` | `BadgesView.tsx` | badges |
| profile | `/profile` | `ProfileView(.android).tsx`, `views/profile/` | name, avatar, settings, notifications |
| premium | `/premium` | `PremiumView(.android).tsx`, `views/premium/` | plans and payment |
| referral | `/referral` | `ReferralView.tsx` | invite friends |
| ai-copilot | `/ai-copilot` | `AICopilotView.tsx` | AI tutor (Premium) |
| battle | `/battle` | `BattleView.tsx` | quiz battle against ParikshaBot |
| study-hall | `/study-hall` | `StudyHallView.tsx` | focus timer |
| test-series | `/test-series`, `/test-series/<slug>` | `TestSeriesView.tsx`, `views/testSeries/`, `lib/testSeries.ts` | free ranked Sunday mocks for APPSC Group 1 and Group 2: tabs (series; Upcoming, Live now, Results, My tests), test page with register and countdown, full-screen exam (server deadline, autosave every minute and in the background, answers kept in phone storage, question palette, mark for review), result (rank, marks, percentile, topper/average, subject marks, weakest subject, review with filters and Telugu explanations, top-100 rank list, shareable rank card image, district rank). Registered students get a hall ticket (save as picture, share on WhatsApp/Telegram, add to calendar, turn on reminders). Desktop list has a side column with the next test countdown and links to previous papers; phones get a sticky Register bar. Promotion (`components/testSeries/TestSeriesPromo.tsx`, `lib/testSeriesImages.ts`): next-test card on the signed-in home, a top bar and "Free All-AP Mock Tests" section on the landing page plus "Free mocks" in its menu, a strip on Group 1/2 paper pages, a box on the static paper pages (`scripts/generate-paper-pages.ts`, hidden after the window closes), and poster pictures (square and story) from the owner screen. All hide when no test is scheduled. After results a paper can be written as unranked practice. Owner screen: Test Series tab in the admin app (`frontend/src/TestSeriesAdmin.tsx`) |
| sprint | `/sprint/play` | `src/sprint/` | Daily Sprint inside the app |
| legal | `/legal` | `LegalView.tsx` | terms and privacy |

`PatternBookIngestionView.tsx` and `PatternDebugView.tsx` are old owner tools; no page opens them.

## Shared state (`src/contexts/`)

| Context | Holds |
|---|---|
| `AuthContext.tsx` | the signed-in user (Supabase Google sign-in), Premium status, sign-out |
| `CatalogContext.tsx` | exam boards, exams and papers |
| `ExamContext.tsx` | the selected paper and its loaded questions (with a local cache) |
| `PracticeContext.tsx`, `MockContext.tsx` | the current practice set or mock test |

## Useful files in `src/lib/`

| File | What it does |
|---|---|
| `api.ts` | every call to the backend (adds the login token) |
| `adminApi.ts` | calls used by admin tools |
| `razorpay.ts`, `pricing.ts`, `playBilling.ts` | payments (website: Razorpay; Android: Google Play Billing) |
| `push.ts` | browser notification subscribe and unsubscribe |
| `posthog.ts` | analytics |
| `questionCache.ts`, `caCache.ts` | local caches of question pages and current affairs |
| `stats.ts`, `parikshaScore.ts` | progress numbers and the Pariksha Score |
| `daily.ts` | Daily 10 |
| `platform.ts` | phone / laptop / Android app detection |
| `seoRoutes.ts`, `seoContent.ts` | text for the static landing pages |
| `caSlug.ts`, `caCategories.ts`, `caExamLine.ts` | current-affairs story addresses, categories, and the "which exam paper" line on each card |
| `oauthReturn.ts` | returning from Google sign-in |
| `secureConsole.ts` | hides debug logs in production |

`src/supabase.ts` creates the Supabase client (sign-in only; data goes through the backend).
`src/firebase.ts` / `src/lib/firebaseConfig.ts` keep the legacy Firebase setup.

## Static pages written at build time

`npm run build` runs `vite build`, then three scripts that write plain HTML into `dist/` so Google
and AI search can read the content:

| Script | Writes |
|---|---|
| `scripts/generate-seo-pages.ts` | landing pages: `/pricing`, `/exams`, `/upsc-pyq`, `/appsc-pyq`, `/tspsc-pyq`, `/police-si-pyq`, `/contact`, ... and `sitemap.xml` |
| `scripts/generate-paper-pages.ts` | `/papers`, one page per paper (`/papers/<slug>`, 10 sample questions) and one hub per exam (`/papers/<exam>-previous-year-question-papers`, every paper of that exam), from `GET /meta/paper-pages`. Also adds them to `sitemap.xml` and `llms.txt`. Sample questions are tappable (right/wrong shown in the page; after 3 a nudge to practise). Every Practise button links to `/exam-detail?...&from=/papers/<slug>`; signed-out visitors get the sign-in box titled with that paper (`src/lib/paperIntent.ts` keeps the paper for 30 min) and land on it after Google sign-in; closing the box returns them to the paper page. The free/Premium line uses the `free` flag from the API |
| `scripts/generate-ca-pages.ts` | one page per current-affairs story (`/current-affairs/<date>/<story>`), month archives, `/current-affairs/archive`, `ca-latest.json` |

Exam hubs are defined in `scripts/paper-families.ts` (a name pattern per exam). A hub is written
only when its exam has two or more papers. Police SI papers use `/police-si-pyq` as their hub; that
page's paper list is kept by hand in `src/lib/policeSiPapers.ts`.

After each deploy, `scripts/indexnow.ts` sends the sitemap's URLs to IndexNow (Bing, Yandex and
others; Google does not use it). On the evening run it sends only the newest current-affairs pages.
The key file is `public/<key>.txt` (key in `scripts/indexnow-key.ts`; not a secret). The landing
page footer links the main exam hubs (`src/lib/footerHubs.ts`).

These static pages send PostHog page views (property `static_page`: `paper`, `exam-hub`,
`papers-index`, `ca-story`, ...) when the build has `VITE_POSTHOG_KEY`, so Google visits to them can
be followed into sign-up and payment.

Because current affairs publish at 6 PM IST, the website workflow also rebuilds once a day at
6:50 PM IST so the new story pages appear.

## Admin app (`frontend/`)

Runs only on the owner's laptop: `npm run dev:admin` (port 4001) with a local backend on port 8000.
Used to upload paper PDFs, follow extraction jobs, edit questions, publish papers and handle
student reports. It is never deployed.

## Android app

Capacitor wraps the built website (`capacitor.config.ts`, app id `in.parikshagpt.app`). Build and
release commands are in `package.json` (`android:*`). Payments in the app use Google Play Billing.
Testing notes: [android-testing.md](android-testing.md).

## Known gaps

- **`/report` does not work on the live site.** No button in the app leads to it, and its
  "Analyse" and chat buttons call `/api/generate-report` and `/api/chat`. Those addresses exist
  only in `server.ts`, the old Express server, which is not deployed. Either move the two calls
  to the backend or remove the page.
- **Owner screens in `src/` are not reachable.** `EditQuestionModal` is mounted in `App.tsx` but
  nothing opens it; `AdminFlagsModal`, `UploadPaperModal`, `AdminAuditPanel` (through
  `views/exam-detail/ExamDetailAuditSection.tsx`), `CostModal`, `DeleteExamModal`, `RenameModal`,
  `PatternBookIngestionView` and `PatternDebugView` are not used by any page. Owner work happens
  in the admin app (`frontend/`). These files can be removed or wired up; nothing live depends
  on them.
- **`server.ts`** (`npm run server`) is kept for local experiments only. Production does not run it.

## Running and testing

```bash
npm install
npm run dev          # http://localhost:4005, talks to VITE_API_URL
npm run lint         # TypeScript check
npm test             # Vitest (the same tests CI runs)
npm run build        # production build plus the static pages
```
