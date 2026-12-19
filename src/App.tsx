import { useState, useEffect, useRef, useMemo, lazy, Suspense, type ReactNode } from "react";
import { phCapture } from "./lib/posthog";
import { Capacitor } from "@capacitor/core";
import { API_BASE, apiFetch, readApiError, studentErrorMessage } from "./lib/api";
import { withTimeout, syncThemeColorMeta, matchesSubjectFilter } from "./lib/utils";
import {
  getAcceptedAnswers,
  getPrimaryAcceptedAnswer,
  isAcceptedAnswer,
  isDeletedQuestion,
} from "./lib/questionAnswers";
import { motion, AnimatePresence } from "motion/react";
import { AuthModal } from "./components/AuthModal";
import { EditQuestionModal } from "./components/admin/EditQuestionModal";
import { AuthProvider, useAuth } from "./contexts/AuthContext";
import { CatalogProvider, useCatalog } from "./contexts/CatalogContext";
import { ExamProvider, useExam } from "./contexts/ExamContext";
import { PracticeProvider, usePractice } from "./contexts/PracticeContext";
import { MockProvider, useMock } from "./contexts/MockContext";
import {
  LogIn,
  AlertCircle,
  RotateCcw,
  X,
  Menu,
  PanelLeftOpen,
} from "lucide-react";


import { ErrorBoundary } from "./components/ui/ErrorBoundary";
import { StableLoadingPanel } from "./components/skeletons/StableLoadingPanel";
import { ProgressPageSkeleton } from "./components/skeletons/ProgressPageSkeleton";
import { LeaderboardSkeleton } from "./components/skeletons/LeaderboardSkeleton";
import { Navbar } from "./components/Navbar";
import { Navbar as AndroidNavbar } from "./components/Navbar.android";
import { FirstRunFlow } from "./components/FirstRunFlow";
import { QuestionModal } from "./components/QuestionModal";
import { FlagQuestionModal } from "./components/FlagQuestionModal";
import { PremiumGateModal } from "./components/PremiumGateModal";
import { ReviewPrompt } from "./components/reviews/ReviewPrompt";
import { PostLoginOfferPopup } from "./components/PostLoginOfferPopup";
import { NotifyAsk } from "./components/NotifyAsk";
import { AITutorChatDrawer } from "./components/AITutorChatDrawer";
import { Sheet, SheetContent, SheetTitle } from "./components/ui/sheet";
import { ToastProvider, useToast } from "./components/Toast";
import { ComingSoonModal } from "./components/ComingSoonModal";
import { ExamGradingOverlay } from "./components/ExamGradingOverlay";
import { Spinner } from "./components/ui/Spinner";
import { PWAInstallBanner } from "./components/PWAInstallBanner";
import type { PracticeSessionKind } from "./views/practice/PracticeSessionSummary";
import { fetchDailyTen, readDailyInsight } from "./lib/daily";
import { isNativeRuntime, isMobileUI, isInstalledApp } from "./lib/platform";
import { runBack } from "./lib/backHandlers";

const PlatformNavbar = isMobileUI ? AndroidNavbar : Navbar;

// If a page file fails to download (usually a tab left open across a deploy),
// main.tsx reloads the page and Vite resolves the import with no module. Keep
// showing the loader until the reload happens instead of crashing the screen.
const waitForReload = (): Promise<never> => new Promise<never>(() => {});

const AICopilotView = lazy(() =>
  import("./views/AICopilotView").then((m) => (m ? { default: m.AICopilotView } : waitForReload()))
);

const DashboardView = lazy(() =>
  (isMobileUI ? import("./views/DashboardView.android") : import("./views/DashboardView"))
    .then((m) => (m ? { default: m.DashboardView } : waitForReload()))
);
const HomeView = lazy(() =>
  (isMobileUI ? import("./views/HomeView.android") : import("./views/HomeView"))
    .then((m) => (m ? { default: m.HomeView } : waitForReload()))
);
const CommissionView = lazy(() =>
  (isMobileUI ? import("./views/CommissionView.android") : import("./views/CommissionView"))
    .then((m) => (m ? { default: m.CommissionView } : waitForReload()))
);
const MockView = lazy(() =>
  import("./views/MockView").then((m) => (m ? { default: m.MockView } : waitForReload()))
);
const ResultsView = lazy(() =>
  import("./views/ResultsView").then((m) => (m ? { default: m.ResultsView } : waitForReload()))
);
const ResultsQuestionReviewPage = lazy(() =>
  import("./views/ResultsQuestionReviewPage").then((m) => (m ? { default: m.ResultsQuestionReviewPage } : waitForReload()))
);
const BrowseView = lazy(() =>
  (isMobileUI ? import("./views/BrowseView.android") : import("./views/BrowseView"))
    .then((m) => (m ? { default: m.BrowseView } : waitForReload()))
);
const LeaderboardView = lazy(() =>
  import("./views/LeaderboardView").then((m) => (m ? { default: m.LeaderboardView } : waitForReload()))
);
const LandingPage = lazy(() =>
  import("./views/LandingPage").then((m) => (m ? { default: m.LandingPage } : waitForReload()))
);
const AuthWelcomeAndroid = lazy(() =>
  import("./views/AuthWelcome.android").then((m) => (m ? { default: m.AuthWelcomeAndroid } : waitForReload()))
);
const FeedView = lazy(() =>
  import("./views/FeedView").then((m) => (m ? { default: m.FeedView } : waitForReload()))
);
const BadgesView = lazy(() =>
  import("./views/BadgesView").then((m) => (m ? { default: m.BadgesView } : waitForReload()))
);
const ExamDetailView = lazy(() =>
  (isMobileUI ? import("./views/ExamDetailView.android") : import("./views/ExamDetailView"))
    .then((m) => (m ? { default: m.ExamDetailView } : waitForReload()))
);
const PracticeView = lazy(() =>
  import("./views/PracticeView").then((m) => (m ? { default: m.PracticeView } : waitForReload()))
);
const ReportView = lazy(() =>
  import("./views/ReportView").then((m) => (m ? { default: m.ReportView } : waitForReload()))
);
const PatternPracticeView = lazy(() =>
  import("./views/PatternPracticeView").then((m) => (m ? { default: m.PatternPracticeView } : waitForReload()))
);
const ProfileView = lazy(() =>
  (isMobileUI ? import("./views/ProfileView.android") : import("./views/ProfileView"))
    .then((m) => (m ? { default: m.ProfileView } : waitForReload()))
);
const BookmarksView = lazy(() =>
  import("./views/BookmarksView").then((m) => (m ? { default: m.BookmarksView } : waitForReload()))
);
const ReferralView = lazy(() =>
  import("./views/ReferralView").then((m) => (m ? { default: m.ReferralView } : waitForReload()))
);
const LegalView = lazy(() =>
  import("./views/LegalView").then((m) => (m ? { default: m.LegalView } : waitForReload()))
);
const BattleView = lazy(() =>
  import("./views/BattleView").then((m) => (m ? { default: m.BattleView } : waitForReload()))
);
const SprintApp = lazy(() =>
  import("./sprint/SprintApp").then((m) => (m ? { default: m.SprintApp } : waitForReload()))
);
const StudyHallView = lazy(() =>
  import("./views/StudyHallView").then((m) => (m ? { default: m.StudyHallView } : waitForReload()))
);
const CurrentAffairsView = lazy(() =>
  import("./views/CurrentAffairsView").then((m) => (m ? { default: m.CurrentAffairsView } : waitForReload()))
);
const StudyMaterialView = lazy(() =>
  import("./views/StudyMaterialView").then((m) => (m ? { default: m.StudyMaterialView } : waitForReload()))
);
const PremiumView = lazy(() =>
  (isMobileUI ? import("./views/PremiumView.android") : import("./views/PremiumView"))
    .then((m) => (m ? { default: m.PremiumView } : waitForReload()))
);

import {
  FREE_BOOKMARK_LIMIT,
  loadBookmarkMap,
  toggleBookmark,
  toggleBookmarkWithLimit,
  removeBookmark,
  clearBookmarks,
} from "./lib/bookmarks";
import { parseExamName } from "./lib/examUtils";
import {
  BLOCKED_EXPLANATION,
  UNAVAILABLE_EXPLANATION,
  DELETED_QUESTION_NOTE,
  MULTIPLE_ANSWERS_NOTE,
} from "./views/practice/practiceUtils";
import {
  canonicalConceptFamily,
  canonicalSubjectFamily,
  cleanBucketLabel,
  normalizeLooseLabel,
} from "./lib/topicTaxonomy";
import {
  getStats,
  updateStats,
  type UserStats,
} from "./lib/stats";
import { C } from "./lib/tokens";
import {
  getCachedExamManifest,
  getCachedExamOutline,
  getCachedFirstPage,
  setCachedFirstPage,
  invalidateCachedExam,
  getCachedTopicPage,
  setCachedTopicPage,
  setCachedExamManifest,
  setCachedExamOutline,
} from "./lib/questionCache";
import { Avatar } from "./components/avatar/Avatar";
import { CurrentAffairsHomeCard, type CaStatus } from "./components/CurrentAffairsHomeCard";
import { CaNotify } from "./views/currentAffairs/CaNotify";
import { PublicPageBar } from "./components/PublicPageBar";
import {
  clearPaperIntent, clearTopicIntent, paperTitle, parseExamDetailPath, parseTopicPath, peekPaperIntent, peekTopicIntent,
  rememberPaperIntent, rememberTopicIntent, takePaperIntent, takeTopicIntent, type PaperIntent, type TopicIntent,
} from "./lib/paperIntent";
import { prefetchCaEdition, readCachedCaStatus, showCaLink, writeCachedCaStatus } from "./lib/caCache";
import {
  type ExamOutline,
  type ExamPaperManifest,
  type Question,
  type View,
  type ExamSession,
  type WeightageItem,
  type PaginatedQuestionsResponse,
  type ReportData,
  type CommissionMap,
  type FreeTopicSample,
} from "./types/index";

const PUBLIC_LANDING_PATHS = new Set([
  "/",
  "/pricing",
  "/exams",
  "/upsc-pyq",
  "/appsc-pyq",
  "/tspsc-pyq",
  "/police-si-pyq",
  "/contact",
  "/legal",
  "/study-material",
]);

// First-run flow (exam picker + quick test). Marked done when the student starts the
// quick test or chooses to explore; shown only to students who have not answered yet.
const FIRST_RUN_KEY = (uid: string) => `pyq_firstrun_v1_${uid}`;
/** Pages a signed-out visitor can open; every other page needs an account. */
const GUEST_VIEWS = new Set<View>(["home", "current-affairs", "study-material", "legal"]);


export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <CatalogProvider>
          <ExamProvider>
            <PracticeProvider>
              <MockProvider>
                <AppContent />
              </MockProvider>
            </PracticeProvider>
          </ExamProvider>
        </CatalogProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}

function ViewLoadingFallback({
  label = "Loading view...",
  skeleton,
}: {
  label?: string;
  skeleton?: ReactNode;
}) {
  if (skeleton) {
    return <div style={{ padding: "0 16px" }}>{skeleton}</div>;
  }

  return (
    <div
      style={{
        minHeight: 420,
        padding: "28px 16px",
      }}
    >
      <StableLoadingPanel
        title={label}
        subtitle="Preparing your workspace."
        rows={5}
        minHeight={360}
      />
    </div>
  );
}

function LeaveExamModal({
  onStay,
  onLeave,
}: {
  onStay: () => void;
  onLeave: () => void;
}) {
  return (
    <div
      className="app-modal-backdrop"
      onClick={onStay}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 1100,
        background: "rgba(15, 23, 42, 0.48)",
        backdropFilter: "blur(8px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 20,
      }}
    >
      <div
        className="app-modal-panel"
        onClick={(event) => event.stopPropagation()}
        style={{
          width: "min(420px, 100%)",
          borderRadius: 18,
          border: "1px solid var(--border)",
          background: "var(--bg)",
          boxShadow: "0 24px 70px rgba(15, 23, 42, 0.22)",
          padding: "26px 26px 22px",
        }}
      >
        <div
          style={{
            width: 44,
            height: 44,
            borderRadius: 14,
            display: "grid",
            placeItems: "center",
            background: "rgba(239, 68, 68, 0.1)",
            color: "#dc2626",
            marginBottom: 16,
          }}
        >
          <AlertCircle size={22} />
        </div>
        <h3 style={{ margin: 0, color: "var(--text)", fontSize: 20, fontWeight: 850 }}>
          Leave exam?
        </h3>
        <p
          style={{
            margin: "8px 0 22px",
            color: "var(--text-sec)",
            fontSize: 14,
            lineHeight: 1.55,
          }}
        >
          Your current exam progress has not been submitted yet. Stay on this page to finish, or leave and lose this attempt.
        </p>
        <div style={{ display: "flex", gap: 10 }}>
          <button
            className="app-button"
            onClick={onStay}
            style={{
              flex: 1,
              minHeight: 44,
              borderRadius: 12,
              border: "1px solid var(--border)",
              background: "var(--bg-alt)",
              color: "var(--text)",
              fontWeight: 750,
            }}
          >
            Stay
          </button>
          <button
            className="app-button"
            onClick={onLeave}
            style={{
              flex: 1,
              minHeight: 44,
              borderRadius: 12,
              border: "1px solid rgba(220, 38, 38, 0.22)",
              background: "rgba(239, 68, 68, 0.1)",
              color: "#dc2626",
              fontWeight: 800,
            }}
          >
            Leave
          </button>
        </div>
      </div>
    </div>
  );
}

function AppBootFallback() {
  return (
    <div className="app-boot-screen" aria-live="polite" aria-busy="true">
      <div className="app-boot-content">
        <div className="app-boot-logo-wrapper">
          <img src="/pwa-192x192.png" alt="ParikshaGPT" className="app-boot-logo" />
          <div className="app-loader-mark app-loader-mark-lg" aria-hidden="true">
            <span />
          </div>
        </div>
        <div className="app-boot-title">
          Pariksha<span>GPT</span>
        </div>
        <div className="app-boot-progress-bar" aria-hidden="true">
          <div className="app-boot-progress-line" />
        </div>
        <div className="app-boot-subtitle">Preparing your exam workspace...</div>
      </div>
    </div>
  );
}

function AppNavIcon({ name }: { name: "explore" | "bank" | "feed" | "battle" | "progress" | "saved" }) {
  const icons: Record<string, React.ReactNode> = {
    battle: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M14.5 17.5 3 6V3h3l11.5 11.5" />
        <path d="m13 19 6-6" />
        <path d="m16 16 4 4" />
        <path d="m19 21 2-2" />
        <path d="M14.5 6.5 18 3h3v3l-3.5 3.5" />
        <path d="m5 14 4 4" />
        <path d="m7 17-3 3" />
        <path d="m3 19 2 2" />
      </svg>
    ),
    explore: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 3 4 7v6c0 5 3.4 7.8 8 8 4.6-.2 8-3 8-8V7l-8-4Z" />
        <path d="m9 12 2 2 4-4" />
      </svg>
    ),
    bank: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 6h18" />
        <path d="M7 6v12" />
        <path d="M17 6v12" />
        <path d="M4 18h16" />
        <path d="M12 10h.01" />
      </svg>
    ),
    feed: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 11a9 9 0 0 1 9 9" />
        <path d="M4 4a16 16 0 0 1 16 16" />
        <circle cx="5" cy="19" r="1" />
      </svg>
    ),
    progress: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 3v18h18" />
        <path d="m7 14 4-4 4 3 6-6" />
      </svg>
    ),
    saved: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z" />
      </svg>
    ),
  };

  return <>{icons[name]}</>;
}

function AppContent() {
  const { showToast } = useToast();
  const [bookmarkMap, setBookmarkMap] = useState<Record<string, Question>>({});
  const bookmarkIdsRef = useRef<Set<string>>(new Set());
  const [isMobileLayout, setIsMobileLayout] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth < 1024 : false
  );
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  // The home page "turn on notifications" popup: shown this visit (other popups wait), and open now.
  const [notifyAskShown, setNotifyAskShown] = useState(false);
  const [notifyAskOpen, setNotifyAskOpen] = useState(false);
  const mobileMenuButtonRef = useRef<HTMLButtonElement>(null);
  const [desktopSidebarHidden, setDesktopSidebarHidden] = useState(() => {
    try {
      return localStorage.getItem("app-sidebar-hidden") === "true";
    } catch {
      return false;
    }
  });
  const [showComingSoon, setShowComingSoon] = useState(false);

  // ── Theme State ──────────────────────────────────────────────────────────────
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      return (localStorage.getItem('app-theme') || localStorage.getItem('lp-theme') || 'light') as 'light' | 'dark';
    } catch {
      return 'light';
    }
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    syncThemeColorMeta(theme);
    try {
      localStorage.setItem('app-theme', theme);
      localStorage.setItem('lp-theme', theme);
    } catch {
      // ignore
    }
  }, [theme]);

  const toggleTheme = () => {
    setTheme(prev => prev === 'light' ? 'dark' : 'light');
  };

  const toggleDesktopSidebar = () => {
    setDesktopSidebarHidden(prev => {
      const next = !prev;
      try {
        localStorage.setItem("app-sidebar-hidden", String(next));
      } catch {
        // ignore storage failures
      }
      return next;
    });
  };

  // ── Auth (from context) ──────────────────────────────────────────────────────
  const {
    user, authLoading, isPremium: realIsPremium, subscriptionLoaded,
    showPremiumModal, setShowPremiumModal,
    showAuthModal, setShowAuthModal,
    handleLogin, handleGoogleSignIn, handleDevLogin, handleLogout,
    getApiToken,
  } = useAuth();

  const localPremiumOverride =
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') &&
    localStorage.getItem('pariksha_force_premium') === '1';
  const isPremium = realIsPremium || localPremiumOverride;
  const hasPremiumAccess = realIsPremium;
  const [premiumModalPlan, setPremiumModalPlan] = useState<import('./lib/pricing').PremiumPlanKey>('yearly');

  // ── Daily current affairs: is there an edition to show? ─────────────────────
  // Students see it once the owner switches it live; the owner (admin email)
  // also sees editions that are built but not yet published.
  // The last known status shows the home card and the menu link at once. Until
  // the first answer arrives the link shows (undefined = not known yet), and a
  // failed or slow check keeps the last good answer, so the link never vanishes
  // because of one bad request. Only the server's own answer can hide it.
  // Once the fresh status says an edition exists, the edition and the page code
  // load in the background so opening Current Affairs is instant.
  const [caStatus, setCaStatus] = useState<CaStatus | null | undefined>(undefined);
  useEffect(() => {
    if (!user) { setCaStatus(null); return; }
    const uid = user.uid;
    setCaStatus(readCachedCaStatus<CaStatus>(uid) ?? undefined);
    let cancelled = false;
    let idle: number | undefined;
    apiFetch(`${API_BASE}/ca/status`)
      .then(res => (res.ok ? res.json() : null))
      .then((data: CaStatus | null) => {
        if (cancelled || !data || typeof data !== 'object') return; // failed check: keep what we had
        setCaStatus(data);
        writeCachedCaStatus(uid, data);
        if (data.latest) idle = window.setTimeout(() => prefetchCaEdition(true), 1500);
      })
      .catch(() => { /* optional feature: keep the last known status */ });
    return () => {
      cancelled = true;
      if (idle !== undefined) window.clearTimeout(idle);
    };
  }, [user?.uid]);
  const showCurrentAffairs = showCaLink(caStatus);

  // ── Catalog (from context) ────────────────────────────────────────────────────
  const { catalogSummary, commissionCatalogs, loadingCommissions, feedSummary, dataLoading, feedLoading, globalError, setGlobalError, fetchData, fetchFeedData, loadCommissionCatalog } = useCatalog();

  // ── Exam (from context) ───────────────────────────────────────────────────────
  const {
    selectedExamName, setSelectedExamName,
    selectedYear, setSelectedYear,
    selectedPaperId, setSelectedPaperId,
    selectedShiftLabel, setSelectedShiftLabel,
    examCache, examOutlineCache, examOutlineLoading, examPageState, examPaperManifestCache,
    examLoading, examPaperLoading,
    buildQuestionSetKey, mapQuestion, getExamPageEntry,
    loadExamPapers, resolvePaperSelector, loadExamOutline,
    fetchExamChunk, loadExamQuestions, loadMoreExamQuestions, loadAllExamQuestions,
    requestExamPage, requestTopicPracticePage,
  } = useExam();

  // ── Practice (from context) ───────────────────────────────────────────────────
  const {
    practiceQueue, setPracticeQueue,
    practiceIndex, setPracticeIndex,
    practiceAnswered, setPracticeAnswered,
    practiceSelectedOption, setPracticeSelectedOption,
    practiceAnswerLoading, setPracticeAnswerLoading,
    practiceExplanationLoading, setPracticeExplanationLoading,
    practiceSubject, setPracticeSubject,
    practiceTopic, setPracticeTopic,
    practicePaperId, setPracticePaperId,
    practiceShiftLabel, setPracticeShiftLabel,
    practiceHasMore, setPracticeHasMore,
    practiceNextCursor, setPracticeNextCursor,
    practiceLoadMoreError, setPracticeLoadMoreError,
    practiceBatchLoading, setPracticeBatchLoading,
    practiceSessionAnswers, setPracticeSessionAnswers,
    practiceBackView, setPracticeBackView,
    practiceInitLoading, setPracticeInitLoading,
    practiceInitMessage, setPracticeInitMessage,
    practiceLoadProgress, setPracticeLoadProgress,
    practiceStartRef, prefetchSessionRef, mockPrefetchSessionRef,
    practiceQueueRef, explanationCacheRef, practiceIndexRef,
    isRenderableExplanation, getSafePracticeBackView, currentPracticeQ,
    updatePracticeQuestion, fetchBatchExplanations, warmQuestionExplanations,
    prefetchExplanations, fetchExplanationForQuestion, fetchFreshExplanationAfterAnswer,
    nextPracticeQuestion, prevPracticeQuestion, jumpToPracticeQuestion,
    loadMorePracticeQuestions, fetchQuestionAnswerMeta,
  } = usePractice();

  // ── Mock Exam (from context) ──────────────────────────────────────────────────
  const {
    examSession, setExamSession,
    examTimer, setExamTimer,
    mockBatchLoading,
    mockLoadMoreError,
    updateExamSessionQuestion,
    loadMoreMockQuestions,
    loadMoreResultQuestions,
  } = useMock();

  // ── Admin ────────────────────────────────────────────────────────────────────
  const [editQuestion, setEditQuestion] = useState<Question | null>(null);

  // ── Onboarding ───────────────────────────────────────────────────────────────
  const [showOnboarding, setShowOnboarding] = useState(false);
  // Bumped to remount the home screen after the first-run flow saves an exam choice,
  // because both home screens read the chosen exam once when they mount.
  const [homeRefreshKey, setHomeRefreshKey] = useState(0);
  // What kind of practice session is running, and for which exam board, so the
  // end-of-session summary can word itself and offer "practise more" correctly.
  const [practiceSessionMeta, setPracticeSessionMeta] = useState<{ kind: PracticeSessionKind; commission: string | null }>(
    { kind: "standard", commission: null },
  );
  // Set while a free student practises the free questions of one topic.
  const [practiceFreeSample, setPracticeFreeSample] = useState<FreeTopicSample | null>(null);

  const [currentAttemptId, setCurrentAttemptId] = useState("");
  useEffect(() => {
    if (currentPracticeQ?.id) {
      setCurrentAttemptId(crypto.randomUUID());
    }
  }, [currentPracticeQ?.id]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const media = window.matchMedia("(max-width: 1023px)");
    const sync = (matches: boolean) => setIsMobileLayout(matches);
    sync(media.matches);
    const listener = (event: MediaQueryListEvent) => sync(event.matches);
    media.addEventListener("change", listener);
    return () => media.removeEventListener("change", listener);
  }, []);

  useEffect(() => {
    if (!isMobileLayout) setMobileNavOpen(false);
  }, [isMobileLayout]);

  // ── User Stats (localStorage) ────────────────────────────────────────────────
  const [userStats, setUserStats] = useState<UserStats>(() =>
    getStats("")
  );
  const serverStatsFetchKeyRef = useRef<string | null>(null);

  // Open upgrade modal if user clicked a pricing CTA on the landing page before logging in.
  // Wait until we know the plan: a student who already has Premium must not be asked to pay.
  useEffect(() => {
    if (!user || !subscriptionLoaded) return;
    if (sessionStorage.getItem('pendingUpgrade') !== '1') return;
    sessionStorage.removeItem('pendingUpgrade');
    if (realIsPremium) {
      showToast("You already have Premium. Every paper is open.");
      return;
    }
    setShowPremiumModal(true);
    phCapture('premium_modal_shown', { trigger: 'pending_upgrade' });
  }, [user, subscriptionLoaded, realIsPremium, setShowPremiumModal, showToast]);

  // Never leave the plan popup open for a student who already has Premium. The popup stays
  // open only when it was opened by a free student (so the receipt after paying still shows).
  const premiumModalOpenedByFreeUserRef = useRef(false);
  useEffect(() => {
    if (!showPremiumModal) { premiumModalOpenedByFreeUserRef.current = false; return; }
    if (!subscriptionLoaded) return;
    if (!realIsPremium) { premiumModalOpenedByFreeUserRef.current = true; return; }
    if (!premiumModalOpenedByFreeUserRef.current) {
      setShowPremiumModal(false);
      showToast("You already have Premium. Every paper is open.");
    }
  }, [showPremiumModal, subscriptionLoaded, realIsPremium, setShowPremiumModal, showToast]);

  // Reload stats + bookmarks when user changes; show onboarding for new users
  useEffect(() => {
    if (!user) {
      setUserStats(getStats(""));
      setBookmarkMap({});
      bookmarkIdsRef.current = new Set();
      return;
    }

    // Load bookmarks (was previously in onAuthStateChanged)
    const map = loadBookmarkMap(user.uid);
    setBookmarkMap(map);
    bookmarkIdsRef.current = new Set(Object.keys(map));

    const localStats = getStats(user.uid);
    setUserStats(localStats);
    let firstRunDone = false;
    try { firstRunDone = Boolean(localStorage.getItem(FIRST_RUN_KEY(user.uid))); } catch { /* storage blocked */ }
    // Students who already practise never see it; new students see it until they
    // either start the quick test or choose to explore on their own. A student who
    // signed in to practise one paper (from a public paper page) already chose: they
    // go straight to that paper (the effect after the history router opens it).
    if (peekPaperIntent() || peekTopicIntent()) {
      try { localStorage.setItem(FIRST_RUN_KEY(user.uid), "paper"); } catch { /* storage blocked */ }
      return;
    }
    if (!firstRunDone && (localStats.totalAnswered || 0) === 0) {
      setShowOnboarding(true);
    }

  }, [user?.uid]);

  // ── Navigation ──────────────────────────────────────────────────────────────
  const examNavigationBypassRef = useRef(false);
  const [pendingExamNavigation, setPendingExamNavigation] = useState<View | null>(null);
  const [examSubmitting, setExamSubmitting] = useState(false);
  const buildViewPath = (
    v: View, comm: string, examName: string, year: number, examType: string
  ): string => {
    if (v === "home") return "/";
    // /sprint itself is the public Sprint page; inside the app it lives one level down.
    if (v === "sprint") return "/sprint/play";
    if (v === "commission" && comm)
      return `/commission/${encodeURIComponent(comm)}`;
    if (v === "exam-detail" && comm && examName && year)
      return `/exam-detail/${encodeURIComponent(comm)}/${encodeURIComponent(examName)}/${year}/${encodeURIComponent(examType)}`;
    return `/${v}`;
  };

  const [view, setRawView] = useState<View>("home");
  /** The paper a signed-out visitor asked to practise, while sign-in is open for it. */
  const [paperSignIn, setPaperSignIn] = useState<PaperIntent | null>(null);
  /** The topic a signed-out visitor asked to practise (from a public topic page), while sign-in is open for it. */
  const [topicSignIn, setTopicSignIn] = useState<TopicIntent | null>(null);
  /**
   * A free student who came from a public topic page already had that topic's free
   * questions there, so the Premium popup is shown for that topic (not the app's
   * 5-question free sample).
   */
  const [premiumTopicOffer, setPremiumTopicOffer] = useState<TopicIntent | null>(null);
  /** Closing sign-in that was opened for one paper takes the visitor back to the page they came from. */
  const closeAuthModal = () => {
    setShowAuthModal(false);
    const askedTopic = topicSignIn;
    if (askedTopic) {
      setTopicSignIn(null);
      clearTopicIntent();
      phCapture("topic_signin_closed", { subject: askedTopic.subject, topic: askedTopic.topic, from: askedTopic.from });
      if (askedTopic.from) window.location.assign(askedTopic.from);
      return;
    }
    const asked = paperSignIn;
    if (!asked) return;
    setPaperSignIn(null);
    clearPaperIntent();
    phCapture("paper_signin_closed", { exam_name: asked.examName, exam_year: asked.year, from: asked.from });
    if (asked.from) window.location.assign(asked.from);
  };
  const setView = (v: View | ((prev: View) => View)) => {
    const target = typeof v === 'function' ? v(view) : v;
    if (
      view === "mock" &&
      examSession &&
      !examSession.isFinished &&
      target !== "mock" &&
      !examNavigationBypassRef.current
    ) {
      setPendingExamNavigation(target);
      const currentPath = buildViewPath(view, selectedCommission, selectedExamName, selectedYear, selectedExamType);
      if (window.location.pathname !== currentPath) {
        window.history.pushState({ view }, "", currentPath);
        historyPushCountRef.current += 1;
      }
      return;
    }
    setRawView(target);
  };
  const stayInExam = () => setPendingExamNavigation(null);
  const leaveExam = () => {
    if (!pendingExamNavigation) return;
    const target = pendingExamNavigation;
    setPendingExamNavigation(null);
    examNavigationBypassRef.current = true;
    setView(target);
    examNavigationBypassRef.current = false;
  };

  useEffect(() => {
    if (!user || !["dashboard", "profile"].includes(view)) return;

    const localStats = getStats(user.uid);
    const requestKey = `${user.uid}:${localStats.totalAnswered}:${localStats.recentAttempts?.length || 0}`;
    if (serverStatsFetchKeyRef.current === requestKey) return;
    serverStatsFetchKeyRef.current = requestKey;

    let cancelled = false;
    (async () => {
      try {
        const token = await Promise.race([
          user.getIdToken(false),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error("token timeout")), 8000)
          ),
        ]);
        const ac = new AbortController();
        const timeout = setTimeout(() => ac.abort(), 10000);
        try {
          const res = await fetch(`${API_BASE}/user/stats`, {
            headers: { Authorization: `Bearer ${token}` },
            signal: ac.signal,
          });
          if (!res.ok) return;
          const serverStats = await res.json();
          if (cancelled) return;

          const serverHasMoreData = serverStats.totalAnswered > localStats.totalAnswered;
          const serverHasMoreHistory = (serverStats.recentAttempts?.length || 0) > (localStats.recentAttempts?.length || 0);

          if (serverHasMoreData || serverHasMoreHistory) {
            const merged = { ...localStats, ...serverStats };
            setUserStats(merged);
            try { localStorage.setItem(`pyq_stats_${user.uid}`, JSON.stringify(merged)); } catch { }
          }
        } finally {
          clearTimeout(timeout);
        }
      } catch {
        // Progress can still render from local stats.
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [user, view]);

  const [feedInitialSubject, setFeedInitialSubject] = useState('All');
  const [selectedCommission, setSelectedCommission] = useState("");
  const [selectedExamType, setSelectedExamType] = useState("");

  useEffect(() => {
    if (selectedCommission) {
      void loadCommissionCatalog(selectedCommission);
    }
    // loadCommissionCatalog is intentionally omitted from deps.
    // It is a useCallback that rebuilds whenever commissionCatalogs changes,
    // which would re-fire this effect after every successful load — creating a
    // self-triggering loop. selectedCommission is the only meaningful dependency.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedCommission]);

  // Eagerly load all commission catalogs once the summary is available.
  // Without this, commissionMap stays empty until the user navigates to a commission,
  // causing the home screen chips and papers list to show nothing on first load.
  const eagerLoadedRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    const commissions = catalogSummary?.commissions ?? [];
    commissions.forEach(({ commission }) => {
      if (!commission || eagerLoadedRef.current.has(commission)) return;
      eagerLoadedRef.current.add(commission);
      void loadCommissionCatalog(commission);
    });
    // loadCommissionCatalog omitted — rebuilds when commissionCatalogs changes;
    // eagerLoadedRef guards against re-entry so the loop never forms.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalogSummary]);

  useEffect(() => {
    setMobileNavOpen(false);
  }, [view]);

  // Tracks how many pushState calls this session has made, so a sign-out (or
  // any other "return to launch state" moment) can unwind exactly that many
  // steps via history.go() instead of leaving a deep stack of pre-logout
  // screens behind — without this, the back button silently pops through
  // that leftover stack one invisible screen at a time (render always shows
  // the same signed-out screen regardless of `view`), so it looks like the
  // back button does nothing until every old entry is finally exhausted.
  const historyPushCountRef = useRef(0);
  // While true, handlePopState treats the next popstate event as the
  // completion of a programmatic history.go(-N) unwind rather than real user
  // navigation. Confirmed empirically (Chromium): a multi-step go(-N) fires
  // exactly ONE popstate for the whole jump, already landed at the target
  // path — not N events, one per step — so "first popstate received" is the
  // correct completion signal, not a countdown.
  const suppressPopstateRef = useRef(false);

  const nativeBackStateRef = useRef({
    view,
    mobileNavOpen,
    showAuthModal,
    showPremiumModal,
    showComingSoon,
    showOnboarding,
    practiceBackView,
  });

  useEffect(() => {
    nativeBackStateRef.current = {
      view,
      mobileNavOpen,
      showAuthModal,
      showPremiumModal,
      showComingSoon,
      showOnboarding,
      practiceBackView,
    };
  }, [
    view,
    mobileNavOpen,
    showAuthModal,
    showPremiumModal,
    showComingSoon,
    showOnboarding,
    practiceBackView,
  ]);

  useEffect(() => {
    if (!isNativeRuntime) return;

    let cancelled = false;
    let listenerHandle: { remove: () => Promise<void> } | undefined;

    const routeBack = (currentView: View): View | null => {
      if (currentView === "practice") {
        const target = nativeBackStateRef.current.practiceBackView;
        return target !== "practice" && target !== "mock" ? target : "exam-detail";
      }
      if (currentView === "results" || currentView === "report") return "exam-detail";
      if (currentView === "exam-detail") return "commission";
      if (
        currentView === "commission" ||
        currentView === "browse" ||
        currentView === "dashboard" ||
        currentView === "feed" ||
        currentView === "bookmarks" ||
        currentView === "badges" ||
        currentView === "leaderboard" ||
        currentView === "profile" ||
        currentView === "pattern-practice" ||
        currentView === "referral" ||
        currentView === "premium" ||
        currentView === "legal"
      ) {
        return "home";
      }
      return null;
    };

    void import("@capacitor/app").then(({ App: NativeApp }) => {
      if (cancelled) return;
      void NativeApp.addListener("backButton", () => {
        const state = nativeBackStateRef.current;

        if (state.showAuthModal) {
          setShowAuthModal(false);
          return;
        }
        if (state.showPremiumModal) {
          setShowPremiumModal(false);
          return;
        }
        if (state.showComingSoon) {
          setShowComingSoon(false);
          return;
        }
        if (state.showOnboarding) {
          setShowOnboarding(false);
          return;
        }
        // A full-screen layer of the page (e.g. the Current Affairs swipe reader).
        if (runBack()) return;
        if (state.mobileNavOpen) {
          setMobileNavOpen(false);
          return;
        }
        if (state.view === "mock") {
          showToast("Submit the exam when you are ready.");
          return;
        }

        const target = routeBack(state.view);
        if (target) {
          setRawView(target);
          return;
        }

        void NativeApp.minimizeApp();
      }).then((handle) => {
        if (cancelled) {
          void handle.remove();
          return;
        }
        listenerHandle = handle;
      });
    });

    return () => {
      cancelled = true;
      if (listenerHandle) void listenerHandle.remove();
    };
  }, [setShowAuthModal, setShowPremiumModal, showToast]);

  // ── History Router ───────────────────────────────────────────────────────────
  const prevViewRef = useRef<View>(view);

  // Sync URL on view / param changes.
  // While unauthenticated on "home", keep URL as "/" (the clean landing page URL).
  // When user logs in, this effect re-runs (user is in deps) and transitions to /home.
  useEffect(() => {
    // Until sign-in is known, leave the address alone: a signed-in student who
    // refreshes /battle (or any page) must land back on that page, not on Home.
    if (!user && authLoading) return;
    if (!user && view !== "home" && !GUEST_VIEWS.has(view)) {
      // Signed out on a page that needs an account: show the landing page at "/".
      // A paper's page (usually from "Practise" on a public paper page) is kept, and
      // the visitor is asked to sign in for that paper instead of being left on Home.
      const wanted = view === "exam-detail"
        ? parseExamDetailPath(window.location.pathname, window.location.search)
        : null;
      if (wanted) {
        rememberPaperIntent(wanted);
        setPaperSignIn({ ...wanted, at: Date.now() });
        setShowAuthModal(true);
        phCapture("paper_signin_prompted", { exam_name: wanted.examName, exam_year: wanted.year, from: wanted.from });
      }
      setRawView("home");
      return;
    }
    if (!user && view === "home") {
      // /current-affairs is readable without signing in, so its address stays.
      if (!PUBLIC_LANDING_PATHS.has(window.location.pathname) && !window.location.pathname.startsWith("/current-affairs")) {
        window.history.replaceState({ view }, "", "/");
      }
      return;
    }
    const path = buildViewPath(view, selectedCommission, selectedExamName, selectedYear, selectedExamType);
    const current = window.location.pathname;
    if (current === path) { prevViewRef.current = view; return; }
    const viewChanged = prevViewRef.current !== view;
    prevViewRef.current = view;
    if (viewChanged) {
      window.history.pushState({ view }, "", path);
      historyPushCountRef.current += 1;
    } else {
      window.history.replaceState({ view }, "", path);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, selectedCommission, selectedExamName, selectedYear, selectedExamType, user, authLoading]);

  // /sprint/play is Sprint inside the app. A signed-out visitor who opens that
  // address gets the public Sprint page at /sprint instead. (The address is read
  // at launch, because the landing page rewrites it to "/" for signed-out users.)
  const launchedOnInAppSprintRef = useRef(window.location.pathname.startsWith("/sprint/"));
  useEffect(() => {
    if (authLoading) return;
    if (user) { launchedOnInAppSprintRef.current = false; return; }
    if (launchedOnInAppSprintRef.current) window.location.replace("/sprint");
  }, [authLoading, user]);

  // Restore view on browser back/forward
  useEffect(() => {
    const SIMPLE_VIEWS = new Set([
      "home", "browse", "dashboard", "feed", "bookmarks",
      "badges", "leaderboard", "profile", "pattern-practice", "referral",
      "premium", "legal", "study-material", "battle", "study-hall", "current-affairs", "sprint",
    ]);
    const restoreFromPath = (pathname: string) => {
      const parts = pathname.replace(/^\//, "").split("/").map(s => {
        try { return decodeURIComponent(s); } catch { return s; }
      });
      const vName = parts[0] || "home";
      if (vName === "commission" && parts[1]) {
        setSelectedCommission(parts[1]);
        setView("commission");
      } else if (vName === "exam-detail" && parts[1] && parts[2] && parts[3]) {
        setSelectedCommission(parts[1]);
        setSelectedExamName(parts[2]);
        setSelectedYear(parseInt(parts[3]) || 0);
        if (parts[4]) setSelectedExamType(parts[4]);
        setView("exam-detail");
      } else if (SIMPLE_VIEWS.has(vName)) {
        setView(vName as View);
      } else {
        setView("home");
      }
    };
    const handlePopState = () => {
      if (suppressPopstateRef.current) {
        suppressPopstateRef.current = false;
        setRawView("home");
        window.history.replaceState({ view: "home" }, "", "/");
        return;
      }
      restoreFromPath(window.location.pathname);
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // On sign-out, collapse whatever history this session pushed back to the
  // original launch entry, instead of leaving it behind for the back button
  // to silently pop through one invisible screen at a time (see
  // historyPushCountRef above for why that happens).
  const wasSignedInRef = useRef(false);
  useEffect(() => {
    if (user) {
      wasSignedInRef.current = true;
      return;
    }
    if (!wasSignedInRef.current) return;
    wasSignedInRef.current = false;

    const steps = historyPushCountRef.current;
    historyPushCountRef.current = 0;
    if (steps > 0) {
      suppressPopstateRef.current = true;
      window.history.go(-steps);
      // Safety net: if go(-steps) exceeds actual browser history (e.g. a
      // mid-session reload reset the counter but not real history), no
      // popstate fires at all and suppressPopstateRef would otherwise stay
      // stuck `true` forever, permanently breaking every future back-press.
      setTimeout(() => {
        if (!suppressPopstateRef.current) return;
        suppressPopstateRef.current = false;
        setRawView("home");
        window.history.replaceState({ view: "home" }, "", "/");
      }, 1500);
    } else {
      setRawView("home");
      window.history.replaceState({ view: "home" }, "", "/");
    }
  }, [user]);

  // On mount: restore view from URL path if navigated directly to a deep link.
  // Root path "/" is left untouched — landing page renders there for unauthenticated users.
  useEffect(() => {
    const pathname = window.location.pathname;
    if (pathname === "/" || pathname === "") return;
    // "Practise" on a public topic page: keep the topic; it opens once sign-in is known.
    const topicWanted = parseTopicPath(pathname, window.location.search);
    if (topicWanted) {
      rememberTopicIntent(topicWanted);
      return;
    }
    const SIMPLE_VIEWS = new Set([
      "home", "browse", "dashboard", "feed", "bookmarks",
      "badges", "leaderboard", "profile", "pattern-practice", "referral",
      "premium", "legal", "study-material", "battle", "study-hall", "current-affairs", "sprint",
    ]);
    const parts = pathname.replace(/^\//, "").split("/").map(s => {
      try { return decodeURIComponent(s); } catch { return s; }
    });
    const vName = parts[0] || "home";
    if (vName === "current-affairs" && /^\d{4}-\d{2}-\d{2}$/.test(parts[1] || "")) {
      // The page reads the day from here; the address bar is rewritten before it mounts.
      try { sessionStorage.setItem("pg_ca_date", parts[1]); } catch { /* storage blocked */ }
    }
    if (vName === "current-affairs" && /^\d{4}-\d{2}-\d{2}$/.test(parts[1] || "") && /^[a-z0-9-]{1,100}$/.test(parts[2] || "")) {
      // A story page address (/current-affairs/2026-12-13/<story>) opened in the app.
      try { sessionStorage.setItem("pg_ca_slug", parts[2]); } catch { /* storage blocked */ }
    }
    if (vName === "current-affairs" && /^#ca-\d+$/.test(window.location.hash)) {
      // A shared card link (#ca-3): the address is rewritten before the page mounts.
      try { sessionStorage.setItem("pg_ca_card", window.location.hash.slice(1)); } catch { /* storage blocked */ }
    }
    if (vName === "commission" && parts[1]) {
      setSelectedCommission(parts[1]);
      setView("commission");
    } else if (vName === "exam-detail" && parts[1] && parts[2] && parts[3]) {
      setSelectedCommission(parts[1]);
      setSelectedExamName(parts[2]);
      setSelectedYear(parseInt(parts[3]) || 0);
      if (parts[4]) setSelectedExamType(parts[4]);
      setView("exam-detail");
    } else if (SIMPLE_VIEWS.has(vName)) {
      setView(vName as View);
    }
    // practice/mock/results/report: not restorable — stay on default 'home'
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Signed in after asking for one paper (see src/lib/paperIntent.ts): open it.
  useEffect(() => {
    if (!user) return;
    const intent = takePaperIntent();
    setPaperSignIn(null);
    if (!intent) return;
    setShowOnboarding(false);
    setSelectedCommission(intent.commission);
    setSelectedExamName(intent.examName);
    setSelectedYear(intent.year);
    if (intent.examType) setSelectedExamType(intent.examType);
    setView("exam-detail");
    phCapture("paper_intent_opened", { exam_name: intent.examName, exam_year: intent.year, from: intent.from });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.uid]);

  // ── Navbar Dropdown ─────────────────────────────────────────────────────────
  const [examDropdownOpen, setExamDropdownOpen] = useState(false);
  const [dropdownHoveredCommission, setDropdownHoveredCommission] =
    useState("");

  // ── Browse ──────────────────────────────────────────────────────────────────
  const [catalogSearchQuery, setCatalogSearchQuery] = useState("");
  const [browsePickerOpen, setBrowsePickerOpen] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [filterSubject, setFilterSubject] = useState("All");
  const [filterTopic, setFilterTopic] = useState("All");
  const [filterSubtopic, setFilterSubtopic] = useState("All");
  const [selectedQuestion, setSelectedQuestion] = useState<Question | null>(
    null
  );

  // ── Practice ────────────────────────────────────────────────────────────────
  const topicPracticeRequestRef = useRef(0);

  const [flagQuestion, setFlagQuestion] = useState<Question | null>(null);

  // ── Report / Chat ───────────────────────────────────────────────────────────
  const [reportData, setReportData] = useState<ReportData | null>(null);
  const [reportLoading, setReportLoading] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);
  const [chatMessages, setChatMessages] = useState<
    { role: "user" | "model"; text: string }[]
  >([]);
  const [chatInput, setChatInput] = useState("");
  const [chatLoading, setChatLoading] = useState(false);

  // ── Effects ─────────────────────────────────────────────────────────────────

  useEffect(() => {
    if (!practiceQueue.length) {
      if (practiceIndex !== 0) setPracticeIndex(0);
      return;
    }
    if (practiceIndex >= practiceQueue.length) {
      setPracticeIndex(practiceQueue.length - 1);
    }
  }, [practiceQueue, practiceIndex]);

  useEffect(() => {
    if (!user) return;
    void fetchData({ background: Boolean(catalogSummary) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  // Guard: if mock or results view is reached without an active session, redirect to home.
  useEffect(() => {
    if ((view === 'mock' || view === 'results' || view === 'results-review') && !examSession) {
      setView('home');
    }
  }, [view, examSession]);




  // If meta never loaded (e.g. backend was down at login), retry whenever user navigates to a view that needs it.
  // GUARD: only retry if not already loading to prevent duplicate requests with the user-login Effect above.
  useEffect(() => {
    if (user && !dataLoading && !feedLoading) {
      if (!catalogSummary) {
        void fetchData();
      }
      if (view === "feed" && subscriptionLoaded && !feedSummary) {
        void fetchFeedData();
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, user, subscriptionLoaded, hasPremiumAccess]);

  useEffect(() => {
    if (!examSession || examSession.isFinished || examTimer <= 0) return;
    const iv = setInterval(() => setExamTimer((p) => (p > 0 ? p - 1 : 0)), 1000);
    return () => clearInterval(iv);
  }, [examSession, examTimer]);

  // Auto-submit when the timer reaches zero
  useEffect(() => {
    if (examTimer === 0 && examSession && !examSession.isFinished) {
      void finishExam();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [examTimer]);

  const saveAttempt = async (attempt: {
    questionId: string;
    selectedAnswer: string;
    isCorrect: boolean;
    timeTakenSeconds?: number | null;
    examName?: string;
    subject?: string;
    topic?: string;
    subtopic?: string;
    pattern_tag?: string;
    mode?: string;
    clientAttemptId?: string;
  }) => {
    if (!user) return;

    try {
      const token = await getApiToken();
      await fetch(`${API_BASE}/attempt`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          question_id: attempt.questionId,
          selected_answer: attempt.selectedAnswer,
          is_correct: attempt.isCorrect,
          time_taken_seconds: attempt.timeTakenSeconds ?? null,
          exam_name: attempt.examName ?? null,
          subject: attempt.subject ?? null,
          topic: attempt.topic ?? null,
          subtopic: attempt.subtopic ?? null,
          pattern_tag: attempt.pattern_tag ?? null,
          mode: attempt.mode ?? "practice",
          client_attempt_id: attempt.clientAttemptId ?? null,
        }),
      });
    } catch {
      // Attempt save failed silently — non-critical, user can continue
    }
  };

  const persistMockAttempts = async (session: ExamSession) => {
    if (!user) return;

    const entries = Object.entries(session.answers);
    if (!entries.length) return;

    const attempts = entries.flatMap(([index, selected]) => {
      const question = session.questions[Number(index)];
      if (!question?.id || !selected || isDeletedQuestion(question)) return [];
      return [{
        question_id: question.id,
        selected_answer: selected,
        is_correct: isAcceptedAnswer(question, selected),
        time_taken_seconds: null,
        exam_name: session.examName,
        subject: question.subject,
        topic: question.topic,
        subtopic: question.subtopic,
        pattern_tag: question.pattern_tag,
        mode: "mock",
        client_attempt_id: `${session.examName}_${session.startTime}_${question.id}`,
      }];
    });

    if (!attempts.length) return;

    try {
      const token = await getApiToken();
      await fetch(`${API_BASE}/attempts/bulk`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ attempts }),
      });
    } catch {
      // Non-critical — user can continue
    }
  };

  const saveExamSession = async (session: ExamSession) => {
    if (!user) return;
    try {
      let score = 0;
      session.questions.forEach((q, idx) => {
        const selected = session.answers[idx];
        if (selected && isAcceptedAnswer(q, selected)) {
          score++;
        }
      });
      const sessionPayload = {
        examName: session.examName,
        year: session.year,
        paperId: session.paperId || null,
        shiftLabel: session.shiftLabel || null,
        duration: session.duration,
        startTime: session.startTime,
        answers: session.answers,
        questions: session.questions,
        score,
        totalCount: session.totalCount || session.questions.length,
      };
      const res = await apiFetch(`${API_BASE}/exam-sessions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(sessionPayload),
      });
      if (!res.ok) {
        console.error("saveExamSession failed:", await readApiError(res, "Failed to save session"));
      }
    } catch (err) {
      console.error("saveExamSession error:", err);
    }
  };


  const refreshPracticeQueueFromExam = (
    rows: Question[],
    subject: string,
    topic: string
  ) => {
    let q = rows;
    if (subject !== "All") q = q.filter((x) => x.subject === subject);
    if (topic !== "All") q = q.filter((x) => x.topic === topic);
    const hasNums = q.some((x) => x.question_number);
    const sorted = hasNums
      ? [...q].sort(
        (a, b) => (a.question_number ?? 999) - (b.question_number ?? 999)
      )
      : [...q];
    setPracticeQueue(sorted);
    setPracticeLoadProgress({
      loaded: sorted.length,
      total:
        getExamPageEntry(
          buildQuestionSetKey(selectedExamName, selectedYear, {
            subject,
            topic,
            paperId: practicePaperId,
            shiftLabel: practiceShiftLabel,
          })
        )?.totalCount || sorted.length,
    });
  };



  const startPractice = async (
    examName: string,
    year: number,
    subject = "All",
    topic = "All"
  ) => {
    setPracticeSessionMeta({ kind: "standard", commission: null });
    const parsed = parseExamName(examName);
    if (isLocked(examName, year, parsed.commission || selectedCommission)) {
      setView("premium");
      return;
    }

    phCapture('practice_started', { exam: examName, year, subject, topic });
    const requestId = ++topicPracticeRequestRef.current;
    setPracticeInitLoading(false);
    setPracticeInitMessage("");
    setPracticeLoadProgress({ loaded: 0, total: null });
    const selector = await resolvePaperSelector(examName, year);
    const outlinePromise = loadExamOutline(examName, year, false, selector);
    const filters = { subject, topic };
    const key = buildQuestionSetKey(examName, year, {
      ...filters,
      paperId: selector.paperId,
      shiftLabel: selector.shiftLabel,
    });

    const primePracticeSession = (
      rows: Question[],
      pageInfo: { hasMore: boolean; nextCursor: string | null; totalCount: number },
      outlineTotal?: number | null
    ) => {
      setPracticeInitLoading(false);
      let q = rows;
      if (subject !== "All") q = q.filter((x) => x.subject === subject);
      if (topic !== "All") q = q.filter((x) => x.topic === topic);
      q = q.filter((x) => !bookmarkIdsRef.current.has(x.id));

      const hasNums = q.some((x) => x.question_number);
      const sorted = hasNums
        ? [...q].sort(
          (a, b) => (a.question_number ?? 999) - (b.question_number ?? 999)
        )
        : [...q].sort(() => Math.random() - 0.5);
      const initialBatch = sorted.slice(0, 20);

      setPracticeQueue(initialBatch);
      setPracticeIndex(0);
      setPracticeAnswered(false);
      setPracticeSelectedOption(null);
      setPracticeAnswerLoading(false);
      setPracticeExplanationLoading(false);
      setPracticeSubject(subject);
      setPracticeTopic(topic);
      setPracticePaperId(selector.paperId);
      setPracticeShiftLabel(selector.shiftLabel);
      setPracticeHasMore(pageInfo.hasMore);
      setPracticeNextCursor(pageInfo.nextCursor);
      setPracticeLoadMoreError(null);
      setPracticeBatchLoading(false);
      practiceStartRef.current = Date.now();
      setPracticeSessionAnswers(new Array(initialBatch.length).fill(null));
      setSelectedExamName(examName);
      setSelectedYear(year);
      setSelectedPaperId(selector.paperId);
      setSelectedShiftLabel(selector.shiftLabel);
      const { commission, examType } = parseExamName(examName);
      setSelectedCommission(commission);
      setSelectedExamType(examType);
      setPracticeBackView(getSafePracticeBackView(view));
      setPracticeLoadProgress({
        loaded: initialBatch.length,
        total: outlineTotal || pageInfo.totalCount || sorted.length,
      });
      setView("practice");

      const sessionId = ++prefetchSessionRef.current;
      prefetchExplanations(initialBatch, sessionId);
    };

    const cached = getCachedFirstPage(key);
    if (cached?.questions?.length) {
      primePracticeSession(
        cached.questions,
        {
          hasMore: cached.hasMore,
          nextCursor: cached.nextCursor,
          totalCount: cached.totalCount,
        },
        null
      );

      void requestExamPage(examName, year, {
        pageSize: 20,
        ...filters,
        ...selector,
      })
        .then((fresh) => {
          if (topicPracticeRequestRef.current !== requestId) return;
          setCachedFirstPage(key, {
            questions: fresh.rows,
            totalCount: fresh.totalCount,
            hasMore: fresh.hasMore,
            nextCursor: fresh.nextCursor,
          });
        })
        .catch(() => {
          /* keep cached practice start silently */
        });

      void outlinePromise
        .then((outline) => {
          if (topicPracticeRequestRef.current !== requestId || !outline) return;
          setPracticeLoadProgress((prev) => ({
            loaded: prev.loaded,
            total: outline.total_count || prev.total,
          }));
        })
        .catch(() => {
          /* outline is non-blocking; questions are already available */
        });
      return;
    }

    // No cache — show loading state immediately then fetch
    const backViewSnapshot = getSafePracticeBackView(view);
    setPracticeQueue([]);
    setPracticeInitLoading(true);
    setPracticeInitMessage("Loading questions...");
    setPracticeBackView(backViewSnapshot);
    setView("practice");

    let slowTimer: number | null = null;
    try {
      slowTimer = window.setTimeout(() => {
        if (topicPracticeRequestRef.current === requestId) {
          setPracticeInitMessage("Still loading questions from the server...");
        }
      }, 1800);

      const firstPage = await withTimeout(
        requestExamPage(examName, year, {
          pageSize: 20,
          ...filters,
          ...selector,
        }),
        40000,
        "The server took too long to load this practice set. Please try again."
      );
      if (topicPracticeRequestRef.current !== requestId) return;
      if (slowTimer !== null) {
        window.clearTimeout(slowTimer);
        slowTimer = null;
      }

      if (topicPracticeRequestRef.current !== requestId) return;
      primePracticeSession(
        firstPage.rows,
        {
          hasMore: firstPage.hasMore,
          nextCursor: firstPage.nextCursor,
          totalCount: firstPage.totalCount,
        },
        null
      );
      void outlinePromise
        .then((outline) => {
          if (topicPracticeRequestRef.current !== requestId || !outline) return;
          setPracticeLoadProgress((prev) => ({
            loaded: prev.loaded,
            total: outline.total_count || prev.total,
          }));
        })
        .catch(() => {
          /* outline is non-blocking; questions are already available */
        });
    } catch (e: any) {
      if (topicPracticeRequestRef.current !== requestId) return;
      setPracticeInitLoading(false);
      setGlobalError(e?.message || "Failed to load questions");
      setView(backViewSnapshot);
    } finally {
      if (slowTimer !== null) window.clearTimeout(slowTimer);
    }
  };

  const startTopicPractice = async (subject: string, topic: string) => {
    setPracticeSessionMeta({ kind: "standard", commission: null });
    setPracticeFreeSample(null);
    // Free students get the free questions of the topic from the server; that set
    // is per student, so it is never read from or written to the topic cache.
    const freeMode = !hasPremiumAccess;
    if (freeMode) phCapture("free_topic_practice_started", { subject, topic });
    const requestId = ++topicPracticeRequestRef.current;
    const queueLabel = `${subject} :: ${topic}`;
    const initialPageSize = 20;
    const prefetchKey = `${subject}::${topic}`;

    // ── Shared state reset ──────────────────────────────────────────────────
    setSelectedExamName(queueLabel);
    setSelectedYear(0);
    setPracticeSubject(subject);
    setPracticeTopic(topic);
    setPracticePaperId(null);
    setPracticeShiftLabel(null);
    setPracticeBackView(getSafePracticeBackView(view));
    setPracticeQueue([]);
    setPracticeIndex(0);
    setPracticeAnswered(false);
    setPracticeSelectedOption(null);
    setPracticeAnswerLoading(false);
    setPracticeExplanationLoading(false);
    setPracticeSessionAnswers([]);
    setPracticeLoadMoreError(null);
    setPracticeBatchLoading(false);
    setGlobalError(null);
    setView("practice");

    // ── SWR: show cached questions immediately ──────────────────────────────
    const cached = freeMode ? null : getCachedTopicPage(subject, topic);
    if (cached && cached.questions.length > 0) {
      const cachedRows = cached.questions.filter(
        (q: Question) => !bookmarkIdsRef.current.has(q.id)
      );
      setPracticeQueue(cachedRows);
      practiceStartRef.current = Date.now();
      setPracticeSessionAnswers(new Array(cachedRows.length).fill(null));
      setPracticeHasMore(cached.hasMore);
      setPracticeNextCursor(cached.nextOffset !== null ? String(cached.nextOffset) : null);
      setPracticeLoadProgress({ loaded: cachedRows.length, total: cached.total });
      setPracticeInitLoading(false);
      setPracticeInitMessage("");
      // Revalidate in background — don't await, don't block UI
      requestTopicPracticePage(subject, topic, { pageSize: initialPageSize, offset: 0 })
        .then((fresh) => {
          if (topicPracticeRequestRef.current !== requestId) return;
          const freshRows = fresh.rows.filter(
            (q: Question) => !bookmarkIdsRef.current.has(q.id)
          );
          setCachedTopicPage(subject, topic, {
            questions: fresh.rows,
            total: fresh.totalCount,
            hasMore: fresh.hasMore,
            nextOffset: fresh.nextOffset,
          });
          if (practiceIndex === 0 && !practiceAnswered) {
            setPracticeQueue(freshRows);
            setPracticeSessionAnswers(new Array(freshRows.length).fill(null));
            setPracticeHasMore(fresh.hasMore);
            setPracticeNextCursor(fresh.nextOffset !== null ? String(fresh.nextOffset) : null);
            setPracticeLoadProgress({ loaded: freshRows.length, total: fresh.totalCount });
          }
        })
        .catch(() => {/* silent — user already has cached data */ });
      return;
    }

    // ── Cold load (no cache) ────────────────────────────────────────────────
    setPracticeInitLoading(true);
    setPracticeInitMessage(`Loading ${subject} — ${topic}...`);
    setPracticeLoadProgress({ loaded: 0, total: null });
    setPracticeHasMore(false);
    setPracticeNextCursor(null);

    try {
      const slowTimer = window.setTimeout(() => {
        if (topicPracticeRequestRef.current === requestId) {
          setPracticeInitMessage(`Building topic session from the server...`);
        }
      }, 1800);

      const fetchWithTimeout = Promise.race([
        (async () =>
        (await requestTopicPracticePage(subject, topic, {
          pageSize: initialPageSize,
          offset: 0,
        })))(),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error("Request timed out. Check your connection and try again.")), 40000)
        ),
      ]);
      const firstPage = await fetchWithTimeout;
      if (topicPracticeRequestRef.current !== requestId) return;
      window.clearTimeout(slowTimer);

      const totalCount =
        typeof firstPage.totalCount === "number" ? firstPage.totalCount : null;
      // Keep all free questions in a free sample, even bookmarked ones: there are only five.
      const initialRows = firstPage.freeSample
        ? firstPage.rows
        : firstPage.rows.filter((q: Question) => !bookmarkIdsRef.current.has(q.id));

      if (firstPage.freeSample) {
        setPracticeFreeSample({ subject, topic, ...firstPage.freeSample });
        if (!initialRows.length) {
          // No clean free question in this topic yet: offer Premium instead of an empty screen.
          setPracticeInitLoading(false);
          setView(getSafePracticeBackView(view));
          phCapture("free_topic_locked_opened", { subject, topic, topic_total: firstPage.freeSample.topicTotal });
          setPremiumModalPlan("yearly");
          setShowPremiumModal(true);
          return;
        }
      } else {
        // Write to cache for instant repeat opens
        setCachedTopicPage(subject, topic, {
          questions: firstPage.rows,
          total: firstPage.totalCount,
          hasMore: firstPage.hasMore,
          nextOffset: firstPage.nextOffset,
        });
      }

      setPracticeQueue(initialRows);
      practiceStartRef.current = Date.now();
      setPracticeSessionAnswers(new Array(initialRows.length).fill(null));
      setPracticeHasMore(firstPage.hasMore);
      setPracticeNextCursor(
        firstPage.nextOffset !== null ? String(firstPage.nextOffset) : null
      );
      setPracticeLoadProgress({ loaded: initialRows.length, total: totalCount });

      if (!initialRows.length) {
        setPracticeInitLoading(false);
        // The topic list on screen is older than the questions: fetch the current one.
        void fetchFeedData({ background: true });
        setGlobalError(`"${topic}" has no questions right now. The topic list has been refreshed, please pick a topic again.`);
        return;
      }

      if (topicPracticeRequestRef.current !== requestId) return;
      setPracticeInitLoading(false);
      setPracticeInitMessage("");
      setPracticeLoadProgress({
        loaded: initialRows.length,
        total: totalCount ?? initialRows.length,
      });
    } catch (e: any) {
      if (topicPracticeRequestRef.current !== requestId) return;
      setPracticeInitLoading(false);
      const rawMessage = String(e?.message || "unknown error");
      const friendlyMessage =
        rawMessage.toLowerCase().includes("aborted")
          ? "The server took too long to respond. Please try again."
          : rawMessage;
      setGlobalError(
        `Could not start practice for ${subject} → ${topic}: ${friendlyMessage}`
      );
    }
  };

  // A topic asked for on a public topic page (see src/lib/paperIntent.ts): open its
  // practice once signed in, or ask a signed-out visitor to sign in for it.
  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      const wanted = peekTopicIntent();
      if (!wanted || topicSignIn) return;
      setTopicSignIn(wanted);
      setShowAuthModal(true);
      phCapture("topic_signin_prompted", { subject: wanted.subject, topic: wanted.topic, from: wanted.from });
      return;
    }
    // Wait for Premium status, so a Premium student gets the whole topic, not the free sample.
    if (!subscriptionLoaded) return;
    const intent = takeTopicIntent();
    setTopicSignIn(null);
    if (!intent) return;
    setShowOnboarding(false);
    if (!hasPremiumAccess) {
      // They already had this topic's free questions on its page: show what Premium
      // adds for this topic, at the 6-month price the page quoted.
      phCapture("topic_premium_offered", { subject: intent.subject, topic: intent.topic, from: intent.from, topic_total: intent.total ?? null });
      setPremiumTopicOffer(intent);
      setPremiumModalPlan("half_yearly");
      setShowPremiumModal(true);
      return;
    }
    phCapture("topic_intent_opened", { subject: intent.subject, topic: intent.topic, from: intent.from });
    void startTopicPractice(intent.subject, intent.topic);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.uid, authLoading, subscriptionLoaded]);

  // The topic offer belongs to the popup it was opened with.
  useEffect(() => {
    if (!showPremiumModal) setPremiumTopicOffer(null);
  }, [showPremiumModal]);

  // Loads a fixed set of questions (quick test, daily target practice, Daily 10) into
  // the practice screen. `loadQuestions` returns raw backend rows; an empty result is
  // reported with `emptyMessage`.
  const startFixedSetPractice = async ({
    commission,
    kind,
    label,
    loadingMessage,
    emptyMessage,
    loadQuestions,
  }: {
    commission: string;
    kind: PracticeSessionKind;
    label: string;
    loadingMessage: string;
    emptyMessage: string;
    loadQuestions: () => Promise<any[]>;
  }) => {
    const requestId = ++topicPracticeRequestRef.current;
    setPracticeSessionMeta({ kind, commission });

    // ── Shared state reset ──────────────────────────────────────────────────
    setSelectedExamName(label);
    setSelectedYear(0);
    setPracticeSubject("All");
    setPracticeTopic("All");
    setPracticePaperId(null);
    setPracticeShiftLabel(null);
    setPracticeBackView(getSafePracticeBackView(view));
    setPracticeQueue([]);
    setPracticeIndex(0);
    setPracticeAnswered(false);
    setPracticeSelectedOption(null);
    setPracticeAnswerLoading(false);
    setPracticeExplanationLoading(false);
    setPracticeSessionAnswers([]);
    setPracticeLoadMoreError(null);
    setPracticeBatchLoading(false);
    setGlobalError(null);
    setView("practice");

    setPracticeInitLoading(true);
    setPracticeInitMessage(loadingMessage);

    try {
      const rows = await loadQuestions();
      const mapped = rows.map(mapQuestion);

      if (topicPracticeRequestRef.current !== requestId) return;

      if (mapped.length === 0) {
        throw new Error(emptyMessage);
      }

      setPracticeQueue(mapped);
      practiceStartRef.current = Date.now();
      setPracticeSessionAnswers(new Array(mapped.length).fill(null));
      setPracticeHasMore(false);
      setPracticeNextCursor(null);
      setPracticeLoadProgress({ loaded: mapped.length, total: mapped.length });
      setPracticeInitLoading(false);
      setPracticeInitMessage("");

      const sessionId = ++prefetchSessionRef.current;
      prefetchExplanations(mapped, sessionId);
    } catch (e: any) {
      if (topicPracticeRequestRef.current !== requestId) return;
      setPracticeInitLoading(false);
      setGlobalError(e?.message || "Failed to load practice questions");
      setView(getSafePracticeBackView(view));
    }
  };

  const startCommissionPractice = async (
    commission: string,
    count: number,
    options: { kind?: PracticeSessionKind; subject?: string } = {},
  ) => {
    const kind = options.kind ?? "standard";
    const subject = options.subject?.trim() || null;
    await startFixedSetPractice({
      commission,
      kind,
      label: subject
        ? `${commission} · ${subject}`
        : kind === "quick-test" ? `${commission} Quick Test` : `${commission} Daily Target Practice`,
      loadingMessage: subject ? `Loading ${subject} questions...` : "Loading target practice questions...",
      emptyMessage: subject ? `No ${subject} questions found for ${commission}` : `No questions found for ${commission}`,
      loadQuestions: async () => {
        let token = await getApiToken();
        const params = new URLSearchParams({ commission, count: String(count) });
        if (subject) params.set("subject", subject);
        let res = await fetch(`${API_BASE}/practice?${params}`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (res.status === 401) {
          try { token = await getApiToken(); } catch { token = null; }
          res = await fetch(`${API_BASE}/practice?${params}`, {
            headers: token ? { Authorization: `Bearer ${token}` } : {},
          });
        }
        if (!res.ok) {
          throw new Error(studentErrorMessage(res.status, "practice questions"));
        }
        const data = await res.json();
        return data.questions || [];
      },
    });
  };

  // Today's 10 for the student's exam. Questions already answered today are left
  // out, so "Continue" picks up where the student stopped (on any device).
  // A new student's first-run quick test is that day's Today's 10 too (kind
  // "quick-test" only changes the wording), so day one already counts.
  const startDailyPractice = async (commission: string, kind: PracticeSessionKind = "daily") => {
    await startFixedSetPractice({
      commission,
      kind,
      label: kind === "quick-test" ? `${commission} Quick Test` : `${commission} · Today's 10`,
      loadingMessage: "Loading today's 10 questions...",
      emptyMessage: "You've finished today's 10. Come back tomorrow for a new set.",
      loadQuestions: async () => {
        const daily = await fetchDailyTen(commission);
        const done = new Set(daily.answered_ids);
        return daily.questions.filter((q) => !done.has(String(q.id)));
      },
    });
    phCapture("daily_ten_started", { commission, kind });
  };

  // ── Bookmark actions ────────────────────────────────────────────────────────
  const uid = () => user?.uid ?? "";

  const toggleBookmarkQ = (q: Question) => {
    const result = realIsPremium
      ? { ...toggleBookmark(uid(), q), limitReached: false }
      : toggleBookmarkWithLimit(uid(), q, FREE_BOOKMARK_LIMIT);
    if (result.limitReached) {
      showToast(
        `Free plan supports up to ${FREE_BOOKMARK_LIMIT} bookmarks. Upgrade to save unlimited questions.`,
        "info",
      );
      return;
    }
    const { map, added } = result;
    setBookmarkMap(map);
    bookmarkIdsRef.current = new Set(Object.keys(map));
    // Brief toast-style feedback via title attr — no extra UI needed
    void added; // consumed by the button's visual state
  };

  const removeBookmarkQ = (id: string) => {
    const map = removeBookmark(uid(), id);
    setBookmarkMap({ ...map });
    bookmarkIdsRef.current = new Set(Object.keys(map));
  };

  const clearAllBookmarks = () => {
    clearBookmarks(uid());
    setBookmarkMap({});
    bookmarkIdsRef.current = new Set();
  };

  const startBookmarksPractice = () => {
    const questions = Object.values(bookmarkMap);
    if (!questions.length) return;
    setPracticeSessionMeta({ kind: "standard", commission: null });
    setPracticeQueue(questions);
    setPracticeIndex(0);
    setPracticeAnswered(false);
    setPracticeSelectedOption(null);
    setPracticeAnswerLoading(false);
    setPracticeExplanationLoading(false);
    setPracticeSessionAnswers(new Array(questions.length).fill(null));
    setPracticeSubject("All");
    setPracticeTopic("All");
    setPracticePaperId(null);
    setPracticeShiftLabel(null);
    setPracticeHasMore(false);
    setPracticeNextCursor(null);
    setPracticeLoadMoreError(null);
    setPracticeBatchLoading(false);
    setPracticeInitLoading(false);
    setPracticeInitMessage("");
    setPracticeLoadProgress({ loaded: questions.length, total: questions.length });
    setSelectedExamName("Bookmarks");
    setSelectedYear(0);
    setPracticeBackView(getSafePracticeBackView(view));
    practiceStartRef.current = Date.now();
    setView("practice");
  };

  useEffect(() => {
    practiceQueueRef.current = practiceQueue;
  }, [practiceQueue]);

  useEffect(() => {
    if (view !== "practice" || !practiceInitLoading || practiceQueue.length > 0) return;
    const timer = window.setTimeout(() => {
      if (practiceQueueRef.current.length > 0) return;
      setPracticeInitLoading(false);
      setPracticeInitMessage("");
      setGlobalError("Practice loading took too long. Please choose the paper again and retry.");
      const fallbackView =
        practiceBackView !== "practice" && practiceBackView !== "mock"
          ? practiceBackView
          : "browse";
      setView(fallbackView);
    }, 45000);

    return () => window.clearTimeout(timer);
  }, [
    view,
    practiceInitLoading,
    practiceQueue.length,
    practiceBackView,
    setGlobalError,
  ]);

  const handleAnswerSelect = async (key: string) => {
    if (!currentPracticeQ?.id || practiceAnswered || practiceAnswerLoading)
      return;
    const questionId = currentPracticeQ.id;
    const questionAtAnswerTime = currentPracticeQ;
    const answerIndex = practiceIndex;
    const startTime = practiceStartRef.current;
    const knownAnswers = getAcceptedAnswers(questionAtAnswerTime);
    const hasKnownAnswer = isDeletedQuestion(questionAtAnswerTime) || knownAnswers.length > 0;
    setPracticeSelectedOption(key);
    setPracticeAnswerLoading(!hasKnownAnswer);
    setPracticeExplanationLoading(false);
    try {
      const answerMeta =
        hasKnownAnswer
          ? {
            answer: getPrimaryAcceptedAnswer(questionAtAnswerTime),
            answers: knownAnswers,
            answerStatus: questionAtAnswerTime.answerStatus,
          }
          : (await fetchQuestionAnswerMeta(questionId)) || null;

      if (!hasKnownAnswer && !answerMeta) {
        setPracticeAnswerLoading(false);
        if (practiceIndexRef.current === answerIndex) {
          setPracticeSelectedOption(null);
          setGlobalError("Network timeout. Please check your connection and try again.");
        }
        return;
      }

      const cachedExplanation =
        explanationCacheRef.current[questionId] ||
        questionAtAnswerTime.explanation;
      const isRenderable = isRenderableExplanation(cachedExplanation);
      const needsExplanationFetch = !isRenderable;

      if (answerMeta || isRenderable) {
        updatePracticeQuestion(questionId, {
          ...(answerMeta || {}),
          ...(isRenderable ? { explanation: cachedExplanation } : {})
        });
      }

      const resolvedQuestion: Question = {
        ...questionAtAnswerTime,
        ...(answerMeta || {}),
        ...(isRenderable ? { explanation: cachedExplanation } : {})
      };

      const stillOnAnsweredQuestion = () => practiceIndexRef.current === answerIndex;
      if (stillOnAnsweredQuestion()) {
        setPracticeAnswered(true);
        if (needsExplanationFetch) setPracticeExplanationLoading(true);
      }

      // Track stats
      const deleted = isDeletedQuestion(resolvedQuestion);
      const correct = !deleted && isAcceptedAnswer(resolvedQuestion, key);
      setPracticeSessionAnswers((prev) => {
        const n = [...prev];
        n[answerIndex] = { selected: key, correct, ignored: deleted };
        return n;
      });
      if (user && !deleted) {
        const newStats = updateStats(
          user.uid,
          questionAtAnswerTime.subject,
          questionAtAnswerTime.topic,
          questionAtAnswerTime.question,
          correct,
          startTime,
          questionAtAnswerTime.subtopic,
          questionAtAnswerTime.pattern_tag,
        );
        setUserStats(newStats);
      }
      if (!deleted) {
        void saveAttempt({
          questionId,
          selectedAnswer: key,
          isCorrect: correct,
          timeTakenSeconds: Math.max(
            1,
            Math.round((Date.now() - startTime) / 1000)
          ),
          examName: questionAtAnswerTime.exam,
          subject: questionAtAnswerTime.subject,
          topic: questionAtAnswerTime.topic,
          subtopic: questionAtAnswerTime.subtopic,
          pattern_tag: questionAtAnswerTime.pattern_tag,
          mode: "practice",
          clientAttemptId: currentAttemptId,
        });
      }
      if (needsExplanationFetch) {
        void fetchFreshExplanationAfterAnswer(
          questionId,
          answerMeta?.answer
        ).finally(() => {
          if (practiceIndexRef.current === answerIndex) {
            setPracticeExplanationLoading(false);
          }
        });
      }
    } catch {
      if (practiceIndexRef.current === answerIndex) {
        setPracticeAnswered(true);
      }
    } finally {
      setPracticeAnswerLoading(false);
    }
  };


  useEffect(() => {
    if (!practiceAnswered) {
      setPracticeExplanationLoading(false);
      return;
    }
    if (
      isRenderableExplanation(currentPracticeQ?.explanation)
    ) {
      setPracticeExplanationLoading(false);
    }
  }, [practiceAnswered, currentPracticeQ?.id, currentPracticeQ?.explanation]);

  useEffect(() => {
    const hasExamPracticeContext = Boolean(selectedExamName && selectedYear);
    const hasTopicPracticeContext =
      !selectedYear &&
      practiceSubject !== "All" &&
      practiceTopic !== "All";
    if (
      view !== "practice" ||
      (!hasExamPracticeContext && !hasTopicPracticeContext)
    ) {
      return;
    }
    if (!practiceHasMore || practiceBatchLoading || practiceQueue.length < 10)
      return;
    if (practiceQueue.length - (practiceIndex + 1) > 6) return;
    void loadMorePracticeQuestions();
  }, [
    view,
    practiceIndex,
    practiceQueue.length,
    selectedExamName,
    selectedYear,
    practiceSubject,
    practiceTopic,
    practicePaperId,
    practiceShiftLabel,
    practiceHasMore,
    practiceNextCursor,
    practiceBatchLoading,
  ]);

  useEffect(() => {
    if (!examSession || view !== "mock") return;
    // After a failed load, wait for the student's "Try again" or the reconnect
    // retry below instead of re-requesting in a loop while the phone is offline.
    if (mockLoadMoreError) return;
    if (!examSession.hasMore || mockBatchLoading || examSession.questions.length < 10)
      return;
    if (examSession.questions.length - (examSession.currentIndex + 1) > 6)
      return;
    void loadMoreMockQuestions();
  }, [
    view,
    examSession?.currentIndex,
    examSession?.questions.length,
    examSession?.hasMore,
    mockBatchLoading,
    mockLoadMoreError,
  ]);

  // A failed mock load retries by itself when the connection returns or the
  // student comes back to the tab (phones drop requests while in the background).
  useEffect(() => {
    if (view !== "mock" || !mockLoadMoreError || !examSession?.hasMore) return;
    const retry = () => {
      if (document.visibilityState === "hidden") return;
      void loadMoreMockQuestions();
    };
    window.addEventListener("online", retry);
    document.addEventListener("visibilitychange", retry);
    return () => {
      window.removeEventListener("online", retry);
      document.removeEventListener("visibilitychange", retry);
    };
  }, [view, mockLoadMoreError, examSession?.hasMore, loadMoreMockQuestions]);

  const startMockExam = async (examName: string, year: number) => {
    const parsed = parseExamName(examName);
    if (isLocked(examName, year, parsed.commission || selectedCommission)) {
      setView("premium");
      return;
    }

    phCapture('mock_exam_started', { exam: examName, year });
    const selector = await resolvePaperSelector(examName, year);
    const outlinePromise = loadExamOutline(examName, year, false, selector);
    const firstPage = await requestExamPage(examName, year, {
      pageSize: 20,
      paperId: selector.paperId,
      shiftLabel: selector.shiftLabel,
    });
    if (!firstPage.rows.length) {
      setGlobalError("No questions found for this exam.");
      return;
    }
    const initialBatch = firstPage.rows.slice(0, 20);
    setSelectedExamName(examName);
    setSelectedYear(year);
    setSelectedPaperId(selector.paperId);
    setSelectedShiftLabel(selector.shiftLabel);
    const { commission, examType } = parseExamName(examName);
    setSelectedCommission(commission);
    setSelectedExamType(examType);
    const totalCount =
      firstPage.totalCount ||
      initialBatch.length;
    const duration = totalCount * 72;
    setExamSession({
      questions: initialBatch,
      currentIndex: 0,
      answers: {},
      startTime: Date.now(),
      duration,
      isFinished: false,
      examName,
      year,
      paperId: selector.paperId,
      shiftLabel: selector.shiftLabel,
      totalCount,
      hasMore: firstPage.hasMore,
      nextCursor: firstPage.nextCursor,
    });
    setExamTimer(duration);
    setView("mock");
    void outlinePromise.catch(() => {
      /* outline is non-blocking; exam already has total count from first page */
    });
    const sessionId = ++mockPrefetchSessionRef.current;
    warmQuestionExplanations(initialBatch, {
      sessionId,
      limit: 12,
      onHydrate: (questionId, explanation) =>
        updateExamSessionQuestion(questionId, { explanation }),
    });
  };

  const finishExam = async () => {
    if (!examSession) return;
    setExamSubmitting(true);

    try {
      let finalQs = examSession.questions;
      if (examSession.hasMore || (typeof examSession.totalCount === 'number' && finalQs.length < examSession.totalCount)) {
        const allQs = await loadAllExamQuestions(examSession.examName, examSession.year, {
          paperId: examSession.paperId,
          shiftLabel: examSession.shiftLabel,
        });
        if (allQs.length > 0) finalQs = allQs;
      }

      let finalSession = { ...examSession, questions: finalQs, isFinished: true, hasMore: false };

      // Batch-fetch correct answers (stripped from bulk load for security)
      const ids = finalSession.questions.map(q => q.id).filter(Boolean);
      if (ids.length > 0) {
        try {
          const revealToken = await getApiToken();
          const res = await fetch(`${API_BASE}/reveal-answers`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              ...(revealToken ? { Authorization: `Bearer ${revealToken}` } : {}),
            },
            body: JSON.stringify({ question_ids: ids }),
          });
          if (res.ok) {
            const data = await res.json();
            const answerMap: Record<string, { correct_answer: string | null; correct_answers: string[]; answer_status: string; needs_review: boolean }> = data.answers || {};
            finalSession = {
              ...finalSession,
              questions: finalSession.questions.map(q => {
                const ans = answerMap[q.id];
                if (!ans) return q;
                const primary = ans.correct_answer ?? "";
                return {
                  ...q,
                  answer: primary,
                  answers: ans.correct_answers?.length ? ans.correct_answers : (primary ? [primary] : []),
                  answerStatus: ans.answer_status as any,
                };
              }),
            };
          }
        } catch {
          // Keep session without answers — ResultsView handles missing answers gracefully
        }
      }

      void persistMockAttempts(finalSession);
      void saveExamSession(finalSession);
      const sessionId = ++mockPrefetchSessionRef.current;
      warmQuestionExplanations(finalSession.questions, {
        sessionId,
        limit: 12,
        onHydrate: (questionId, explanation) =>
          updateExamSessionQuestion(questionId, { explanation }),
      });
      setExamSession(finalSession);
      phCapture('exam_finished', {
        exam: finalSession.examName,
        year: finalSession.year,
        total: finalSession.questions.length,
        answered: Object.keys(finalSession.answers || {}).length,
      });
      examNavigationBypassRef.current = true;
      setView("results");
      examNavigationBypassRef.current = false;
    } finally {
      setExamSubmitting(false);
    }
  };

  const generateReport = async (examName: string, year: number) => {
    const targetQs = await loadAllExamQuestions(examName, year);
    if (!targetQs.length) {
      setReportError("No questions found.");
      return;
    }
    setReportLoading(true);
    setReportError(null);
    setReportData(null);
    setChatMessages([]);
    try {
      const idToken = await getApiToken() ?? "";
      const res = await fetch("/api/generate-report", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${idToken}` },
        body: JSON.stringify({
          questions: targetQs.map((q) => ({
            question: q.question,
            options: q.options,
            answer: q.answer,
            subject: q.subject,
            topic: q.topic,
            subtopic: q.subtopic,
            difficulty: q.difficulty,
            concept: q.concept,
            type: q.type,
            year: q.year,
            exam: q.exam,
          })),
          examName,
          year,
        }),
      });
      if (!res.ok) {
        const e = await res.json();
        throw new Error(e.error || "Failed");
      }
      setReportData(await res.json());
    } catch (err: any) {
      setReportError(err.message);
    } finally {
      setReportLoading(false);
    }
  };

  const sendChatMessage = async () => {
    if (!chatInput.trim() || !reportData || chatLoading) return;
    const userMsg = chatInput.trim();
    setChatInput("");
    const msgs = [...chatMessages, { role: "user" as const, text: userMsg }];
    setChatMessages(msgs);
    setChatLoading(true);
    try {
      const ctx = `Exam: ${reportData.examName} (${reportData.year}), ${reportData.totalQuestions
        } Qs. Subjects: ${reportData.subjectDistribution
          ?.map((s: any) => `${s.subject}:${s.count}`)
          .join(", ")}. Key Insights: ${reportData.keyInsights?.join("; ")}`;
      const chatToken = await getApiToken() ?? "";
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${chatToken}` },
        body: JSON.stringify({
          messages: msgs.map((m) => ({
            role: m.role,
            parts: [{ text: m.text }],
          })),
          reportContext: ctx,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Chat request failed");
      setChatMessages((prev) => [
        ...prev,
        { role: "model", text: data.reply || "No response." },
      ]);
    } catch (err: any) {
      setChatMessages((prev) => [
        ...prev,
        { role: "model", text: `Error: ${err.message}` },
      ]);
    } finally {
      setChatLoading(false);
    }
  };

  const browseWithFilters = (
    subject = "All",
    topic = "All",
    subtopic = "All"
  ) => {
    setBrowsePickerOpen(false);
    setFilterSubject(subject);
    setFilterTopic(topic);
    setFilterSubtopic(subtopic);
    setSearchQuery("");
    setView("browse");
  };

  const openQuestionBankHome = () => {
    setCatalogSearchQuery("");
    setBrowsePickerOpen(true);
    setSelectedExamName("");
    setSelectedExamType("");
    setSelectedYear(0);
    setSelectedPaperId(null);
    setSelectedShiftLabel(null);
    setFilterSubject("All");
    setFilterTopic("All");
    setFilterSubtopic("All");
    setSearchQuery("");
    setView("browse");
  };

  const openFeed = (subject = "") => {
    // Open to every student: free students practise the free questions of each topic.
    setFeedInitialSubject(subject || "All");
    // Show the saved copy at once, but always fetch the latest topic list too:
    // topics change when questions are re-tagged or papers are added.
    void fetchFeedData({ background: Boolean(feedSummary) });
    setView("feed");
  };

  const openCommission = (commission: string) => {
    setSelectedCommission(commission);
    // Note: loadCommissionCatalog is NOT called here explicitly.
    // The useEffect on selectedCommission (above) handles the fetch.
    // Calling it here too was the root cause of duplicate concurrent requests.
    setView("commission");
  };


  const openExam = (
    examName: string,
    commission: string,
    examType: string,
    preferredYear?: number
  ) => {
    const { examType: et } = parseExamName(examName);
    const info =
      commissionMap[commission]?.[et] ?? commissionMap[commission]?.[examType];
    const latestYear =
      preferredYear ?? info?.years[0] ?? new Date().getFullYear();

    if (isLocked(examName, latestYear, commission)) {
      setSelectedCommission(commission);
      setView("premium");
      return;
    }

    // Use cached manifest to set paperId synchronously — avoids the async
    // cache-key flip that causes a double loading flash on revisits.
    const cachedManifest = examPaperManifestCache[`${examName}::${latestYear}`];
    const firstPaper = cachedManifest?.papers?.[0];

    setSelectedCommission(commission);
    setSelectedExamName(examName);
    setSelectedExamType(examType);
    setSelectedYear(latestYear);
    setSelectedPaperId(firstPaper?.paper_id ?? null);
    setSelectedShiftLabel(firstPaper?.shift_label ?? null);
    setBrowsePickerOpen(false);
    setFilterSubject("All");
    setSearchQuery("");
    setView("exam-detail");
    if (firstPaper) {
      void loadExamOutline(examName, latestYear, false, {
        paperId: firstPaper.paper_id || null,
        shiftLabel: firstPaper.shift_label || null,
      });
    }
    void loadExamPapers(examName, latestYear).then((manifest) => {
      const selectedPaper = manifest?.papers?.[0];
      if (!selectedPaper) {
        void loadExamOutline(examName, latestYear);
        return;
      }
      void loadExamOutline(examName, latestYear, false, {
        paperId: selectedPaper.paper_id || null,
        shiftLabel: selectedPaper.shift_label || null,
      });
    });
  };

  const topSearchConfig = useMemo(() => {
    if (view === "browse" && (browsePickerOpen || !selectedYear)) {
      return {
        placeholder: "Search exams, commissions, or papers...",
        value: catalogSearchQuery,
        onChange: setCatalogSearchQuery,
      };
    }
    if (view === "commission") {
      return {
        placeholder: selectedCommission
          ? `Search papers in ${selectedCommission}...`
          : "Search papers...",
        value: catalogSearchQuery,
        onChange: setCatalogSearchQuery,
      };
    }
    return null;
  }, [
    browsePickerOpen,
    catalogSearchQuery,
    selectedCommission,
    selectedYear,
    view,
  ]);

  // ── Computed ────────────────────────────────────────────────────────────────

  const commissionMap = useMemo<CommissionMap>(() => {
    const map: CommissionMap = {};
    if (catalogSummary?.commission_map) {
      Object.assign(map, catalogSummary.commission_map);
    }
    if (commissionCatalogs) {
      Object.assign(map, commissionCatalogs);
    }

    return map;
  }, [catalogSummary, commissionCatalogs]);

  // Guard: if exam-detail view is reached for an exam that doesn't exist in the catalog, redirect to home.
  useEffect(() => {
    if (view === "exam-detail" && !dataLoading && selectedExamName) {
      const commissionExams = commissionMap[selectedCommission] || {};
      const exists = Object.values(commissionExams).some(
        (info: any) =>
          info.fullName === selectedExamName &&
          (info.years || []).includes(selectedYear)
      );
      const isLoaded = Boolean(commissionCatalogs && commissionCatalogs[selectedCommission]);
      if (isLoaded && !exists) {
        setView("home");
      }
    }
  }, [view, selectedCommission, selectedExamName, selectedYear, commissionMap, commissionCatalogs, dataLoading]);

  const freePapersByCommission = useMemo(() => {
    const entries: Record<string, { examName: string; year: number }> = {};
    Object.entries(commissionMap).forEach(([commission, exams]) => {
      const candidates = Object.values(exams)
        .flatMap((info) =>
          (info.years || []).map((year) => ({ examName: info.fullName, year }))
        )
        .filter((candidate) => candidate.examName && candidate.year);
      candidates.sort((a, b) => {
        const getPriority = (name: string) => {
          const nameLower = name.toLowerCase();
          const isFlagship = ["prelims", "cse", "civil", "cgl", "group"].some((k) => nameLower.includes(k));
          return isFlagship ? 0 : 1;
        };
        const priorityA = getPriority(a.examName);
        const priorityB = getPriority(b.examName);
        if (priorityA !== priorityB) return priorityA - priorityB;
        if (b.year !== a.year) return b.year - a.year;
        return a.examName.localeCompare(b.examName);
      });
      const freePaper = candidates[0];
      if (freePaper) entries[commission] = freePaper;
    });
    return entries;
  }, [commissionMap]);

  const normalizePaperKey = (value: string) => value.trim().toLowerCase();

  const isLocked = (examName: string, year: number, commission?: string): boolean => {
    if (isPremium) return false;
    if (!year) return false; // topic practice uses year=0, never locked

    const freePaper = commission ? freePapersByCommission[commission] : null;
    if (!freePaper) return true;
    const isFreePaper =
      normalizePaperKey(freePaper.examName) === normalizePaperKey(examName) &&
      freePaper.year === year;
    if (isFreePaper) return false;
    if (user && !subscriptionLoaded) return true; // Keep premium papers locked until subscription status is known.
    return true;
  };

  useEffect(() => {
    if (!selectedExamName || !selectedYear) return;
    void loadExamPapers(selectedExamName, selectedYear).then((manifest) => {
      if (!manifest) return;
      const selectedStillExists = manifest.papers.some(
        (paper) =>
          (paper.paper_id || null) === selectedPaperId &&
          (paper.shift_label || null) === selectedShiftLabel
      );
      if (selectedStillExists) return;
      const firstPaper = manifest.papers[0];
      if (firstPaper) {
        setSelectedPaperId(firstPaper.paper_id || null);
        setSelectedShiftLabel(firstPaper.shift_label || null);
      } else {
        setSelectedPaperId(null);
        setSelectedShiftLabel(null);
      }
    });
  }, [selectedExamName, selectedYear]);

  // Ensure fully loaded data for Browse / Detail views
  useEffect(() => {
    if (
      selectedExamName &&
      selectedYear &&
      (view === "exam-detail" || view === "browse")
    ) {
      // Do not load questions for locked (premium) exams
      if (isLocked(selectedExamName, selectedYear, selectedCommission)) return;
      const manifest = examPaperManifestCache[`${selectedExamName}::${selectedYear}`];
      // Wait for the paper manifest to load before fetching questions.
      // This prevents a double-load: without this guard the effect fires once with
      // paperId=null, then fires again after loadExamPapers resolves and sets the
      // real paperId — causing the loading spinner to blink twice.
      if (!manifest) return;
      // If papers need explicit selection (multi-paper / shifted exams), wait.
      const needsPaperSelection = manifest.papers?.some(
        (p) => p.paper_id !== null || p.shift_label !== null
      );
      if (needsPaperSelection && !selectedPaperId && !selectedShiftLabel) return;
      loadExamQuestions(selectedExamName, selectedYear, false, {
        paperId: selectedPaperId,
        shiftLabel: selectedShiftLabel,
      });
    }
  }, [selectedExamName, selectedYear, view, selectedPaperId, selectedShiftLabel, examPaperManifestCache, isPremium]);

  const selectedExamCacheKey = buildQuestionSetKey(selectedExamName, selectedYear, {
    paperId: selectedPaperId,
    shiftLabel: selectedShiftLabel,
  });
  const examYearQs = useMemo(
    () => examCache[selectedExamCacheKey] ?? [],
    [examCache, selectedExamCacheKey]
  );
  const examOutline = examOutlineCache[selectedExamCacheKey] || null;
  const subjectBreakdownLoading =
    Boolean(examOutlineLoading[selectedExamCacheKey]) ||
    (view === "exam-detail" &&
      Boolean(selectedExamName && selectedYear) &&
      !isLocked(selectedExamName, selectedYear, selectedCommission) &&
      !examOutline);
  const examPaperManifest =
    examPaperManifestCache[`${selectedExamName}::${selectedYear}`] || null;
  // examQuestionCount: try each source in order of authority.
  // examOutline and examPageState come from API (loaded after paint).
  // catalogCount comes from the catalog snapshot (available immediately from
  // localStorage) — so the header never flashes "0 questions" on first open.
  const catalogExamInfo = commissionMap[selectedCommission]?.[selectedExamType];
  const catalogCount = catalogExamInfo?.yearCounts?.[String(selectedYear)] ?? catalogExamInfo?.count ?? 0;
  const examQuestionCount =
    examOutline?.total_count ||
    examPageState[selectedExamCacheKey]?.totalCount ||
    examYearQs.length ||
    catalogCount;
  const availableSubjects = useMemo(
    () => (feedSummary?.subjects || []).map((item) => item.subject),
    [feedSummary]
  );

  const weightage = useMemo((): WeightageItem[] => {
    if (!examOutline?.subjects?.length || !examOutline.total_count) return [];
    return examOutline.subjects.map((subject) => ({
      subject: subject.subject,
      count: subject.count,
      pct: Math.round((subject.count / examOutline.total_count) * 100),
      topics: subject.topics.map((topic) => ({
        topic: topic.topic,
        count: topic.count,
        pct: Math.round((topic.count / subject.count) * 100),
        subtopics: topic.subtopics.map((subtopic) => ({
          subtopic: subtopic.subtopic,
          count: subtopic.count,
          pct: Math.round((subtopic.count / topic.count) * 100),
        })),
      })),
    }));
  }, [examOutline]);

  const filteredQs = useMemo(
    () =>
      examYearQs.filter(
        (q) =>
          (q.question.toLowerCase().includes(searchQuery.toLowerCase()) ||
            q.topic.toLowerCase().includes(searchQuery.toLowerCase())) &&
          matchesSubjectFilter(q.subject, filterSubject) &&
          (filterTopic === "All" || q.topic === filterTopic) &&
          (filterSubtopic === "All" || q.subtopic === filterSubtopic)
      ),
    [examYearQs, searchQuery, filterSubject, filterTopic, filterSubtopic]
  );

  // ── Auth screens ────────────────────────────────────────────────────────────

  // For public paths (landing page, pricing, etc.) — show LandingPage immediately
  // without waiting for Firebase auth to resolve. This eliminates the 2-8 second
  // boot screen on first visit while Firebase initializes in the background.
  // We check 'hasLoggedInUser' in localStorage to avoid showing the landing page
  // for a split second to users who are already logged in.
  const isPublicPath = PUBLIC_LANDING_PATHS.has(window.location.pathname);
  const likelyLoggedIn = localStorage.getItem('hasLoggedInUser') === '1';
  if (!isNativeRuntime && authLoading && isPublicPath && !likelyLoggedIn)
    return (
      <>
        <Suspense fallback={<AppBootFallback />}>
          <LandingPage
            onLogin={handleLogin}
            onUpgrade={() => { sessionStorage.setItem('pendingUpgrade', '1'); handleLogin(); }}
            catalogSummary={catalogSummary}
            feedSummary={feedSummary}
            authLoading={true}
            theme={theme}
            toggleTheme={toggleTheme}
          />
        </Suspense>
        <AnimatePresence>
          {showAuthModal && (
            <AuthModal
              onClose={closeAuthModal}
              onGoogleSignIn={handleGoogleSignIn}
              paperTitle={paperSignIn ? paperTitle(paperSignIn) : topicSignIn ? `${topicSignIn.topic} questions` : undefined}
              signInLead={topicSignIn ? "One tap with your Google account. The questions open as soon as you are in." : undefined}
            />
          )}
        </AnimatePresence>
      </>
    );

  if (authLoading)
    return <AppBootFallback />;

  if (!user && window.location.pathname === "/legal")
    return (
      <div
        style={{
          position: "fixed",
          inset: 0,
          overflowY: "auto",
          WebkitOverflowScrolling: "touch" as any,
          background: "var(--c-bg)",
          padding: "28px 16px",
        }}
      >
        <Suspense fallback={<ViewLoadingFallback label="Loading legal..." />}>
          <LegalView
            setView={() => {
              window.history.pushState({}, "", "/");
              window.location.reload();
            }}
          />
        </Suspense>
      </div>
    );

  if (!user && window.location.pathname === "/study-material")
    return (
      <div
        style={{
          position: "fixed",
          inset: 0,
          overflowY: "auto",
          WebkitOverflowScrolling: "touch" as any,
          background: "var(--pl-page, var(--c-bg))",
        }}
      >
        <PublicPageBar onSignIn={() => setShowAuthModal(true)} />

        <div style={{ padding: "16px 16px 0" }}>
          <Suspense fallback={<ViewLoadingFallback label="Loading study material..." />}>
            <StudyMaterialView
              user={user}
              setView={setView}
              onOpenAuth={() => setShowAuthModal(true)}
              onShowToast={showToast}
            />
          </Suspense>
        </div>

        <AnimatePresence>
          {showAuthModal && (
            <AuthModal
              onClose={closeAuthModal}
              onGoogleSignIn={handleGoogleSignIn}
              paperTitle={paperSignIn ? paperTitle(paperSignIn) : topicSignIn ? `${topicSignIn.topic} questions` : undefined}
              signInLead={topicSignIn ? "One tap with your Google account. The questions open as soon as you are in." : undefined}
            />
          )}
        </AnimatePresence>
      </div>
    );

  if (!user && window.location.pathname.startsWith("/current-affairs"))
    return (
      <div
        style={{
          position: "fixed",
          inset: 0,
          overflowY: "auto",
          WebkitOverflowScrolling: "touch" as any,
          background: "var(--pl-page, var(--c-bg))",
        }}
      >
        <PublicPageBar onSignIn={() => setShowAuthModal(true)} />
        <div style={{ padding: "16px 16px 0" }}>
          <Suspense fallback={<ViewLoadingFallback label="Loading current affairs..." />}>
            <CurrentAffairsView signedIn={false} onSignIn={() => setShowAuthModal(true)} />
          </Suspense>
        </div>
        <AnimatePresence>
          {showAuthModal && (
            <AuthModal
              onClose={closeAuthModal}
              onGoogleSignIn={handleGoogleSignIn}
              paperTitle={paperSignIn ? paperTitle(paperSignIn) : topicSignIn ? `${topicSignIn.topic} questions` : undefined}
              signInLead={topicSignIn ? "One tap with your Google account. The questions open as soon as you are in." : undefined}
            />
          )}
        </AnimatePresence>
      </div>
    );

  if (!user && isInstalledApp)
    return (
      <Suspense fallback={<AppBootFallback />}>
        <AuthWelcomeAndroid
          onGoogleSignIn={handleGoogleSignIn}
          onOpenLegal={() => {
            window.history.pushState({}, "", "/legal");
            window.location.reload();
          }}
        />
      </Suspense>
    );

  if (!user)
    return (
      <>
        <Suspense fallback={<AppBootFallback />}>
          <LandingPage
            onLogin={handleLogin}
            onUpgrade={() => { sessionStorage.setItem('pendingUpgrade', '1'); handleLogin(); }}
            catalogSummary={catalogSummary}
            feedSummary={feedSummary}
            theme={theme}
            toggleTheme={toggleTheme}
          />
        </Suspense>
        <AnimatePresence>
          {showAuthModal && (
            <AuthModal
              onClose={closeAuthModal}
              onGoogleSignIn={handleGoogleSignIn}
              paperTitle={paperSignIn ? paperTitle(paperSignIn) : topicSignIn ? `${topicSignIn.topic} questions` : undefined}
              signInLead={topicSignIn ? "One tap with your Google account. The questions open as soon as you are in." : undefined}
            />
          )}
        </AnimatePresence>
      </>
    );

  // ── Main Render ─────────────────────────────────────────────────────────────


  const mobilePrimaryNav = [
    {
      id: "explore",
      label: "Home",
      icon: "explore" as const,
      active: ["home", "commission", "exam-detail"].includes(view),
      onClick: () => setView("home"),
    },
    {
      id: "bank",
      label: "Papers",
      icon: "bank" as const,
      active: view === "browse",
      onClick: () => openQuestionBankHome(),
    },
    {
      id: "battle",
      label: "Battle",
      icon: "battle" as const,
      active: view === "battle",
      onClick: () => setView("battle"),
    },
    {
      id: "progress",
      label: "Progress",
      icon: "progress" as const,
      active: ["dashboard", "leaderboard", "badges"].includes(view),
      onClick: () => setView("dashboard"),
    },
    {
      id: "saved",
      label: "Saved",
      icon: "saved" as const,
      active: view === "bookmarks",
      onClick: () => setView("bookmarks"),
    },
  ];
  const examFocusMode = view === "mock";
  const practiceFocusMode = view === "practice";
  const copilotFocusMode = view === "ai-copilot";
  const showDesktopSidebar = !isMobileLayout && !examFocusMode && !desktopSidebarHidden;
  const showCollapsedSidebarRail = !isMobileLayout && !examFocusMode && desktopSidebarHidden;
  const showMobileAppChrome = isMobileLayout && !examFocusMode && !practiceFocusMode && !copilotFocusMode && !showOnboarding;
  // Promotional overlays (install banner, launch offer) wait until the student has
  // finished onboarding, is not in the middle of practice, an exam or the AI copilot,
  // has no other dialog open, and has already answered some questions.
  const promotionsAllowed = Boolean(user) && !showOnboarding && !showPremiumModal
    && !examFocusMode && !practiceFocusMode && !copilotFocusMode;
  const promptAnswered = userStats.totalAnswered || 0;
  const userCommission = (() => {
    if (!user) return null;
    try { return localStorage.getItem(`pyq_targetcommission_${user.uid}`) || null; } catch { return null; }
  })();
  const showMobileBottomNav = showMobileAppChrome && !mobileNavOpen;

  return (
    <ToastProvider>
      <div
        className={`app-shell${showDesktopSidebar ? "" : " app-shell-sidebar-hidden"}${examFocusMode ? " app-shell-exam-focus" : ""}${practiceFocusMode ? " app-shell-practice-focus" : ""}${copilotFocusMode ? " app-shell-copilot-focus" : ""}`}
        style={{ display: "flex", flexDirection: "column", height: "100dvh", minHeight: "100dvh", overflow: "hidden", color: "var(--text)" }}
      >
        {showComingSoon && <ComingSoonModal onClose={() => setShowComingSoon(false)} />}
        {examSubmitting && (
          <ExamGradingOverlay questionCount={examSession?.totalCount ?? examSession?.questions.length ?? 0} />
        )}
        {pendingExamNavigation && (
          <LeaveExamModal
            onStay={stayInExam}
            onLeave={leaveExam}
          />
        )}
        {editQuestion && (
          <EditQuestionModal
            question={editQuestion}
            onClose={() => setEditQuestion(null)}
            onSaved={async () => { setEditQuestion(null); await fetchData(); }}
            onDeleted={() => { setEditQuestion(null); void fetchData(); }}
          />
        )}

        {showOnboarding && user && (
          <FirstRunFlow
            firstName={(user.displayName ?? "").trim().split(/\s+/)[0] || "there"}
            catalog={catalogSummary?.commissions}
            fallbackCommissions={Object.keys(commissionMap)}
            initialCommission={(() => {
              try {
                return localStorage.getItem(`pyq_targetcommission_selected_${user.uid}`) === "true"
                  ? localStorage.getItem(`pyq_targetcommission_${user.uid}`)
                  : null;
              } catch { return null; }
            })()}
            onChooseBoard={(commission) => {
              try {
                localStorage.setItem(`pyq_targetcommission_${user.uid}`, commission);
                localStorage.setItem(`pyq_targetcommission_selected_${user.uid}`, "true");
              } catch { /* storage blocked */ }
              phCapture("first_run_board_selected", { commission });
            }}
            onStartQuickTest={(commission) => {
              try { localStorage.setItem(FIRST_RUN_KEY(user.uid), "quick-test"); } catch { /* storage blocked */ }
              setShowOnboarding(false);
              phCapture("quick_test_started", { commission });
              void startDailyPractice(commission, "quick-test");
            }}
            onExplore={() => {
              try { localStorage.setItem(FIRST_RUN_KEY(user.uid), "explore"); } catch { /* storage blocked */ }
              setShowOnboarding(false);
              setHomeRefreshKey((k) => k + 1);
              phCapture("first_run_explore");
            }}
          />
        )}

        {/* ── Mobile Top Bar ─────────────────────────────────────────────────── */}
        {showMobileAppChrome && (
          <div className="app-topbar">
            <div
              style={{
                height: 60,
                display: "flex",
                alignItems: "center",
                gap: 20,
                padding: "0 18px",
              }}
            >
              <div
                onClick={() => setView("home")}
                style={{ display: "flex", alignItems: "center", gap: 11, fontWeight: 800, fontSize: 18, color: "var(--text)", cursor: "pointer", userSelect: "none", flexShrink: 0 }}
              >
                <img src="/pwa-192x192.png" alt="" width="40" height="40" aria-hidden="true" style={{ borderRadius: 11 }} />
                <div>
                  <div style={{ lineHeight: 1, letterSpacing: -0.3 }}>
                    Pariksha<span style={{ color: "#14b8a6" }}>GPT</span>
                  </div>
                </div>
              </div>

              <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 12 }}>

                {dataLoading && (
                  <Spinner size={15} color={C.accent} />
                )}

                <button
                  type="button"
                  ref={mobileMenuButtonRef}
                  onClick={() => setMobileNavOpen(true)}
                  style={{
                    width: 42,
                    height: 42,
                    borderRadius: 13,
                    border: "1px solid var(--border)",
                    background: "var(--bg-alt)",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    color: "var(--text)",
                    cursor: "pointer",
                  }}
                  aria-label="Open navigation"
                >
                  <Menu style={{ width: 19, height: 19 }} />
                </button>

                <div
                  onClick={() => setView("profile")}
                  style={{
                    width: 40, height: 40, borderRadius: "50%",
                    background: "linear-gradient(135deg, #0f6cbd, #3b82f6)",
                    color: "white", display: "flex", alignItems: "center",
                    justifyContent: "center", fontWeight: 700, fontSize: 14,
                    overflow: "hidden", flexShrink: 0, cursor: "pointer",
                    boxShadow: "0 10px 24px -16px rgba(15,108,189,0.6)",
                  }}
                >
                  <Avatar src={user.photoURL} name={user.displayName || user.email} size={40} motion="idle" />
                </div>
              </div>
            </div>

            {topSearchConfig && (
              <div className="mobile-search-row">
                <div style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  padding: "0 12px",
                  background: "var(--bg-alt)",
                  borderRadius: 16,
                  width: "100%",
                  height: 44,
                  color: "var(--text-tert)",
                  border: "1px solid var(--border)",
                }}>
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ flexShrink: 0 }}>
                    <circle cx="11" cy="11" r="7" />
                    <path d="m21 21-4.3-4.3" />
                  </svg>
                  <input
                    type="text"
                    value={topSearchConfig.value}
                    onChange={(event) => topSearchConfig.onChange(event.target.value)}
                    placeholder={topSearchConfig.placeholder}
                    style={{
                      flex: 1,
                      border: "none",
                      background: "transparent",
                      outline: "none",
                      color: "var(--text)",
                      fontSize: 14,
                      fontFamily: "inherit",
                    }}
                  />
                </div>
              </div>
            )}
          </div>
        )}
        {/* ── End Top Bar ─────────────────────────────────────────────────────── */}

        <Sheet open={showMobileAppChrome && mobileNavOpen} onOpenChange={setMobileNavOpen}>
          <SheetContent
            side="left"
            showCloseButton={false}
            aria-describedby={undefined}
            className="nav-drawer-sheet nav-drawer-surface gap-0 overflow-y-auto border-r-0 p-0"
            overlayClassName="mobile-drawer-backdrop nav-drawer-overlay"
            onCloseAutoFocus={(event) => {
              // the menu button lives outside the sheet, so hand focus back to it
              event.preventDefault();
              mobileMenuButtonRef.current?.focus({ preventScroll: true });
            }}
          >
            <SheetTitle className="sr-only">Menu</SheetTitle>
              <PlatformNavbar
                user={user}
                view={view}
                commissionMap={commissionMap}
                dataLoading={dataLoading}
                streak={userStats.streak}
                xp={userStats.xp}
                examDropdownOpen={examDropdownOpen}
                setExamDropdownOpen={setExamDropdownOpen}
                dropdownHoveredCommission={dropdownHoveredCommission}
                setDropdownHoveredCommission={setDropdownHoveredCommission}
                selectedCommission={selectedCommission}
                selectedExamType={selectedExamType}
                selectedYear={selectedYear}
                setView={setView}
                openQuestionBankHome={openQuestionBankHome}
                openCommission={openCommission}
                openExam={openExam}
                openPatternPractice={() => setView("pattern-practice")}
                onOpenFeed={() => {
                  openFeed();
                  setMobileNavOpen(false);
                }}
                handleLogout={handleLogout}
                onComingSoon={() => setShowComingSoon(true)}
                mode="drawer"
                onNavigate={() => setMobileNavOpen(false)}
                theme={theme}
                toggleTheme={toggleTheme}
                isPremium={realIsPremium}
                onOpenPremium={() => { setPremiumModalPlan('yearly'); setShowPremiumModal(true); }}
                showCurrentAffairs={showCurrentAffairs}
              />
          </SheetContent>
        </Sheet>

        {/* ── Body: sidebar + content ─────────────────────────────────────────── */}
        <div className="app-frame" style={{ flex: 1, overflow: "hidden" }}>
          {showCollapsedSidebarRail && (
            <aside className="nav-sidebar-rail" aria-label="Collapsed navigation">
              <button
                type="button"
                className="nav-rail-button"
                onClick={toggleDesktopSidebar}
                aria-label="Expand sidebar"
                title="Expand sidebar"
              >
                <PanelLeftOpen style={{ width: 17, height: 17 }} />
              </button>
              <button
                type="button"
                className="nav-rail-brand"
                onClick={() => setView("home")}
                aria-label="Go home"
                title="Home"
              >
                <img src="/pwa-192x192.png" alt="" width="28" height="28" aria-hidden="true" />
              </button>
            </aside>
          )}

          {showDesktopSidebar && (
            <div className="nav-sidebar">
              <PlatformNavbar
                user={user}
                view={view}
                commissionMap={commissionMap}
                dataLoading={dataLoading}
                streak={userStats.streak}
                xp={userStats.xp}
                examDropdownOpen={examDropdownOpen}
                setExamDropdownOpen={setExamDropdownOpen}
                dropdownHoveredCommission={dropdownHoveredCommission}
                setDropdownHoveredCommission={setDropdownHoveredCommission}
                selectedCommission={selectedCommission}
                selectedExamType={selectedExamType}
                selectedYear={selectedYear}
                setView={setView}
                openQuestionBankHome={openQuestionBankHome}
                openCommission={openCommission}
                openExam={openExam}
                openPatternPractice={() => setView("pattern-practice")}
                onOpenFeed={() => openFeed()}
                handleLogout={handleLogout}
                onComingSoon={() => setShowComingSoon(true)}
                theme={theme}
                toggleTheme={toggleTheme}
                isPremium={realIsPremium}
                onOpenPremium={() => { setPremiumModalPlan('yearly'); setShowPremiumModal(true); }}
                showCurrentAffairs={showCurrentAffairs}
                onToggleSidebar={toggleDesktopSidebar}
              />
            </div>
          )}

          {/* Content column */}
          <div className="app-content-scroll">
            <div className="app-content-inner">
              <AnimatePresence mode="wait">
                <motion.div
                  key={view}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.15 }}
                >
                  {view === "ai-copilot" && (
                    <Suspense fallback={<ViewLoadingFallback label="Loading AI Copilot..." />}>
                      <AICopilotView
                        onBack={() => setView("home")}
                        setView={setView}
                        defaultCommission={selectedCommission}
                        isPremium={realIsPremium}
                        onOpenPremium={() => { setPremiumModalPlan('yearly'); setShowPremiumModal(true); }}
                      />
                    </Suspense>
                  )}
                  {view === "dashboard" && (
                    <Suspense fallback={<ViewLoadingFallback label="Loading progress..." skeleton={<ProgressPageSkeleton />} />}>
                      <DashboardView
                        user={user}
                        availableSubjects={availableSubjects}
                        commissionMap={commissionMap}
                        stats={userStats}
                        setView={setView}
                        openCommission={openCommission}
                        startPractice={startPractice}
                        onOpenFeed={openFeed}
                      />
                    </Suspense>
                  )}
                  {view === "feed" && (
                    <Suspense
                      fallback={
                        <ViewLoadingFallback label="Loading PYQ intelligence..." />
                      }
                    >
                      <FeedView
                        key={feedInitialSubject}
                        subjects={feedSummary?.subjects || []}
                        exams={feedSummary?.exams || []}
                        setView={setView}
                        startPractice={startPractice}
                        startTopicPractice={startTopicPractice}
                        initialSubject={feedInitialSubject}
                        feedLoading={feedLoading}
                        onRetryLoad={() => { void fetchFeedData({ background: false }); }}
                        isPremium={hasPremiumAccess}
                        freeCounts={feedSummary?.free_counts}
                        freePerTopic={feedSummary?.free_per_topic ?? 5}
                        onLockedTopic={(subject, topic) => {
                          phCapture("free_topic_locked_opened", { subject, topic });
                          setPremiumModalPlan("yearly");
                          setShowPremiumModal(true);
                        }}
                      />
                    </Suspense>
                  )}
                  {view === "badges" && (
                    <Suspense
                      fallback={<ViewLoadingFallback label="Loading badges..." />}
                    >
                      <BadgesView stats={userStats} />
                    </Suspense>
                  )}
                  {view === "leaderboard" && (
                    <Suspense
                      fallback={
                        <ViewLoadingFallback label="Loading leaderboard..." skeleton={<LeaderboardSkeleton />} />
                      }
                    >
                      <LeaderboardView stats={userStats} user={user} commissions={Object.keys(commissionMap)} />
                    </Suspense>
                  )}
                  {view === "referral" && (
                    <Suspense
                      fallback={
                        <ViewLoadingFallback label="Loading referrals..." />
                      }
                    >
                      <ReferralView
                        userId={user.uid}
                        displayName={user.displayName}
                        email={user.email}
                      />
                    </Suspense>
                  )}
                  {view === "legal" && (
                    <Suspense fallback={<ViewLoadingFallback label="Loading..." />}>
                      <LegalView setView={setView} />
                    </Suspense>
                  )}
                  {view === "battle" && user && (
                    <Suspense fallback={<ViewLoadingFallback label="Loading battle..." />}>
                      <BattleView
                        userId={user.uid}
                        firstName={user.displayName?.trim().split(/\s+/)[0] || "You"}
                        setView={setView}
                      />
                    </Suspense>
                  )}
                  {view === "current-affairs" && (
                    <Suspense fallback={<ViewLoadingFallback label="Loading current affairs..." />}>
                      <CurrentAffairsView
                        signedIn={Boolean(user)}
                        setView={setView}
                        isPremium={hasPremiumAccess}
                        commission={userCommission}
                        onPractiseTopic={(subject, topic) => { void startTopicPractice(subject, topic); }}
                      />
                    </Suspense>
                  )}
                  {view === "sprint" && user && (
                    <Suspense fallback={<ViewLoadingFallback label="Loading Sprint..." />}>
                      <SprintApp
                        embedded
                        onBack={() => {
                          if (historyPushCountRef.current > 0) window.history.back();
                          else setView("home");
                        }}
                      />
                    </Suspense>
                  )}
                  {view === "study-hall" && user && (
                    <Suspense fallback={<ViewLoadingFallback label="Loading Study Hall..." />}>
                      <StudyHallView userId={user.uid} setView={setView} />
                    </Suspense>
                  )}
                  {view === "study-material" && (
                    <Suspense fallback={<ViewLoadingFallback label="Loading study material..." />}>
                      <StudyMaterialView
                        user={user}
                        setView={setView}
                        onOpenAuth={() => setShowAuthModal(true)}
                        onShowToast={showToast}
                      />
                    </Suspense>
                  )}
                  {view === "premium" && (
                    <Suspense fallback={<ViewLoadingFallback label="Loading premium..." />}>
                      <PremiumView
                        isPremium={realIsPremium}
                        onUpgrade={(plan?: import('./lib/pricing').PremiumPlanKey) => { setPremiumModalPlan(plan ?? 'yearly'); setShowPremiumModal(true); }}
                        catalogSummary={catalogSummary}
                      />
                    </Suspense>
                  )}
                  {view === "home" && (
                    <Suspense fallback={<ViewLoadingFallback label="Loading home..." />}>
                      <HomeView
                        key={homeRefreshKey}
                        currentAffairs={caStatus && showCurrentAffairs ? (
                          <>
                            <CurrentAffairsHomeCard
                              status={caStatus}
                              onOpen={() => { phCapture("ca_home_card_clicked", { latest: caStatus.latest }); setView("current-affairs"); }}
                            />
                            {user ? <CaNotify commission={userCommission} lang="en" place="home" /> : null}
                          </>
                        ) : null}
                        catalogSummary={catalogSummary}
                        commissionMap={commissionMap}
                        openCommission={openCommission}
                        openExam={openExam}
                        startPractice={startPractice}
                        startCommissionPractice={startCommissionPractice}
                        startDailyPractice={startDailyPractice}
                        dailyDoneAction={(commission) => {
                          const weak = readDailyInsight(user?.uid ?? "", commission)?.weakest?.subject ?? null;
                          if (!realIsPremium) {
                            return {
                              label: `Unlock all ${commission} papers`,
                              detail: weak
                                ? `Your weak area is ${weak}. Premium opens every ${commission} paper to practise it.`
                                : `Premium opens every ${commission} paper, subject by subject.`,
                              run: () => {
                                phCapture("premium_modal_shown", { trigger: "home_daily_done", subject: weak });
                                setPremiumModalPlan("yearly");
                                setShowPremiumModal(true);
                              },
                            };
                          }
                          return weak
                            ? {
                                label: `Practise ${weak}`,
                                detail: `Your weak area is ${weak}. 20 more questions will help.`,
                                run: () => { void startCommissionPractice(commission, 20, { subject: weak }); },
                              }
                            : {
                                label: "Practise 20 more",
                                detail: `Want more today? Practise extra ${commission} questions.`,
                                run: () => { void startCommissionPractice(commission, 20); },
                              };
                        }}
                        setView={setView}
                        openQuestionBankHome={openQuestionBankHome}
                        openFeedWithSubject={openFeed}
                        stats={userStats}
                        userDisplayName={user?.displayName ?? null}
                        userId={user?.uid ?? ""}
                      />
                    </Suspense>
                  )}
                  {view === "commission" && (
                    <Suspense fallback={<ViewLoadingFallback label="Loading commission..." />}>
                      <CommissionView
                        selectedCommission={selectedCommission}
                        commissionMap={commissionMap}
                        searchQuery={catalogSearchQuery}
                        setView={setView}
                        openExam={openExam}
                        startPractice={startPractice}
                        startMockExam={startMockExam}
                        setSelectedExamName={setSelectedExamName}
                        setSelectedExamType={setSelectedExamType}
                        setSelectedYear={setSelectedYear}
                        isLocked={isLocked}
                        onLockedClick={() => setView("premium")}
                        isLoading={Boolean(loadingCommissions[selectedCommission])}
                        onRetryLoad={() => { void loadCommissionCatalog(selectedCommission); }}
                      />
                    </Suspense>
                  )}
                  {view === "exam-detail" && (
                    <Suspense
                      fallback={
                        <ViewLoadingFallback label="Loading exam details..." />
                      }
                    >
                      <ExamDetailView
                        selectedCommission={selectedCommission}
                        selectedExamType={selectedExamType}
                        selectedExamName={selectedExamName}
                        selectedYear={selectedYear}
                        setSelectedYear={setSelectedYear}
                        commissionMap={commissionMap}
                        examPaperManifest={examPaperManifest}
                        examPaperLoading={examPaperLoading}
                        selectedPaperId={selectedPaperId}
                        selectedShiftLabel={selectedShiftLabel}
                        setSelectedPaperId={setSelectedPaperId}
                        setSelectedShiftLabel={setSelectedShiftLabel}
                        weightage={weightage}
                        examQuestionCount={examQuestionCount}
                        examLoading={examLoading}
                        subjectBreakdownLoading={subjectBreakdownLoading}
                        startPractice={startPractice}
                        startMockExam={startMockExam}
                        browseWithFilters={browseWithFilters}
                        setView={setView}
                        isLocked={isLocked}
                        onLockedClick={() => setView("premium")}
                        setExamSession={setExamSession}
                        setExamTimer={setExamTimer}
                      />
                    </Suspense>
                  )}
                  {view === "practice" && (
                    <Suspense
                      fallback={
                        <ViewLoadingFallback label="Loading practice workspace..." />
                      }
                    >
                      <PracticeView
                        practiceQueue={practiceQueue}
                        practiceIndex={practiceIndex}
                        practiceAnswered={practiceAnswered}
                        practiceSelectedOption={practiceSelectedOption}
                        practiceAnswerLoading={practiceAnswerLoading}
                        practiceExplanationLoading={practiceExplanationLoading}
                        practiceInitLoading={practiceInitLoading}
                        practiceInitMessage={practiceInitMessage}
                        practiceLoadProgress={practiceLoadProgress}
                        practiceSubject={practiceSubject}
                        practiceTopic={practiceTopic}
                        selectedExamName={selectedExamName}
                        selectedExamType={selectedExamType}
                        selectedYear={selectedYear}
                        examOutline={examOutline}
                        currentPracticeQ={currentPracticeQ}
                        onFlagQuestion={setFlagQuestion}
                        handleAnswerSelect={handleAnswerSelect}
                        nextPracticeQuestion={nextPracticeQuestion}
                        prevPracticeQuestion={prevPracticeQuestion}
                        jumpToPracticeQuestion={jumpToPracticeQuestion}
                        retryLoadMore={() => {
                          void loadMorePracticeQuestions();
                        }}
                        hasMoreQuestions={practiceHasMore}
                        loadingMoreQuestions={practiceBatchLoading}
                        loadMoreError={practiceLoadMoreError}
                        startPractice={startPractice}
                        setView={setView}
                        sessionAnswers={practiceSessionAnswers}
                        backView={practiceBackView}
                        bookmarkedIds={bookmarkIdsRef.current}
                        onToggleBookmark={toggleBookmarkQ}
                        sessionKind={practiceSessionMeta.kind}
                        streak={userStats.streak}
                        onPracticeMore={practiceSessionMeta.commission
                          ? () => { void startCommissionPractice(practiceSessionMeta.commission as string, 20); }
                          : undefined}
                        sessionCommission={practiceSessionMeta.commission}
                        userId={user?.uid ?? ""}
                        isPremium={realIsPremium}
                        freeSample={
                          practiceFreeSample && selectedExamName === `${practiceFreeSample.subject} :: ${practiceFreeSample.topic}`
                            ? practiceFreeSample
                            : null
                        }
                        onUpgrade={(subject) => {
                          phCapture("premium_modal_shown", { trigger: practiceFreeSample ? "free_topic_result" : "daily_result", subject });
                          setPremiumModalPlan("yearly");
                          setShowPremiumModal(true);
                        }}
                        onPracticeSubject={practiceSessionMeta.commission
                          ? (subject) => { void startCommissionPractice(practiceSessionMeta.commission as string, 20, { subject }); }
                          : undefined}
                      />
                    </Suspense>
                  )}
                  {view === "mock" && examSession && (
                    <Suspense fallback={<ViewLoadingFallback label="Loading exam mode..." />}>
                      <MockView
                        examSession={examSession}
                        setExamSession={setExamSession}
                        examTimer={examTimer}
                        finishExam={finishExam}
                        loadMoreQuestions={() => {
                          void loadMoreMockQuestions();
                        }}
                        loadingMoreQuestions={mockBatchLoading}
                        loadMoreError={mockLoadMoreError}
                      />
                    </Suspense>
                  )}
                  {view === "results" && examSession && (
                    <Suspense fallback={<ViewLoadingFallback label="Loading results..." />}>
                      <ResultsView
                        examSession={examSession}
                        examTimer={examTimer}
                        setExamSession={setExamSession}
                        setView={setView}
                      />
                    </Suspense>
                  )}
                  {view === "results-review" && examSession && (
                    <Suspense fallback={<ViewLoadingFallback label="Loading question review..." />}>
                      <ResultsQuestionReviewPage
                        examSession={examSession}
                        loadMoreResults={loadMoreResultQuestions}
                        setView={setView}
                      />
                    </Suspense>
                  )}
                  {view === "browse" && (
                    <Suspense
                      fallback={
                        <ViewLoadingFallback label="Loading question browser..." />
                      }
                    >
                      <BrowseView
                        examYearQs={examYearQs}
                        filteredQs={filteredQs}
                        examIsLocked={isLocked(selectedExamName, selectedYear, selectedCommission)}
                        onLockedClick={() => setView("premium")}
                        totalCount={examQuestionCount}
                        hasMore={Boolean(
                          examPageState[selectedExamCacheKey]?.hasMore
                        )}
                        loadingMore={Boolean(
                          examPageState[selectedExamCacheKey]?.loading
                        )}
                        loadError={examPageState[selectedExamCacheKey]?.error || null}
                        selectedExamName={selectedExamName}
                        selectedExamType={selectedExamType}
                        selectedYear={selectedYear}
                        showPicker={browsePickerOpen}
                        setShowPicker={setBrowsePickerOpen}
                        catalogSearchQuery={catalogSearchQuery}
                        filterSubject={filterSubject}
                        filterTopic={filterTopic}
                        filterSubtopic={filterSubtopic}
                        searchQuery={searchQuery}
                        catalogSummary={catalogSummary}
                        setSearchQuery={setSearchQuery}
                        setFilterSubject={setFilterSubject}
                        setFilterTopic={setFilterTopic}
                        setFilterSubtopic={setFilterSubtopic}
                        setSelectedQuestion={setSelectedQuestion}
                        setView={setView}
                        commissionMap={commissionMap}
                        examLoading={examLoading}
                        onPickCommission={openCommission}
                        loadMoreQuestions={() => {
                          void loadMoreExamQuestions(
                            selectedExamName,
                            selectedYear,
                            20,
                            {
                              paperId: selectedPaperId,
                              shiftLabel: selectedShiftLabel,
                            }
                          );
                        }}
                      />
                    </Suspense>
                  )}
                  {view === "report" && (
                    <Suspense
                      fallback={<ViewLoadingFallback label="Loading report..." />}
                    >
                      <ReportView
                        selectedExamType={selectedExamType}
                        selectedExamName={selectedExamName}
                        selectedYear={selectedYear}
                        examYearQs={examYearQs}
                        reportData={reportData}
                        reportLoading={reportLoading}
                        reportError={reportError}
                        chatMessages={chatMessages}
                        chatInput={chatInput}
                        setChatInput={setChatInput}
                        chatLoading={chatLoading}
                        generateReport={generateReport}
                        sendChatMessage={sendChatMessage}
                        setView={setView}
                      />
                    </Suspense>
                  )}
                  {view === "pattern-practice" && (
                    <Suspense
                      fallback={
                        <ViewLoadingFallback label="Loading pattern practice..." />
                      }
                    >
                      <PatternPracticeView
                        setView={setView}
                        backView="dashboard"
                      />
                    </Suspense>
                  )}
                  {view === "profile" && (
                    <Suspense
                      fallback={<ViewLoadingFallback label="Loading profile..." />}
                    >
                      <ProfileView
                        user={user}
                        stats={userStats}
                        commissionMap={commissionMap}
                        handleLogout={handleLogout}
                        isPremium={isPremium}
                        onUpgrade={() => setShowPremiumModal(true)}
                        setView={setView}
                      />
                    </Suspense>
                  )}
                  {view === "bookmarks" && (
                    <Suspense
                      fallback={<ViewLoadingFallback label="Loading bookmarks..." />}
                    >
                      <BookmarksView
                        bookmarkMap={bookmarkMap}
                        onRemove={removeBookmarkQ}
                        onClearAll={clearAllBookmarks}
                        onPracticeAll={startBookmarksPractice}
                      />
                    </Suspense>
                  )}
                </motion.div>
              </AnimatePresence>

              {/* Global Error Toast — only show when logged in */}
              <AnimatePresence>
                {globalError && user && (
                  <motion.div
                    initial={{ opacity: 0, y: -20 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -20 }}
                    className="fixed top-20 left-1/2 -translate-x-1/2 z-[100] w-full max-w-xl px-4"
                  >
                    <div className="bg-rose-600 text-white p-4 rounded-2xl shadow-2xl flex items-center justify-between gap-4">
                      <div className="flex items-center gap-3">
                        <AlertCircle className="w-5 h-5 flex-shrink-0" />
                        <p className="text-sm font-medium">{globalError}</p>
                      </div>
                      <div className="flex items-center gap-2 flex-shrink-0">
                        <button
                          onClick={() => {
                            void fetchData();
                          }}
                          disabled={dataLoading}
                          className="px-3 py-1.5 bg-white/20 hover:bg-white/30 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 disabled:opacity-50"
                        >
                          {dataLoading ? (
                            <Spinner size={12} />
                          ) : (
                            <RotateCcw className="w-3 h-3" />
                          )}{" "}
                          Retry
                        </button>
                        <button
                          onClick={() => setGlobalError(null)}
                          className="p-1 hover:bg-white/20 rounded-lg"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Question Modal */}
              <AnimatePresence>
                {selectedQuestion && (
                  <QuestionModal
                    question={selectedQuestion}
                    onClose={() => setSelectedQuestion(null)}
                    onStartPractice={() => {
                      setSelectedQuestion(null);
                      startPractice(selectedExamName, selectedYear);
                    }}
                  />
                )}
              </AnimatePresence>
            </div>
            {/* end inner padding */}
          </div>
          {/* end content column */}
        </div>
        {/* end body grid */}

        {showMobileBottomNav && (
          <div className="mobile-bottom-nav">
            <div className="mobile-bottom-nav-grid">
              {mobilePrimaryNav.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="mobile-nav-item"
                  data-active={item.active}
                  onClick={item.onClick}
                  style={{
                    border: "none",
                    background: "transparent",
                    fontFamily: "inherit",
                    cursor: "pointer",
                  }}
                >
                  <AppNavIcon name={item.icon} />
                  <span>{item.label}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {flagQuestion && (
          <FlagQuestionModal
            question={flagQuestion}
            userId={user?.uid}
            onClose={() => setFlagQuestion(null)}
          />
        )}
        {showPremiumModal && (
          <PremiumGateModal
            freePaperLabel="one free paper per commission"
            initialPlan={premiumModalPlan}
            source={premiumTopicOffer ? "topic-page" : view}
            totalQuestions={catalogSummary?.total_questions}
            topicOffer={premiumTopicOffer
              ? { topic: premiumTopicOffer.topic, total: premiumTopicOffer.total ?? null, free: premiumTopicOffer.free ?? null }
              : undefined}
            onBackToFree={premiumTopicOffer?.from
              ? () => { window.location.assign(premiumTopicOffer.from as string); }
              : undefined}
            onClose={() => {
              const offered = premiumTopicOffer;
              setShowPremiumModal(false);
              setPremiumTopicOffer(null);
              // Paid in the popup: open the topic they came for.
              if (offered && hasPremiumAccess) void startTopicPractice(offered.subject, offered.topic);
            }}
          />
        )}
        {user && !isNativeRuntime && (
          <NotifyAsk
            enabled={promotionsAllowed && view === "home"}
            commission={userCommission}
            onShow={() => setNotifyAskShown(true)}
            onOpenChange={setNotifyAskOpen}
          />
        )}
        {user && (
          <ReviewPrompt
            blocked={showOnboarding || showPremiumModal || notifyAskOpen}
            exam={userCommission || ""}
          />
        )}
        {!isNativeRuntime && <PWAInstallBanner enabled={promotionsAllowed && promptAnswered >= 10} />}
        <PostLoginOfferPopup
          isPremium={realIsPremium}
          enabled={subscriptionLoaded && promotionsAllowed && view === "home" && promptAnswered >= 20 && !notifyAskShown}
          onOpenPremium={() => setView("premium")}
        />
        <AITutorChatDrawer
          isPremium={realIsPremium}
          onOpenPremium={() => { setPremiumModalPlan('yearly'); setShowPremiumModal(true); }}
          onOpenCopilot={() => {
            if (!realIsPremium) {
              setPremiumModalPlan('yearly');
              setShowPremiumModal(true);
            } else {
              setView("ai-copilot");
            }
          }}
          currentView={view}
        />
      </div>
    </ToastProvider>
  );
}
