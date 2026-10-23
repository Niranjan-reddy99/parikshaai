import { useState, useEffect, useRef, type ReactNode } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock3,
  Compass,
  Layers3,
  Menu,
  Moon,
  Play,
  ShieldCheck,
  Sparkles,
  Sun,
  Target,
  X,
} from "lucide-react";
import { StudyArtwork } from "../components/website/StudyArtwork";
import {
  AspirantScene,
  ClubAvatar,
} from "../components/website/ClubIllustrations";
import { SampleQuestion } from "../components/website/SampleQuestion";
import { WalkthroughVideo } from "../components/landing/WalkthroughVideo";
import type { CatalogSummary, FeedSummary } from "../types";
import {
  getLandingPricingFeatures,
  PREMIUM_OFFER,
  PREMIUM_PLANS,
} from "../lib/pricing";
import {
  PUBLIC_FAQS,
  PUBLIC_STUDY_NOTES,
  publicSchema,
} from "../lib/publicContent";
import { PUBLIC_PAGE_CONFIG, type PublicLandingPath } from "../lib/seoRoutes";
import "./website-redesign.css";

interface LandingPageProps {
  onLogin: () => void;
  onUpgrade: () => void;
  catalogSummary: CatalogSummary | null;
  feedSummary: FeedSummary | null;
  authLoading?: boolean;
  theme: "light" | "dark";
  toggleTheme: () => void;
}
const COMMISSIONS = [
  {
    key: "UPSC",
    label: "UPSC",
    full: "Union Public Service Commission",
    exams: ["Civil Services", "CDS", "CAPF", "NDA"],
    number: "01",
  },
  {
    key: "APPSC",
    label: "APPSC",
    full: "Andhra Pradesh Public Service Commission",
    exams: ["Group I", "Group II", "AEE"],
    number: "02",
  },
  {
    key: "TSPSC",
    label: "TGPSC / TSPSC",
    full: "Telangana Public Service Commission",
    exams: ["Group I", "Group II", "DAO", "AEE"],
    number: "03",
  },
  {
    key: "APSLPRB",
    label: "AP Police",
    full: "Andhra Pradesh Police Recruitment",
    exams: ["SI Prelims", "SI Mains"],
    number: "04",
  },
  {
    key: "TSLPRB",
    label: "TS Police",
    full: "Telangana Police Recruitment",
    exams: ["SI Prelims", "SI Mains"],
    number: "05",
  },
];
function getCatalogStats(catalogSummary: CatalogSummary | null) {
  return {
    totalQuestions: catalogSummary?.total_questions ?? 0,
    commissionCount:
      catalogSummary?.commissions?.length ??
      Object.keys(catalogSummary?.commission_map ?? {}).length,
    yearCount: 0,
    commissionMap: catalogSummary?.commission_map ?? {},
    summaryCommissions: catalogSummary?.commissions ?? [],
  };
}
function Brand() {
  return (
    <a href="/" className="web-brand" aria-label="ParikshaGPT home">
      <img
        src="/pwa-192x192.png?v=original-logo"
        width="34"
        height="34"
        alt=""
      />
      <span>
        Pariksha<span>GPT</span>
      </span>
    </a>
  );
}
function Reveal({
  children,
  className = "",
  id,
}: {
  children: ReactNode;
  className?: string;
  id?: string;
}) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element || typeof IntersectionObserver === "undefined") return;
    element.classList.add("web-reveal-ready");
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          element.dataset.revealed = "true";
          observer.disconnect();
        }
      },
      { threshold: 0.08 },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return (
    <section ref={ref} id={id} className={`web-section ${className}`}>
      {children}
    </section>
  );
}
export function LandingPage({
  onLogin,
  onUpgrade,
  catalogSummary,
  authLoading = false,
  theme,
  toggleTheme,
}: LandingPageProps) {
  const {
    totalQuestions,
    commissionCount,
    yearCount,
    commissionMap,
    summaryCommissions,
  } = getCatalogStats(catalogSummary);
  const landingPricingFeatures = getLandingPricingFeatures(totalQuestions);
  const summaryByCommission = new Map(
    summaryCommissions.map((item) => [
      item.commission.toUpperCase(),
      item.questions,
    ]),
  );
  const [publicPath, setPublicPath] = useState<PublicLandingPath>(() => {
    const path = window.location.pathname as PublicLandingPath;
    return PUBLIC_PAGE_CONFIG[path] ? path : "/";
  });
  const pageConfig = PUBLIC_PAGE_CONFIG[publicPath];
  const isLandingSectionPath =
    publicPath === "/pricing" || publicPath === "/exams";
  const heroConfig = isLandingSectionPath
    ? PUBLIC_PAGE_CONFIG["/"]
    : pageConfig;

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  useEffect(() => {
    if (!mobileMenuOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMobileMenuOpen(false);
        document.getElementById("landing-menu-toggle")?.focus();
      }
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [mobileMenuOpen]);
  useEffect(() => {
    const syncPath = () => {
      const path = window.location.pathname as PublicLandingPath;
      setPublicPath(PUBLIC_PAGE_CONFIG[path] ? path : "/");
    };
    window.addEventListener("popstate", syncPath);
    return () => window.removeEventListener("popstate", syncPath);
  }, []);

  useEffect(() => {
    document.title = pageConfig.metaTitle;
    let schema = document.querySelector<HTMLScriptElement>("#public-schema");
    if (!schema) {
      schema = document.createElement("script");
      schema.id = "public-schema";
      schema.type = "application/ld+json";
      document.head.appendChild(schema);
    }
    schema.textContent = JSON.stringify(publicSchema(publicPath));
    const setMeta = (selector: string, value: string) => {
      const el = document.querySelector<HTMLMetaElement>(selector);
      if (el) el.content = value;
    };
    setMeta('meta[name="description"]', pageConfig.description);
    setMeta('meta[property="og:title"]', pageConfig.ogTitle);
    setMeta('meta[property="og:description"]', pageConfig.ogDescription);
    setMeta('meta[name="twitter:title"]', pageConfig.ogTitle);
    setMeta('meta[name="twitter:description"]', pageConfig.ogDescription);

    const canonicalUrl = `https://parikshagpt.in${publicPath === "/" ? "" : publicPath}`;
    let canonical = document.querySelector<HTMLLinkElement>(
      'link[rel="canonical"]',
    );
    if (!canonical) {
      canonical = document.createElement("link");
      canonical.rel = "canonical";
      document.head.appendChild(canonical);
    }
    canonical.href = canonicalUrl;

    setMeta('meta[property="og:url"]', canonicalUrl);
  }, [pageConfig, publicPath]);

  useEffect(() => {
    if (!isLandingSectionPath) return;
    const targetId = publicPath === "/pricing" ? "pricing" : "commissions";
    window.requestAnimationFrame(() => {
      document.getElementById(targetId)?.scrollIntoView({ block: "start" });
    });
  }, [isLandingSectionPath, publicPath]);

  const [activeExam, setActiveExam] = useState("UPSC");
  const exam = COMMISSIONS.find((item) => item.key === activeExam)!;
  const knownCount = summaryByCommission.get(activeExam);
  const login = () => {
    if (!authLoading) onLogin();
  };
  return (
    <div className="web-redesign" data-theme={theme}>
      <a className="web-skip" href="#landing-main">
        Skip to content
      </a>
      <header className="web-header">
        <div className="web-wrap web-header-inner">
          <Brand />
          <nav className="web-desktop-nav" aria-label="Main navigation">
            <a href="/#how">The approach</a>
            <a href="/#features">Workspace</a>
            <a href="/#commissions">Exams</a>
            <a href="/#pricing">Pricing</a>
          </nav>
          <div className="web-header-actions">
            <button
              className="web-icon-button"
              onClick={toggleTheme}
              type="button"
              aria-label="Toggle theme"
            >
              {theme === "light" ? <Moon size={19} /> : <Sun size={19} />}
            </button>
            <button
              type="button"
              className="web-signin"
              disabled={authLoading}
              onClick={login}
            >
              Sign in <ArrowUpRight size={16} />
            </button>
            <button
              type="button"
              className="web-menu-button web-icon-button"
              id="landing-menu-toggle"
              aria-label={
                mobileMenuOpen ? "Close navigation" : "Open navigation"
              }
              aria-expanded={mobileMenuOpen}
              aria-controls="landing-mobile-menu"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            >
              {mobileMenuOpen ? <X /> : <Menu />}
            </button>
          </div>
        </div>
        {mobileMenuOpen && (
          <nav
            id="landing-mobile-menu"
            className="web-mobile-nav"
            aria-label="Mobile navigation"
          >
            {[
              ["The approach", "how"],
              ["Workspace", "features"],
              ["Exams", "commissions"],
              ["Pricing", "pricing"],
              ["Study notes", "study-notes"],
            ].map(([label, id]) => (
              <a
                key={id}
                href={`/#${id}`}
                onClick={() => setMobileMenuOpen(false)}
              >
                {label}
                <ArrowRight size={16} />
              </a>
            ))}
            <button type="button" disabled={authLoading} onClick={login}>
              Sign in
              <ArrowRight size={16} />
            </button>
          </nav>
        )}
      </header>
      <main id="landing-main" tabIndex={-1}>
        <section className="web-hero">
          <div className="web-wrap web-hero-grid">
            <div className="web-hero-copy">
              <div className="web-eyebrow">
                <span /> YOUR DAILY PRACTICE CLUB
              </div>
              <h1>
                {publicPath === "/" || isLandingSectionPath ? (
                  <>
                    Real exam papers.
                    <br />
                    Clearer thinking.
                    <br />
                    <em>Stronger preparation.</em>
                  </>
                ) : (
                  heroConfig.title
                )}
              </h1>
              <p>
                {publicPath === "/" || isLandingSectionPath
                  ? "Build your preparation around questions that actually appeared. Practise, understand your mistakes, and know what to work on next."
                  : heroConfig.description}
              </p>
              <div className="web-hero-actions">
                <button
                  type="button"
                  className="web-button"
                  disabled={authLoading}
                  onClick={login}
                >
                  {authLoading ? "Getting ready…" : "Start with a free paper"}
                  <ArrowRight size={18} />
                </button>
                <a href="#demo" className="web-text-button">
                  <span className="web-play">
                    <Play size={13} fill="currentColor" />
                  </span>
                  See how it works
                </a>
              </div>
              <div className="web-club-note">
                <div aria-hidden="true">
                  {[0, 1, 2].map((variant) => (
                    <ClubAvatar key={variant} variant={variant} />
                  ))}
                </div>
                <span>Curious minds. Serious goals.</span>
              </div>
              <div className="web-trust">
                <span>
                  <Check size={14} />
                  One free paper per commission
                </span>
                <span>
                  <Check size={14} />
                  No card needed
                </span>
              </div>
              {totalQuestions > 0 && (
                <div className="lp-catalog-summary web-catalog-stat">
                  <span className="web-stat-rule" />
                  <strong>
                    {totalQuestions.toLocaleString("en-IN")} official PYQs
                  </strong>
                  <span>One focused workspace.</span>
                </div>
              )}
            </div>
            <div className="web-hero-scene">
              <div className="web-scene-orbit" aria-hidden="true" />
              <div
                className="web-hero-art web-illustrated-avatar"
                aria-hidden="true"
              >
                <AspirantScene />
              </div>
              <div className="web-art-note" aria-hidden="true">
                <span>Small steps.</span>
                <span>Clearer understanding.</span>
                <svg viewBox="0 0 100 35">
                  <path
                    d="M3 9c36-16 72-3 87 18m-16-2 18 4-2-17"
                    stroke="currentColor"
                    strokeWidth="2"
                    fill="none"
                    strokeLinecap="round"
                  />
                </svg>
              </div>
              <SampleQuestion onStart={login} />
            </div>
          </div>
          <div className="web-wrap web-exam-strip">
            <span>MADE FOR YOUR EXAM</span>
            <div>
              {COMMISSIONS.map((item) => (
                <a key={item.key} href="#commissions">
                  {item.label}
                </a>
              ))}
            </div>
            <span className="web-strip-note">
              <ShieldCheck size={16} />
              Official-paper practice
            </span>
          </div>
        </section>
        {publicPath !== "/" && !isLandingSectionPath && (
          <Reveal className="web-wrap web-public-guide">
            <div>
              <div className="web-eyebrow">PARIKSHAGPT GUIDE</div>
              <h2>{pageConfig.panelTitle}</h2>
              <p>{pageConfig.panelCopy}</p>
            </div>
            <ul>
              {pageConfig.points.map((point) => (
                <li key={point}>
                  <CheckCircle2 size={18} />
                  {point}
                </li>
              ))}
            </ul>
          </Reveal>
        )}
        <Reveal id="how" className="web-wrap">
          <div className="web-section-heading">
            <div>
              <div className="web-eyebrow">A BETTER WAY TO PREPARE</div>
              <h2>
                Less scattered studying.
                <br />
                More <em>“now I get it.”</em>
              </h2>
            </div>
            <p>
              A useful study session does more than add to your question count.
              It gives your next session a direction.
            </p>
          </div>
          <div className="web-steps">
            {[
              {
                art: "practice" as const,
                number: "01",
                title: "Start with the real thing.",
                text: "Choose an official paper or a topic. Learn at your pace, or practise with the clock.",
              },
              {
                art: "review" as const,
                number: "02",
                title: "Find the reason behind it.",
                text: "Read the explanation. Connect the concept. Notice what made that option tempting.",
              },
              {
                art: "progress" as const,
                number: "03",
                title: "Make your next step count.",
                text: "Revisit mistakes and saved questions. Spend your study time where it matters.",
              },
            ].map((step) => (
              <article key={step.number} className="web-step">
                <div className="web-step-art">
                  <StudyArtwork variant={step.art} />
                  <span>{step.number}</span>
                </div>
                <h3>{step.title}</h3>
                <p>{step.text}</p>
              </article>
            ))}
          </div>
        </Reveal>
        <Reveal id="features" className="web-feature-section">
          <div className="web-wrap">
            <div className="web-section-heading">
              <div>
                <div className="web-eyebrow">EVERYTHING HAS A PURPOSE</div>
                <h2>
                  A study workspace.
                  <br />
                  <em>Made for focused preparation.</em>
                </h2>
              </div>
              <p>
                Bring practice, review and revision together. Keep your
                attention on the question in front of you.
              </p>
            </div>
            <div className="web-bento">
              <article className="web-bento-practice">
                <div className="web-feature-icon">
                  <BookOpen />
                </div>
                <span className="web-kicker">PRACTICE + EXAM MODE</span>
                <h3>
                  Your pace.
                  <br />
                  Then the exam’s pace.
                </h3>
                <p>
                  Learn with explanations in practice mode. Switch to a timed
                  paper when you’re ready to test your preparation.
                </p>
                <div className="web-mode-preview">
                  <div>
                    <span>
                      <BookOpen size={15} />
                      Practice
                    </span>
                    <strong>Understand the answer.</strong>
                    <small>Review as you go</small>
                  </div>
                  <div>
                    <span>
                      <Clock3 size={15} />
                      Exam
                    </span>
                    <strong>Put it to the test.</strong>
                    <small>Submit, score, then review</small>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={login}
                  disabled={authLoading}
                  className="web-text-button"
                >
                  Explore your first paper
                  <ArrowUpRight size={17} />
                </button>
              </article>
              <article className="web-bento-review">
                <div className="web-feature-icon">
                  <Layers3 />
                </div>
                <span className="web-kicker">EXPLANATION-LED REVIEW</span>
                <h3>Get past right or wrong.</h3>
                <p>
                  Understand the reasoning and recognise recurring question
                  patterns.
                </p>
                <div className="web-reason-note">
                  <LightbulbIcon />
                  <span>
                    <strong>A revision cue you can act on.</strong>Turn the
                    distinction you missed into something you remember.
                  </span>
                </div>
              </article>
              <article className="web-bento-progress">
                <div className="web-feature-icon">
                  <Target />
                </div>
                <span className="web-kicker">YOUR PROGRESS, IN CONTEXT</span>
                <h3>Give revision a direction.</h3>
                <p>
                  Use topic results, attempt history and bookmarks to decide
                  what deserves another look.
                </p>
                <div className="web-mini-path" aria-hidden="true">
                  <span>Attempt</span>
                  <ArrowRight size={15} />
                  <span>Review</span>
                  <ArrowRight size={15} />
                  <span>Revise</span>
                </div>
              </article>
            </div>
          </div>
        </Reveal>
        <Reveal id="commissions" className="web-wrap">
          <div className="web-section-heading">
            <div>
              <div className="web-eyebrow">YOUR EXAM. YOUR STARTING POINT.</div>
              <h2>
                One ambition.
                <br />
                <em>A path of your own.</em>
              </h2>
            </div>
            <p>
              From civil services to state recruitment. Check the live catalog
              for verified papers available for your exam.
            </p>
          </div>
          <div className="web-exam-explorer">
            <div
              className="web-exam-tabs"
              role="tablist"
              aria-label="Explore exam coverage"
            >
              {COMMISSIONS.map((item) => (
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeExam === item.key}
                  tabIndex={activeExam === item.key ? 0 : -1}
                  onKeyDown={(event) => {
                    const index = COMMISSIONS.findIndex(
                      (value) => value.key === activeExam,
                    );
                    const next =
                      event.key === "ArrowRight" || event.key === "ArrowDown"
                        ? (index + 1) % COMMISSIONS.length
                        : event.key === "ArrowLeft" || event.key === "ArrowUp"
                          ? (index + COMMISSIONS.length - 1) %
                            COMMISSIONS.length
                          : event.key === "Home"
                            ? 0
                            : event.key === "End"
                              ? COMMISSIONS.length - 1
                              : null;
                    if (next !== null) {
                      event.preventDefault();
                      setActiveExam(COMMISSIONS[next].key);
                      document
                        .getElementById(`web-exam-${COMMISSIONS[next].key}`)
                        ?.focus();
                    }
                  }}
                  aria-controls="web-exam-panel"
                  id={`web-exam-${item.key}`}
                  key={item.key}
                  onClick={() => setActiveExam(item.key)}
                >
                  <span>{item.number}</span>
                  {item.label}
                  <ArrowRight size={17} />
                </button>
              ))}
            </div>
            <div
              className="web-exam-panel"
              id="web-exam-panel"
              role="tabpanel"
              aria-labelledby={`web-exam-${activeExam}`}
            >
              <Compass size={36} strokeWidth={1.3} />
              <span className="web-kicker">MAKE YOUR PREPARATION SPECIFIC</span>
              <h3>{exam.full}</h3>
              <div className="web-exam-tags">
                {exam.exams.map((name) => (
                  <span key={name}>{name}</span>
                ))}
              </div>
              <p>
                {knownCount
                  ? `${knownCount.toLocaleString("en-IN")} verified questions in the current catalog.`
                  : "Explore the catalog to see currently available papers and years."}
              </p>
              <button
                type="button"
                className="web-button"
                onClick={login}
                disabled={authLoading}
              >
                Browse {exam.label} papers
                <ArrowRight size={17} />
              </button>
            </div>
          </div>
        </Reveal>
        <Reveal id="study-notes" className="web-library-section">
          <div className="web-wrap">
            <div className="web-section-heading">
              <div>
                <div className="web-eyebrow">KEEP GOOD NOTES CLOSE</div>
                <h2>
                  A little less searching.
                  <br />
                  <em>A little more revising.</em>
                </h2>
              </div>
              <a href="/study-material" className="web-text-button">
                Visit the study library
                <ArrowUpRight size={18} />
              </a>
            </div>
            <div className="web-library-grid">
              {PUBLIC_STUDY_NOTES.slice(0, 5).map((note, i) => (
                <a
                  className="web-notebook"
                  href={`/study-material?material=${note.id}`}
                  key={note.id}
                  aria-label={`Open ${note.title}`}
                >
                  <span
                    className={`web-notebook-cover web-notebook-${i}`}
                    aria-hidden="true"
                  >
                    <span className="web-notebook-line" />
                    <small>PARIKSHA / REVISION SERIES</small>
                    <strong>{note.shortTitle}</strong>
                    <svg viewBox="0 0 120 90">
                      <circle cx="60" cy="45" r="29" />
                      <ellipse
                        cx="60"
                        cy="45"
                        rx="43"
                        ry="16"
                        transform={`rotate(${i * 24 + 15} 60 45)`}
                      />
                      <path d="M20 70 100 20M28 20l64 50" />
                    </svg>
                    <span>STUDY · CONNECT · REVISE</span>
                  </span>
                  <h3>{note.shortTitle}</h3>
                  <p>{note.detail}</p>
                  <span className="web-notebook-link">
                    Open notes <ArrowUpRight size={15} />
                  </span>
                </a>
              ))}
            </div>
          </div>
        </Reveal>
        <Reveal id="demo" className="web-wrap web-demo">
          <div>
            <div className="web-eyebrow">TAKE A LOOK INSIDE</div>
            <h2>
              Before your first paper,
              <br />
              <em>find your way around.</em>
            </h2>
            <p>
              See how to choose a paper, practise questions and review an
              attempt.
            </p>
            <a href="#landing-main" className="web-text-button">
              Try the sample question
              <ArrowRight size={17} />
            </a>
          </div>
          <WalkthroughVideo />
        </Reveal>
        <Reveal id="pricing" className="web-wrap">
          <div className="web-section-heading web-heading-center">
            <div className="web-eyebrow">ROOM TO GROW</div>
            <h2>
              Start free.
              <br />
              <em>Go further when you’re ready.</em>
            </h2>
            <p>
              Explore a free paper per available commission. Choose more access
              when it fits your preparation.
            </p>
          </div>
          <div className="web-pricing-grid">
            <article className="web-price-card">
              <span className="web-kicker">GET TO KNOW THE WORKSPACE</span>
              <h3>Start exploring</h3>
              <div className="web-price">Free</div>
              <p>A real first step, with no card needed.</p>
              <button
                className="web-button web-button-outline"
                type="button"
                onClick={login}
                disabled={authLoading}
              >
                Start free
                <ArrowRight size={17} />
              </button>
              <ul>
                {[
                  "One free paper per available commission",
                  "Practice and exam modes for that paper",
                  "Up to 100 bookmarks",
                ].map((item) => (
                  <li key={item}>
                    <Check size={16} />
                    {item}
                  </li>
                ))}
              </ul>
            </article>
            {(["half_yearly", "yearly"] as const).map((key) => {
              const plan = PREMIUM_PLANS[key];
              return (
                <article
                  key={key}
                  className={`web-price-card ${key === "yearly" ? "is-featured" : ""}`}
                >
                  <span className="web-kicker">
                    {key === "yearly" ? "A LONGER RUNWAY" : "BUILD YOUR RHYTHM"}
                  </span>
                  <h3>{plan.label}</h3>
                  <div className="web-price">
                    {plan.price}
                    <s>{plan.originalPrice}</s>
                  </div>
                  <p>
                    {plan.subtext} · {plan.savings}
                  </p>
                  <button
                    type="button"
                    className="web-button"
                    onClick={onUpgrade}
                  >
                    {plan.cta}
                    <ArrowRight size={17} />
                  </button>
                  <ul>
                    {landingPricingFeatures.slice(0, 5).map((item) => (
                      <li key={item}>
                        <Check size={16} />
                        {item}
                      </li>
                    ))}
                  </ul>
                </article>
              );
            })}
          </div>
          <p className="web-pricing-note">
            <ShieldCheck size={16} />
            {PREMIUM_OFFER.note} Current prices are shown above.
          </p>
        </Reveal>
        <Reveal id="faq" className="web-wrap web-faq">
          <div>
            <div className="web-eyebrow">A FEW THINGS TO KNOW</div>
            <h2>
              Good questions.
              <br />
              <em>Clear answers.</em>
            </h2>
            <p>Still wondering about something?</p>
            <a href="mailto:support@parikshagpt.in" className="web-text-button">
              Talk to us
              <ArrowUpRight size={17} />
            </a>
          </div>
          <div>
            {PUBLIC_FAQS.map((item) => (
              <details key={item.q}>
                <summary>
                  {item.q}
                  <ChevronDown size={18} />
                </summary>
                <p>{item.a}</p>
              </details>
            ))}
          </div>
        </Reveal>
        <section className="web-final">
          <div className="web-wrap web-final-inner">
            <div>
              <span className="web-eyebrow">
                ONE QUESTION IS A GOOD BEGINNING
              </span>
              <h2>
                Your next chapter
                <br />
                starts with <em>one good session.</em>
              </h2>
              <button
                type="button"
                className="web-button"
                onClick={login}
                disabled={authLoading}
              >
                Find your first paper
                <ArrowRight size={18} />
              </button>
            </div>
            <StudyArtwork variant="review" />
          </div>
        </section>
      </main>
      <footer className="web-footer web-wrap">
        <div className="web-footer-top">
          <div>
            <Brand />
            <p>
              Real papers. Clear explanations.
              <br />A more focused way to prepare.
            </p>
            <span>Made for aspirants, one question at a time.</span>
          </div>
          <div>
            <h3>Explore</h3>
            <a href="/#features">Workspace</a>
            <a href="/exams">Exams</a>
            <a href="/pricing">Pricing</a>
            <a href="/study-material">Study library</a>
          </div>
          <div>
            <h3>Your exam</h3>
            <a href="/upsc-pyq">UPSC</a>
            <a href="/appsc-pyq">APPSC</a>
            <a href="/tspsc-pyq">TGPSC / TSPSC</a>
            <a href="/police-si-pyq">Police SI</a>
          </div>
          <div>
            <h3>Here to help</h3>
            <a href="/contact">Contact</a>
            <a href="/legal">Privacy & terms</a>
            <a href="mailto:support@parikshagpt.in">support@parikshagpt.in</a>
            <a
              href="https://www.youtube.com/@parikshagpt"
              target="_blank"
              rel="noopener noreferrer"
            >
              YouTube
              <ArrowUpRight size={13} />
            </a>
          </div>
        </div>
        <div className="web-footer-bottom">
          <span>© {new Date().getFullYear()} ParikshaGPT</span>
          <span>Practice with purpose.</span>
        </div>
      </footer>
    </div>
  );
}
function LightbulbIcon() {
  return <Sparkles size={24} aria-hidden="true" />;
}
