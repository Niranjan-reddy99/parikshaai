import { useEffect, useRef, useState } from "react";
import { useInView } from "motion/react";
import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Bookmark,
  Check,
  ChevronRight,
  Clock3,
  FileCheck2,
  GraduationCap,
  Menu,
  Moon,
  Search,
  ShieldCheck,
  Sparkles,
  Sun,
  Target,
  X,
} from "lucide-react";
import type { CatalogSummary, FeedSummary } from "../types";
import { getCommissionEmblemSrc } from "../lib/displayMeta";
import { getLandingPricingFeatures, PREMIUM_PLANS } from "../lib/pricing";
import {
  PUBLIC_FAQS,
  PUBLIC_STUDY_NOTES,
  publicSchema,
} from "../lib/publicContent";
import { PUBLIC_PAGE_CONFIG, type PublicLandingPath } from "../lib/seoRoutes";
import { usePublishedMagazines } from "../hooks/usePublishedMagazines";
import { MagazineCover } from "../components/study/MagazineCover";
import { MAGAZINE_SALES_ENABLED } from "../lib/magazinePurchases";
import { PublicPracticePreview } from "../components/landing/PublicPracticePreview";
import { PublicModeIllustration } from "../components/landing/PublicModeIllustration";
import { WalkthroughVideo } from "../components/landing/WalkthroughVideo";
import "./public-website.css";

interface LandingPageProps {
  onLogin: () => void;
  onUpgrade: () => void;
  catalogSummary: CatalogSummary | null;
  feedSummary: FeedSummary | null;
  authLoading?: boolean;
  theme: "light" | "dark";
  toggleTheme: () => void;
}

const EXAMS = [
  {
    key: "UPSC",
    title: "UPSC",
    name: "Union Public Service Commission",
    detail: "Civil Services, CDS, CAPF and NDA",
    href: "/upsc-pyq",
    tone: "blue",
  },
  {
    key: "APPSC",
    title: "APPSC",
    name: "Andhra Pradesh Public Service Commission",
    detail: "Group I, Group II and other AP exams",
    href: "/appsc-pyq",
    tone: "green",
  },
  {
    key: "TSPSC",
    title: "TSPSC / TGPSC",
    name: "Telangana Public Service Commission",
    detail: "Group I, Group II, DAO and AEE",
    href: "/tspsc-pyq",
    tone: "purple",
  },
  {
    key: "APSLPRB",
    title: "AP Police",
    name: "Andhra Pradesh Police Recruitment",
    detail: "Sub-Inspector previous-year papers",
    href: "/police-si-pyq",
    tone: "gold",
  },
  {
    key: "TSLPRB",
    title: "Telangana Police",
    name: "Telangana Police Recruitment",
    detail: "Sub-Inspector previous-year papers",
    href: "/police-si-pyq",
    tone: "rose",
  },
];
const NAVIGATION = [
  ["Exams", "commissions"],
  ["How it works", "features"],
  ["Study material", "study-notes"],
  ["Pricing", "pricing"],
] as const;
const STEPS = [
  {
    title: "Choose your paper",
    text: "Find your commission, exam and year. Start with a free paper before choosing a plan.",
    icon: FileCheck2,
  },
  {
    title: "Practise with purpose",
    text: "Work through a topic at your pace or take a timed paper to build exam discipline.",
    icon: Target,
  },
  {
    title: "Make the review count",
    text: "Understand the explanation, revisit mistakes and decide what to study next.",
    icon: BookOpen,
  },
];

function Brand() {
  return (
    <a href="/" className="pw-brand" aria-label="ParikshaGPT home">
      <img
        src="/pwa-192x192.png?v=original-logo"
        alt=""
        width="34"
        height="34"
      />
      <span>
        Pariksha<span>GPT</span>
      </span>
    </a>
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
  const [menuOpen, setMenuOpen] = useState(false);
  const [query, setQuery] = useState("");
  const studyNotes = useRef<HTMLElement>(null);
  const notesVisible = useInView(studyNotes, { once: true, margin: "200px" });
  const {
    magazines,
    error: magazineError,
    retry: retryMagazines,
  } = usePublishedMagazines(notesVisible);
  const [path, setPath] = useState<PublicLandingPath>(() => {
    const value = window.location.pathname as PublicLandingPath;
    return PUBLIC_PAGE_CONFIG[value] ? value : "/";
  });
  const config = PUBLIC_PAGE_CONFIG[path];
  const mainHero = ["/", "/pricing", "/exams"].includes(path);
  // A bundled shell is useful for navigation but must not become a live marketing statistic.
  const catalogue = catalogSummary?.stale ? null : catalogSummary;
  const totalQuestions = catalogue?.total_questions || 0;
  const commissionCount =
    catalogue?.commissions?.length ||
    Object.keys(catalogue?.commission_map || {}).length;
  const counts = new Map(
    catalogue?.commissions?.map((item) => [
      item.commission.toUpperCase(),
      item.questions,
    ]) || [],
  );
  const normalizedQuery = query.trim().toLowerCase();
  const filteredExams = EXAMS.filter((exam) =>
    `${exam.title} ${exam.name} ${exam.detail}`
      .toLowerCase()
      .includes(normalizedQuery),
  );
  const pricingFeatures = getLandingPricingFeatures(totalQuestions);

  useEffect(() => {
    const sync = () => {
      const value = window.location.pathname as PublicLandingPath;
      setPath(PUBLIC_PAGE_CONFIG[value] ? value : "/");
    };
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);
  useEffect(() => {
    if (!menuOpen) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
        document.getElementById("public-menu-toggle")?.focus();
      }
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [menuOpen]);
  useEffect(() => {
    document.title = config.metaTitle;
    let schema = document.querySelector<HTMLScriptElement>("#public-schema");
    if (!schema) {
      schema = document.createElement("script");
      schema.id = "public-schema";
      schema.type = "application/ld+json";
      document.head.appendChild(schema);
    }
    schema.textContent = JSON.stringify(publicSchema(path));
    const meta = (selector: string, value: string) => {
      const element = document.querySelector<HTMLMetaElement>(selector);
      if (element) element.content = value;
    };
    meta('meta[name="description"]', config.description);
    meta('meta[property="og:title"]', config.ogTitle);
    meta('meta[property="og:description"]', config.ogDescription);
    meta('meta[name="twitter:title"]', config.ogTitle);
    meta('meta[name="twitter:description"]', config.ogDescription);
    const url = `https://parikshagpt.in${path === "/" ? "" : path}`;
    let canonical = document.querySelector<HTMLLinkElement>(
      'link[rel="canonical"]',
    );
    if (!canonical) {
      canonical = document.createElement("link");
      canonical.rel = "canonical";
      document.head.appendChild(canonical);
    }
    canonical.href = url;
    meta('meta[property="og:url"]', url);
    if (path === "/pricing" || path === "/exams") {
      const frame = requestAnimationFrame(() =>
        document
          .getElementById(path === "/pricing" ? "pricing" : "commissions")
          ?.scrollIntoView({ block: "start" }),
      );
      return () => cancelAnimationFrame(frame);
    }
  }, [config, path]);

  return (
    <div className="pw-public" data-theme={theme}>
      <a href="#landing-main" className="pw-skip">
        Skip to content
      </a>
      <div className="pw-announcement">
        <span>One free paper per commission. A practical place to begin.</span>
        <a href="#commissions">
          Find your exam <ArrowRight size={13} />
        </a>
      </div>
      <header className="pw-header">
        <div className="pw-container pw-header-inner">
          <Brand />
          <nav className="pw-desktop-nav" aria-label="Main navigation">
            {NAVIGATION.map(([label, id]) => (
              <a href={`/#${id}`} key={id}>
                {label}
              </a>
            ))}
          </nav>
          <div className="pw-header-actions">
            <button
              className="pw-icon-button"
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
            >
              {theme === "light" ? <Moon size={18} /> : <Sun size={18} />}
            </button>
            <button
              className="pw-sign-in"
              type="button"
              disabled={authLoading}
              onClick={onLogin}
            >
              Sign in
            </button>
            <button
              className="pw-button pw-header-cta"
              type="button"
              disabled={authLoading}
              onClick={onLogin}
            >
              Get started <ArrowUpRight size={16} />
            </button>
            <button
              id="public-menu-toggle"
              className="pw-icon-button pw-menu-toggle"
              type="button"
              aria-label={menuOpen ? "Close navigation" : "Open navigation"}
              aria-expanded={menuOpen}
              aria-controls="public-mobile-menu"
              onClick={() => setMenuOpen(!menuOpen)}
            >
              {menuOpen ? <X size={21} /> : <Menu size={21} />}
            </button>
          </div>
        </div>
        {menuOpen && (
          <nav
            id="public-mobile-menu"
            className="pw-mobile-nav"
            aria-label="Mobile navigation"
          >
            {NAVIGATION.map(([label, id]) => (
              <a href={`/#${id}`} key={id} onClick={() => setMenuOpen(false)}>
                {label}
                <ArrowRight size={16} />
              </a>
            ))}
            <button
              type="button"
              disabled={authLoading}
              onClick={() => {
                setMenuOpen(false);
                onLogin();
              }}
            >
              Start a free paper <ArrowUpRight size={16} />
            </button>
          </nav>
        )}
      </header>
      <main id="landing-main" tabIndex={-1}>
        <section className="pw-hero">
          <div className="pw-container pw-hero-grid">
            <div className="pw-hero-copy pw-enter">
              <div className="pw-eyebrow">
                <span />
                {mainHero ? "FOR YOUR NEXT BIG EXAM" : config.eyebrow}
              </div>
              <h1>
                {mainHero ? (
                  <>
                    Real exam papers.{" "}
                    <span>
                      A clearer way
                      <br className="pw-desktop-break" /> to prepare.
                    </span>
                  </>
                ) : (
                  config.title
                )}
              </h1>
              <p>
                {mainHero
                  ? "Build your preparation around official UPSC, state PSC and police exam papers. Practise, understand your mistakes and make every revision session more useful."
                  : config.description}
              </p>
              <div className="pw-hero-actions">
                <button
                  className="pw-button"
                  type="button"
                  disabled={authLoading}
                  onClick={onLogin}
                >
                  {mainHero ? "Start with a free paper" : config.ctaLabel}
                  <ArrowUpRight size={18} />
                </button>
                <a
                  className="pw-button pw-button-secondary"
                  href={mainHero ? "#commissions" : config.secondaryHref}
                >
                  {mainHero ? "Explore exams" : config.secondaryLabel}
                  <ArrowDown size={16} />
                </a>
              </div>
              <div className="pw-hero-assurance">
                <span>
                  <Check size={15} />
                  One paper free
                </span>
                <span>
                  <Check size={15} />
                  No credit card
                </span>
                <span>
                  <Check size={15} />
                  Mobile & desktop
                </span>
              </div>
              <div className="pw-hero-subjects">
                <span>PREPARE FOR</span>
                <p>
                  UPSC <i /> APPSC <i /> TSPSC <i /> AP & TS Police
                </p>
              </div>
            </div>
            <div className="pw-hero-workspace pw-enter">
              <div className="pw-workspace-label">
                <span>Less guessing. More understanding.</span>
                <ArrowDown size={16} />
              </div>
              <PublicPracticePreview />
              <div className="pw-workspace-note">
                <ShieldCheck size={17} />
                <span>
                  Your real preparation uses published exam papers.
                  <br />
                  This original sample shows the practice experience.
                </span>
              </div>
            </div>
          </div>
        </section>
        <div className="pw-credibility">
          <div className="pw-container pw-credibility-grid">
            {totalQuestions > 0 ? (
              <>
                <div>
                  <strong>{totalQuestions.toLocaleString("en-IN")}</strong>
                  <span>questions in the published catalogue</span>
                </div>
                <div>
                  <strong>{commissionCount}</strong>
                  <span>commissions in the catalogue</span>
                </div>
              </>
            ) : (
              <>
                <div>
                  <strong>Official papers</strong>
                  <span>Preparation grounded in real exams</span>
                </div>
                <div>
                  <strong>Focused revision</strong>
                  <span>Understand what needs another look</span>
                </div>
              </>
            )}
            <div>
              <strong>Two study modes</strong>
              <span>Practice at your pace. Test with a timer.</span>
            </div>
            <a href="#demo">
              Take a look inside <ArrowUpRight size={18} />
            </a>
          </div>
        </div>

        {!mainHero && (
          <section className="pw-section pw-public-guide">
            <div className="pw-container">
              <div>
                <span className="pw-eyebrow">YOUR EXAM GUIDE</span>
                <h2>{config.panelTitle}</h2>
                <p>{config.panelCopy}</p>
              </div>
              <ul>
                {config.points.map((point) => (
                  <li key={point}>
                    <CheckCircleText />
                    {point}
                  </li>
                ))}
              </ul>
            </div>
          </section>
        )}

        <section id="commissions" className="pw-section pw-exams">
          <div className="pw-container">
            <div className="pw-section-heading">
              <div>
                <span className="pw-eyebrow">FIND YOUR FOCUS</span>
                <h2>
                  Which exam are you
                  <br />
                  working towards?
                </h2>
                <p>Choose your commission. Explore the available papers.</p>
              </div>
              <label className="pw-exam-search">
                <Search size={19} />
                <input
                  type="search"
                  aria-label="Find your exam"
                  placeholder="Search UPSC, Telangana, police…"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
              </label>
            </div>
            <div className="pw-exam-grid">
              {filteredExams.map((exam) => (
                <a
                  key={exam.key}
                  href={exam.href}
                  className="pw-exam-card"
                  data-tone={exam.tone}
                >
                  <div className="pw-exam-top">
                    <div className="pw-emblem">
                      {getCommissionEmblemSrc(exam.key) ? (
                        <img
                          src={getCommissionEmblemSrc(exam.key)!}
                          alt=""
                          loading="lazy"
                          width="44"
                          height="44"
                        />
                      ) : (
                        <GraduationCap size={29} />
                      )}
                    </div>
                    <ArrowUpRight size={21} />
                  </div>
                  <h3>{exam.title}</h3>
                  <p>{exam.name}</p>
                  <div className="pw-exam-bottom">
                    <span>
                      {counts.get(exam.key)
                        ? `${counts.get(exam.key)!.toLocaleString("en-IN")} PYQs`
                        : "View paper availability"}
                    </span>
                    <ChevronRight size={17} />
                  </div>
                </a>
              ))}
            </div>
            {filteredExams.length === 0 && (
              <div className="pw-no-exams" role="status">
                <Search size={24} />
                <h3>No matching exam found.</h3>
                <p>Try UPSC, APPSC, Telangana or police.</p>
                <button
                  type="button"
                  className="pw-text-button"
                  onClick={() => setQuery("")}
                >
                  Clear search <ArrowRight size={15} />
                </button>
              </div>
            )}
            <p className="pw-section-footnote">
              Paper availability follows the published catalogue. New papers are
              added after review.
            </p>
          </div>
        </section>

        <section id="features" className="pw-section pw-methods">
          <div className="pw-container">
            <div className="pw-section-heading">
              <div>
                <span className="pw-eyebrow">PREPARATION, WITH A PLAN</span>
                <h2>
                  Learn the concept.
                  <br />
                  Then test your readiness.
                </h2>
              </div>
              <p>
                Different moments call for different kinds of practice. Keep
                both in the same workspace.
              </p>
            </div>
            <div className="pw-method-grid">
              {[
                {
                  mode: "practice" as const,
                  icon: BookOpen,
                  eyebrow: "PRACTICE MODE",
                  title: "Take the time to understand.",
                  text: "Work through questions at your pace. Read the explanation, notice the distinction and revisit a topic until it makes sense.",
                  points: [
                    "Answers and explanations as you practise",
                    "Subject and topic-focused question queues",
                  ],
                },
                {
                  mode: "exam" as const,
                  icon: Clock3,
                  eyebrow: "EXAM MODE",
                  title: "Make the timer part of practice.",
                  text: "Attempt a full paper with a countdown and question navigator. Submit your answers, then come back to the questions that challenged you.",
                  points: [
                    "Timed papers and mark-for-review controls",
                    "A clear result and question-by-question review",
                  ],
                },
              ].map(({ mode, icon: Icon, eyebrow, title, text, points }) => (
                <article className="pw-method-card" key={mode}>
                  <div className="pw-method-label">
                    <Icon size={18} />
                    {eyebrow}
                  </div>
                  <PublicModeIllustration mode={mode} />
                  <h3>{title}</h3>
                  <p>{text}</p>
                  <ul>
                    {points.map((point) => (
                      <li key={point}>
                        <Check size={16} />
                        {point}
                      </li>
                    ))}
                  </ul>
                </article>
              ))}
            </div>
            <div className="pw-support-grid">
              {[
                {
                  icon: Sparkles,
                  title: "Clarity when you need it",
                  text: "Use AI-assisted explanations and question practice alongside your study material.",
                },
                {
                  icon: Bookmark,
                  title: "Keep the useful questions",
                  text: "Bookmark questions so you can find them again during revision.",
                },
                {
                  icon: Target,
                  title: "Know where to focus",
                  text: "Use subject and topic accuracy to choose your next practice session.",
                },
              ].map(({ icon: Icon, title, text }) => (
                <article key={title}>
                  <Icon size={23} />
                  <h3>{title}</h3>
                  <p>{text}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="pw-section pw-process" id="proof">
          <div className="pw-container">
            <div className="pw-section-heading">
              <div>
                <span className="pw-eyebrow">A SIMPLE ROUTINE</span>
                <h2>
                  From your first question
                  <br />
                  to your next revision.
                </h2>
              </div>
              <a className="pw-text-link" href="#demo">
                See the walkthrough <ArrowUpRight size={17} />
              </a>
            </div>
            <div className="pw-process-grid">
              {STEPS.map(({ title, text, icon: Icon }, index) => (
                <article key={title}>
                  <div>
                    <span>0{index + 1}</span>
                    <Icon size={23} />
                  </div>
                  <h3>{title}</h3>
                  <p>{text}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section
          id="study-notes"
          ref={studyNotes}
          className="pw-section pw-library"
        >
          <div className="pw-container">
            <div className="pw-section-heading">
              <div>
                <span className="pw-eyebrow">YOUR REVISION LIBRARY</span>
                <h2>
                  Good material.
                  <br />
                  Ready for your next session.
                </h2>
                <p>
                  Subject notes, monthly revision and exam-specific analysis.
                </p>
              </div>
              <a
                className="pw-button pw-button-secondary"
                href="/study-material"
              >
                Browse all study material <ArrowUpRight size={17} />
              </a>
            </div>
            <div className="pw-notes-grid">
              {PUBLIC_STUDY_NOTES.map((note) => (
                <a
                  className="pw-note-card"
                  key={note.id}
                  href={`/study-material?material=${note.id}`}
                >
                  <div className="pw-note-art">
                    <span>
                      {note.status.startsWith("Coming")
                        ? "COMING SOON"
                        : "STUDY NOTES"}
                    </span>
                    <img
                      src={note.cover}
                      alt={`Cover of ${note.title}`}
                      width="140"
                      height="190"
                      loading="lazy"
                      decoding="async"
                    />
                  </div>
                  <div className="pw-note-copy">
                    <span className="pw-note-type">
                      {note.status.startsWith("Coming")
                        ? "Preview the resource"
                        : "Revision handbook"}
                    </span>
                    <h3>{note.shortTitle}</h3>
                    <p>{note.detail}</p>
                    <span className="pw-note-action">
                      Explore material <ArrowUpRight size={16} />
                    </span>
                  </div>
                </a>
              ))}
              {magazines.slice(0, 3).map((issue) => (
                <a
                  className="pw-note-card"
                  key={issue.slug}
                  href={`/study-material?material=magazine-${issue.slug}`}
                >
                  <div className="pw-note-art">
                    <span>
                      {MAGAZINE_SALES_ENABLED
                        ? "BOOKLET · ₹49"
                        : "MONTHLY MAGAZINE"}
                    </span>
                    <MagazineCover
                      slug={issue.slug}
                      title={issue.title}
                      width="140"
                      height="190"
                      loading="lazy"
                      decoding="async"
                    />
                  </div>
                  <div className="pw-note-copy">
                    <span className="pw-note-type">Current affairs</span>
                    <h3>{issue.title}</h3>
                    <p>
                      {issue.page_count} pages · {issue.sample_pages} free
                      preview pages.{" "}
                      {MAGAZINE_SALES_ENABLED
                        ? "Buy the complete PDF and read offline."
                        : "Read the sample and see how to unlock the issue."}
                    </p>
                    <span className="pw-note-action">
                      Explore magazine <ArrowUpRight size={16} />
                    </span>
                  </div>
                </a>
              ))}
            </div>
            {magazineError && (
              <div className="pw-library-notice" role="status">
                {magazineError}
                <button
                  type="button"
                  className="pw-text-button"
                  onClick={retryMagazines}
                >
                  Retry magazines <ArrowRight size={14} />
                </button>
              </div>
            )}
          </div>
        </section>

        <section id="demo" className="pw-section pw-walkthrough">
          <div className="pw-container pw-walkthrough-grid">
            <div>
              <span className="pw-eyebrow">TAKE A LOOK INSIDE</span>
              <h2>
                See the workspace
                <br />
                before you begin.
              </h2>
              <p>
                From choosing a paper to reviewing an answer, get a feel for how
                a study session works.
              </p>
              <button
                className="pw-button"
                type="button"
                disabled={authLoading}
                onClick={onLogin}
              >
                Try a free paper <ArrowUpRight size={17} />
              </button>
            </div>
            <WalkthroughVideo />
          </div>
        </section>

        <section id="pricing" className="pw-section pw-pricing">
          <div className="pw-container">
            <div className="pw-section-heading">
              <div>
                <span className="pw-eyebrow">SIMPLE, UPFRONT PLANS</span>
                <h2>
                  Start free.
                  <br />
                  Go further when you’re ready.
                </h2>
              </div>
              <p>
                One free paper per commission to get started. Premium brings the
                full available paper catalogue together.
              </p>
            </div>
            <div className="pw-pricing-grid">
              <article className="pw-free-plan">
                <span className="pw-plan-label">STARTER</span>
                <h3>A good place to begin.</h3>
                <div className="pw-price">Free</div>
                <p>Explore the experience before choosing Premium.</p>
                <ul>
                  {[
                    "One free paper per available commission",
                    "Practice and timed exam mode for that paper",
                    "Up to 100 question bookmarks",
                  ].map((text) => (
                    <li key={text}>
                      <Check size={16} />
                      {text}
                    </li>
                  ))}
                </ul>
                <button
                  className="pw-button pw-button-secondary"
                  type="button"
                  disabled={authLoading}
                  onClick={onLogin}
                >
                  Start practising <ArrowRight size={16} />
                </button>
              </article>
              {(["half_yearly", "yearly"] as const).map((key) => {
                const plan = PREMIUM_PLANS[key];
                return (
                  <article
                    className={`pw-paid-plan${key === "yearly" ? " pw-plan-featured" : ""}`}
                    key={key}
                  >
                    {key === "yearly" && (
                      <span className="pw-best-value">BEST VALUE</span>
                    )}
                    <span className="pw-plan-label">PARIKSHA PREMIUM</span>
                    <h3>{plan.label} of focused preparation.</h3>
                    <div className="pw-price">
                      {plan.price}
                      <del>{plan.originalPrice}</del>
                    </div>
                    <p>
                      {plan.subtext} · {plan.savings}
                    </p>
                    <ul>
                      {pricingFeatures.slice(0, 5).map((text) => (
                        <li key={text}>
                          <Check size={16} />
                          {text}
                        </li>
                      ))}
                    </ul>
                    <button
                      className={`pw-button${key === "yearly" ? "" : " pw-button-secondary"}`}
                      type="button"
                      disabled={authLoading}
                      onClick={onUpgrade}
                    >
                      {plan.cta}
                      <ArrowRight size={16} />
                    </button>
                  </article>
                );
              })}
            </div>
            <p className="pw-section-footnote">
              Premium covers eligible papers added during your subscription.
              Individually priced booklets are separate purchases.
            </p>
          </div>
        </section>

        <section id="faq" className="pw-section pw-faq">
          <div className="pw-container pw-faq-grid">
            <div>
              <span className="pw-eyebrow">BEFORE YOU GET STARTED</span>
              <h2>A little more clarity.</h2>
              <p>Questions about papers, practice or plans? Start here.</p>
              <a className="pw-text-link" href="mailto:support@parikshagpt.in">
                Talk to support <ArrowUpRight size={17} />
              </a>
            </div>
            <div className="pw-faq-list">
              {PUBLIC_FAQS.map((item) => (
                <details key={item.q}>
                  <summary>
                    {item.q}
                    <span aria-hidden="true">+</span>
                  </summary>
                  <p>{item.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>
        <section className="pw-final">
          <div className="pw-container">
            <div>
              <span className="pw-eyebrow">YOUR NEXT SESSION STARTS HERE</span>
              <h2>
                One paper.
                <br />A more purposeful start.
              </h2>
              <p>Choose your exam and take the first question.</p>
            </div>
            <button
              className="pw-button"
              type="button"
              disabled={authLoading}
              onClick={onLogin}
            >
              Start with a free paper <ArrowUpRight size={18} />
            </button>
          </div>
        </section>
      </main>
      <footer className="pw-footer">
        <div className="pw-container">
          <div className="pw-footer-main">
            <div>
              <Brand />
              <p>
                Official papers. Focused practice.
                <br />
                Preparation for the exam ahead.
              </p>
              <a
                className="pw-support-email"
                href="mailto:support@parikshagpt.in"
              >
                support@parikshagpt.in
              </a>
            </div>
            <div>
              <h3>Prepare</h3>
              <a href="/upsc-pyq">UPSC</a>
              <a href="/appsc-pyq">APPSC</a>
              <a href="/tspsc-pyq">TSPSC / TGPSC</a>
              <a href="/police-si-pyq">AP & Telangana Police</a>
            </div>
            <div>
              <h3>Explore</h3>
              <a href="/study-material">Study material</a>
              <a href="/#features">How it works</a>
              <a href="/pricing">Premium plans</a>
              <a href="/#faq">FAQs</a>
            </div>
            <div>
              <h3>ParikshaGPT</h3>
              <a href="/about">About us</a>
              <a href="/contact">Contact</a>
              <a href="/legal">Privacy & terms</a>
              <button type="button" disabled={authLoading} onClick={onLogin}>
                Sign in to your account <ArrowUpRight size={14} />
              </button>
            </div>
          </div>
          <div className="pw-footer-bottom">
            <span>
              © {new Date().getFullYear()} ParikshaGPT. All rights reserved.
            </span>
            <span>Built for focused exam preparation.</span>
          </div>
        </div>
      </footer>
    </div>
  );
}

function CheckCircleText() {
  return (
    <span className="pw-guide-check">
      <Check size={15} />
    </span>
  );
}
