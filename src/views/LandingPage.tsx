import { useRef, useState, useEffect, type CSSProperties } from 'react';
import { motion, useInView, AnimatePresence, MotionConfig, useScroll, useSpring } from 'motion/react';
import './landing-polish.css';
import './landing-refresh.css';
import './landing-motion.css';
import './landing-journey.css';
import { LandingToolkit } from '../components/landing/LandingToolkit';
import { WalkthroughVideo } from '../components/landing/WalkthroughVideo';
import { OnboardingModal } from '../components/OnboardingModal';
import { HeroLearningScene, LearningJourney, LearnerAvatars } from '../components/landing/LearningExperience';
import {
  ArrowRight, BookOpenCheck, CheckCircle2,
  Moon, ShieldCheck, Sparkles, Sun, Zap,
  Award, Shield, GraduationCap, FileCheck2,
  Twitter, Instagram, Youtube, Menu, X, Leaf,
} from 'lucide-react';
import type { CatalogSummary, FeedSummary } from '../types';
import { getLandingPricingFeatures, PREMIUM_OFFER, PREMIUM_PLANS } from '../lib/pricing';
import { getCommissionEmblemSrc } from '../lib/displayMeta';
import { PUBLIC_FAQS, PUBLIC_STUDY_NOTES, publicSchema } from '../lib/publicContent';
import { PUBLIC_PAGE_CONFIG, type PublicLandingPath } from '../lib/seoRoutes';
import { usePublishedMagazines } from '../hooks/usePublishedMagazines';
import { MagazineCover } from '../components/study/MagazineCover';
import { MAGAZINE_SALES_ENABLED } from '../lib/magazinePurchases';

interface LandingPageProps {
  onLogin: () => void;
  onUpgrade: () => void;
  catalogSummary: CatalogSummary | null;
  feedSummary: FeedSummary | null;
  /** When true, Firebase auth is still resolving. The page renders immediately
   * with sign-in buttons disabled until auth is confirmed. */
  authLoading?: boolean;
  /** Single source of truth owned by App — this page used to keep its own
   * independent copy (a separate localStorage key, never updated by the other
   * one's toggle), so a choice made here could silently revert to whatever the
   * app-wide state still had on the next refresh. */
  theme: 'light' | 'dark';
  toggleTheme: () => void;
}

const COMMISSIONS = [
  {
    key: 'UPSC',
    label: 'UPSC',
    full: 'Union Public Service Commission',
    color: '#3b82f6',
    bg: 'rgba(59,130,246,0.12)',
    icon: <Shield size={18} />,
    exams: ['CSE GS Prelims', 'CDS GS', 'CAPF Essay & GS', 'NDA GS'],
  },
  {
    key: 'APPSC',
    label: 'APPSC',
    full: 'AP Public Service Commission',
    color: '#10b981',
    bg: 'rgba(16,185,129,0.12)',
    icon: <Award size={18} />,
    exams: ['Group I Prelims', 'Group II GS', 'AEE General Studies'],
  },
  {
    key: 'TSPSC',
    label: 'TSPSC',
    full: 'Telangana State PSC',
    color: '#8b5cf6',
    bg: 'rgba(139,92,246,0.12)',
    icon: <GraduationCap size={18} />,
    exams: ['Group I Prelims', 'Group II GS', 'DAO GS', 'AEE GS'],
  },
  {
    key: 'APSLPRB',
    label: 'APSLPRB',
    full: 'AP Police Recruitment Board',
    color: '#f59e0b',
    bg: 'rgba(245,158,11,0.12)',
    icon: <ShieldCheck size={18} />,
    exams: ['Police SI Mains', 'SI Prelims'],
  },
  {
    key: 'TSLPRB',
    label: 'TSLPRB',
    full: 'TS Police Recruitment Board',
    color: '#ef4444',
    bg: 'rgba(239,68,68,0.12)',
    icon: <ShieldCheck size={18} />,
    exams: ['Police SI Mains', 'SI Prelims'],
  },
];

const FAQ_ITEMS = PUBLIC_FAQS;

// ── Hero trust badge ──────────────────────────────────────────────────────────────────

function getCatalogStats(catalogSummary: CatalogSummary | null) {
  const commissionMap = catalogSummary?.commission_map ?? {};
  const summaryCommissions = catalogSummary?.commissions ?? [];
  const commissionCount = summaryCommissions.length || Object.keys(commissionMap).length;
  const years = new Set<number>();

  if (summaryCommissions.length) {
    summaryCommissions.forEach((item) => {
      for (let i = 0; i < item.years; i += 1) years.add(i);
    });
  } else {
    Object.values(commissionMap).forEach((examMap) => {
      Object.values(examMap).forEach((examInfo) => {
        (examInfo.years || []).forEach((year) => {
          if (Number.isFinite(year)) years.add(year);
        });
      });
    });
  }

  return {
    totalQuestions: catalogSummary?.total_questions ?? 0,
    commissionCount,
    yearCount: years.size,
    commissionMap,
    summaryCommissions,
  };
}

// ── SVG Components ──────────────────────────────────────────────────────────

function LogoMark() {
  return (
    <img src="/pwa-192x192.png?v=original-logo" alt="" width="30" height="30" aria-hidden />
  );
}

function HeroBg() {
  return (
    <div className="lp2-hero-bg" aria-hidden>
      <div className="lp2-orb lp2-orb-1" />
      <div className="lp2-orb lp2-orb-2" />
      <div className="lp2-orb lp2-orb-3" />
      <svg className="lp2-grid-pattern" aria-hidden width="100%" height="100%">
        <defs>
          <pattern id="lp2-dot" width="32" height="32" patternUnits="userSpaceOnUse">
            <circle cx="1" cy="1" r="1" fill="var(--lp-dot-fill)" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#lp2-dot)" />
      </svg>
    </div>
  );
}

// ── FAQ ─────────────────────────────────────────────────────────────────────

function FaqList() {
  const [open, setOpen] = useState<number | null>(null);
  return (
    <div style={{ maxWidth: 720, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
      {FAQ_ITEMS.map((item, i) => (
        <motion.div
          key={i}
          initial={{ opacity: 0, y: 12 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: '-30px' }}
          transition={{ duration: 0.35, delay: i * 0.04 }}
          style={{
            borderRadius: 12,
            border: `1px solid ${open === i ? 'rgba(20,184,166,0.4)' : 'var(--lp-border-card)'}`,
            background: open === i ? 'var(--lp-faq-bg-open)' : 'var(--lp-card-bg)',
            overflow: 'hidden',
            transition: 'border-color 0.2s, background 0.2s',
            boxShadow: open === i ? '0 0 0 3px rgba(20,184,166,0.06)' : 'none',
          }}
        >
          <button
            type="button"
            aria-expanded={open === i}
            aria-controls={`landing-faq-${i}`}
            onClick={() => setOpen(open === i ? null : i)}
            style={{
              width: '100%', textAlign: 'left', background: 'none', border: 'none',
              padding: '16px 20px', cursor: 'pointer',
              display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12,
            }}
          >
            <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--lp-text-1)', lineHeight: 1.45 }}>
              {item.q}
            </span>
            <span style={{
              flexShrink: 0, width: 24, height: 24, borderRadius: '50%',
              background: open === i ? 'rgba(20,184,166,0.15)' : 'var(--lp-faq-icon-bg)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              color: open === i ? '#14b8a6' : 'var(--lp-text-4)',
              fontSize: 18, fontWeight: 300, lineHeight: 1,
              transition: 'all 0.22s',
              transform: open === i ? 'rotate(45deg)' : 'none',
            }}>+</span>
          </button>
          <AnimatePresence initial={false}>
            {open === i && (
              <motion.div
                key="body"
                id={`landing-faq-${i}`}
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.22, ease: 'easeInOut' }}
                style={{ overflow: 'hidden' }}
              >
                <div style={{ padding: '0 20px 18px', fontSize: 13.5, color: 'var(--lp-text-3)', lineHeight: 1.75 }}>
                  {item.a}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      ))}
    </div>
  );
}

// ── Main component ──────────────────────────────────────────────────────────

export function LandingPage({ onLogin, onUpgrade, catalogSummary, authLoading = false, theme, toggleTheme }: LandingPageProps) {
  const studyNotesRef = useRef<HTMLElement>(null);
  const studyNotesVisible = useInView(studyNotesRef, { once: true, margin: '200px' });
  const { magazines } = usePublishedMagazines(studyNotesVisible);
  const { totalQuestions, commissionCount, yearCount, commissionMap, summaryCommissions } = getCatalogStats(catalogSummary);
  const landingPricingFeatures = getLandingPricingFeatures(totalQuestions);
  const summaryByCommission = new Map(summaryCommissions.map((item) => [item.commission.toUpperCase(), item.questions]));
  const [publicPath, setPublicPath] = useState<PublicLandingPath>(() => {
    const path = window.location.pathname as PublicLandingPath;
    return PUBLIC_PAGE_CONFIG[path] ? path : '/';
  });
  const pageConfig = PUBLIC_PAGE_CONFIG[publicPath];
  const isLandingSectionPath = publicPath === '/pricing' || publicPath === '/exams';
  const heroConfig = isLandingSectionPath ? PUBLIC_PAGE_CONFIG['/'] : pageConfig;

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);
  useEffect(() => {
    if (!mobileMenuOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileMenuOpen(false);
        document.getElementById('landing-menu-toggle')?.focus();
      }
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [mobileMenuOpen]);
  const { scrollYProgress } = useScroll();
  const scrollProgress = useSpring(scrollYProgress, { stiffness: 100, damping: 30 });
  const pricingRef = useRef<HTMLDivElement>(null);
  const pricingInView = useInView(pricingRef, { once: true, margin: '-60px' });

  useEffect(() => {
    const syncPath = () => {
      const path = window.location.pathname as PublicLandingPath;
      setPublicPath(PUBLIC_PAGE_CONFIG[path] ? path : '/');
    };
    window.addEventListener('popstate', syncPath);
    return () => window.removeEventListener('popstate', syncPath);
  }, []);

  useEffect(() => {
    document.title = pageConfig.metaTitle;
    let schema = document.querySelector<HTMLScriptElement>('#public-schema');
    if (!schema) {
      schema = document.createElement('script');
      schema.id = 'public-schema';
      schema.type = 'application/ld+json';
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

    const canonicalUrl = `https://parikshagpt.in${publicPath === '/' ? '' : publicPath}`;
    let canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.rel = 'canonical';
      document.head.appendChild(canonical);
    }
    canonical.href = canonicalUrl;

    setMeta('meta[property="og:url"]', canonicalUrl);
  }, [pageConfig, publicPath]);

  useEffect(() => {
    if (!isLandingSectionPath) return;
    const targetId = publicPath === '/pricing' ? 'pricing' : 'commissions';
    window.requestAnimationFrame(() => {
      document.getElementById(targetId)?.scrollIntoView({ block: 'start' });
    });
  }, [isLandingSectionPath, publicPath]);

  return (
    <MotionConfig reducedMotion="user">
    <div className="lp2-shell lp-polished lp-refreshed" data-theme={theme}>
      <motion.div className="la-scroll-progress" style={{ scaleX: scrollProgress }} aria-hidden="true" />

      {/* ── Navbar ── */}
      <a className="lp-skip-link" href="#landing-main">Skip to content</a>
      <header className="lp2-header">
        <div className="lp2-header-inner">
          <a href="/" className="lp2-brand">
            <LogoMark />
            <span className="lp2-brand-name">Pariksha<span className="lp2-brand-dot">GPT</span></span>
          </a>
          <nav className="lp2-nav" aria-label="Main navigation">
            <a href="/#proof" className="lp2-nav-link">Why it works</a>
            <a href="/#features" className="lp2-nav-link">Features</a>
            <a href="/#commissions" className="lp2-nav-link">Exams</a>
            <a href="/#study-notes" className="lp2-nav-link">Study notes</a>
            <a href="/#pricing" className="lp2-nav-link">Pricing</a>
          </nav>
          <div className="lp2-header-actions">
            <button className="lp2-btn-icon-sm" onClick={toggleTheme} aria-label="Toggle theme">
              {theme === 'light' ? <Moon size={15} /> : <Sun size={15} />}
            </button>
            <button className="lp2-btn-ghost-sm" onClick={onLogin}>Sign in</button>
            <button className="lp2-btn-primary-sm" onClick={onLogin}>Get started free <ArrowRight size={14}/></button>
            <button type="button" className="lp-mobile-toggle" id="landing-menu-toggle" aria-label={mobileMenuOpen ? 'Close navigation' : 'Open navigation'} aria-expanded={mobileMenuOpen} aria-controls="landing-mobile-menu" onClick={() => setMobileMenuOpen(!mobileMenuOpen)}>{mobileMenuOpen ? <X size={20}/> : <Menu size={20}/>}</button>
          </div>
        </div>
        {mobileMenuOpen && <nav id="landing-mobile-menu" className="lp-mobile-menu" aria-label="Mobile navigation">
          {[['Why it works', 'proof'], ['Features', 'features'], ['Exams', 'commissions'], ['Study notes', 'study-notes'], ['Pricing', 'pricing']].map(([label, id]) => <a key={id} href={`/#${id}`} onClick={() => setMobileMenuOpen(false)}>{label}<ArrowRight size={15}/></a>)}
        </nav>}
      </header>

      <main id="landing-main" tabIndex={-1}>
      {/* ── Hero ── */}
      <section className="lp2-hero">
        <HeroBg />
        <div className="lp2-hero-inner">

          {/* Left: text */}
          <motion.div
            className="lp2-hero-text"
            initial={{ opacity: 0, y: 32 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, ease: [0.22, 0.61, 0.36, 1] }}
          >

            <div className="lp2-eyebrow">
              <span className="lp2-eyebrow-dot" />
              {publicPath === '/' || isLandingSectionPath
                ? 'Your daily practice club'
                : heroConfig.eyebrow}
            </div>

            <h1 className={publicPath === '/' || isLandingSectionPath ? 'lp2-h1 lp-club-heading' : 'lp2-h1'}>
              {publicPath === '/' || isLandingSectionPath ? (
                <>
                  Real exam papers.<br/>Know what to<br/>
                  <span className="lp2-h1-accent lp-handwritten-underline">revise next.</span>
                </>
              ) : heroConfig.title}
            </h1>

            <p className={publicPath === '/' || isLandingSectionPath ? 'lp2-hero-p lp-club-intro' : 'lp2-hero-p'}>
              {publicPath === '/' || isLandingSectionPath
                ? 'Practice official UPSC, state PSC and police exam papers. Understand your mistakes, then give your next study session a clear direction.'
                : heroConfig.description}
            </p>

            <div className="lp2-hero-actions">
              <motion.button
                className="lp2-btn-primary"
                onClick={onLogin}
                whileHover={{ scale: 1.03 }}
                whileTap={{ scale: 0.97 }}
              >
                {publicPath === '/' || isLandingSectionPath ? 'Start with a free paper' : heroConfig.ctaLabel} <ArrowRight size={16} />
              </motion.button>
              <a href={heroConfig.secondaryHref} className="lp2-btn-ghost">{heroConfig.secondaryLabel}</a>
            </div>

            <div className="lp2-trust-row">
              {['Real exam questions', 'One paper free', 'No credit card'].map(t => (
                <div key={t} className="lp2-trust-item">
                  <CheckCircle2 size={12} color="#14b8a6" />
                  {t}
                </div>
              ))}
            </div>

            <LearnerAvatars />

          </motion.div>

          {/* Right: interactive demo */}
          <motion.div
            className="lp2-hero-visual"
            initial={{ opacity: 0, x: 40 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.8, delay: 0.25, ease: [0.22, 0.61, 0.36, 1] }}
          >
            <div className="lp2-hero-glow" />
            <HeroLearningScene onTour={() => setTourOpen(true)} />

          </motion.div>
        </div>
      </section>

      {publicPath !== '/' && !isLandingSectionPath && (
        <section className="lp2-section lp2-public-page">
          <div className="lp2-section-inner">
            <div className="lp2-public-page-panel">
              <div>
                <div className="lp2-eyebrow">ParikshaGPT guide</div>
                <h2 className="lp2-h2 lp2-h2-left">{pageConfig.panelTitle}</h2>
                <p className="lp2-public-page-copy">{pageConfig.panelCopy}</p>
              </div>
              <div className="lp2-public-page-list">
                {pageConfig.points.map((point) => (
                  <div key={point} className="lp2-public-page-point">
                    <CheckCircle2 size={16} />
                    <span>{point}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
      )}

      <div className="lp-exam-ribbon"><span>Built for your next big chapter</span><div>{['UPSC', 'APPSC', 'TSPSC', 'APSLPRB', 'TSLPRB'].map(name => <span key={name}><GraduationCap size={17}/>{name}</span>)}</div><span className="lp-ribbon-note"><Leaf size={16}/> Less noise. More progress.</span></div>

      <LearningJourney onLogin={onLogin} />
      <LandingToolkit />

      {/* ── Pattern Intelligence ── */}
      <section className="lp2-section lp-pattern-section" id="proof">
        <div className="lp2-section-inner">
          <div className="lp2-pattern-grid">
            <div className="lp2-pattern-text">
              <div className="lp2-eyebrow">PATTERN INTELLIGENCE</div>
              <h2 className="lp2-h2 lp2-h2-left">Don’t just learn the answer.<br/>Learn to spot the trap.</h2>
              <p className="lp2-section-p lp2-section-p-left">
                Look for how a question is framed, which concept is easy to confuse, and which solving skill helps.
                Pattern tags and explanations, where available, make the reasoning easier to revisit.
              </p>
              <div className="lp2-pattern-tag-explain">
                {[
                  { label: 'Pattern tag', ex: 'statement-based', color: '#14b8a6', desc: 'How the question is framed' },
                  { label: 'Trap tag',    ex: 'concept-confusion',         color: '#f59e0b', desc: "The examiner's trick to watch for" },
                  { label: 'Skill tag',   ex: 'elimination',      color: '#3b82f6', desc: 'The cognitive skill required' },
                ].map((t, i) => (
                  <div key={i} className="lp2-pattern-tag-row">
                    <span className="lp2-pattern-badge" style={{ background: t.color + '20', color: t.color }}>{t.ex}</span>
                    <div>
                      <div className="lp2-pattern-tag-label">{t.label}</div>
                      <div className="lp2-pattern-tag-desc">{t.desc}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <motion.div
              className="lp2-pattern-demo"
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: '-60px' }}
              transition={{ duration: 0.6 }}
            >
              <div className="lp2-pd-meta"><span className="lp2-pd-exam">Illustrative sample · Economy</span></div>
              <p className="lp2-pd-q">With reference to exchange-rate indices, consider the following statements:</p>
              <p className="lp2-pd-statements">
                1. NEER adjusts exchange rates for relative price levels.<br />
                2. REER adjusts the nominal exchange-rate index for relative price levels.
              </p>
              <p className="lp2-pd-stem">Which of the statements given above is/are correct?</p>
              <div className="lp2-pd-opts">
                {['1 only', '2 only', 'Both 1 and 2', 'Neither 1 nor 2'].map((o, i) => (
                  <div key={i} className={`lp2-pd-opt${i === 1 ? ' lp2-pd-opt-correct' : ''}`}>
                    <span>{['A','B','C','D'][i]}</span> {o}
                    {i === 1 && <CheckCircle2 size={12} />}
                  </div>
                ))}
              </div>
              <div className="lp2-pd-tags">
                <span className="lp2-pd-tag lp2-pd-tag-teal">statement-based</span>
                <span className="lp2-pd-tag lp2-pd-tag-amber">concept-confusion</span>
                <span className="lp2-pd-tag lp2-pd-tag-blue">elimination</span>
              </div>
              <div className="lp2-pd-hint">
                <Zap size={12} color="#14b8a6" style={{ flexShrink: 0 }} />
                Nominal and real are easy to mix up: relative prices enter REER, not NEER. Compare the two concepts before choosing an answer.
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* ── Product demo video ── */}
      <section className="lp2-section lp2-demo-section" id="demo">
        <div className="lp2-section-inner">
          <div className="lp2-demo-layout">
            <motion.div className="lp2-demo-copy" initial={{opacity:0,y:20}} whileInView={{opacity:1,y:0}} viewport={{once:true,amount:.2}} transition={{duration:.5}}>
              <div className="lp2-eyebrow">See it in action</div>
              <h2 className="lp2-h2 lp2-h2-left">See how your next session works.</h2>
              <p className="lp2-section-p lp2-section-p-left">
                Choose a real exam paper, practise at your pace and see what to revise next. Take a look at the workspace before you begin.
              </p>
              <div className="lp2-demo-points" aria-label="What the demo covers">
                <span><b>01</b><span>Choose your paper<small>Official previous-year questions</small></span></span>
                <span><b>02</b><span>Try practice or exam mode<small>Learn at your pace or use the timer</small></span></span>
                <span><b>03</b><span>Turn answers into revision<small>Review explanations and mistakes</small></span></span>
              </div>
              <button type="button" className="lp2-btn-primary lp2-demo-cta" onClick={onLogin}>
                Try one paper free <ArrowRight size={17} />
              </button>
            </motion.div>

            <motion.div className="lp-demo-media" initial={{ opacity: 0, y: 12 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: '-40px' }} transition={{ duration: 0.35 }}>
              <WalkthroughVideo />
            </motion.div>
          </div>
        </div>
      </section>

      {/* ── Commission coverage ── */}
      <section className="lp2-section" id="commissions">
        <div className="lp2-section-inner">
          <div className="lp2-section-head">
            <div className="lp2-eyebrow">Coverage</div>
            <h2 className="lp2-h2">Pick the exam you’re working towards.</h2>
            <p className="lp2-section-p">Official previous-year papers across national, state PSC and police exams. Check the catalog for currently available papers.</p>
          </div>
          {totalQuestions > 0 && <div className="lp-catalog-summary"><span><FileCheck2 size={16}/>{totalQuestions.toLocaleString('en-IN')} official PYQs</span><span>{commissionCount} commissions</span>{yearCount > 0 && <span>{yearCount}+ years of papers</span>}</div>}
          <div className="lp2-commission-grid">
            {COMMISSIONS.map((c, i) => {
              const summaryCount = summaryByCommission.get(c.key);
              const legacyExamMap = Object.entries(commissionMap).find(([k]) => k.toUpperCase().startsWith(c.key))?.[1];
              const count = summaryCount ?? (legacyExamMap ? Object.values(legacyExamMap).reduce((sum, info) => sum + (info.count || 0), 0) : 0);
              const emblemSrc = getCommissionEmblemSrc(c.key);
              return (
                <motion.div
                  key={c.key}
                  className="lp2-commission-card"
                  initial={{ opacity: 0, y: 20 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, margin: '-40px' }}
                  transition={{ duration: 0.4, delay: i * 0.07 }}
                  style={{ '--c-color': c.color } as CSSProperties}
                >
                  <div className="lp2-commission-accent" style={{ background: c.color }} />
                  <div className="lp2-comm-card-header">
                    <div className={`lp2-comm-icon-wrap${emblemSrc ? ' lp2-comm-emblem-wrap' : ''}`} style={{ background: emblemSrc ? '#fff' : c.bg, color: c.color }}>
                      {emblemSrc ? (
                        <img src={emblemSrc} alt={`${c.label} emblem`} loading="lazy" />
                      ) : c.icon}
                    </div>
                    {count > 0 && (
                      <div className="lp2-commission-count">
                        {count.toLocaleString()}+ PYQs
                      </div>
                    )}
                  </div>
                  <h3 className="lp2-commission-abbr">{c.label}</h3>
                  <p className="lp2-commission-full">{c.full}</p>
                  <div className="lp2-comm-exams-list">
                    {c.exams.map((exam, idx) => (
                      <span key={idx} className="lp2-comm-exam-tag">
                        {exam}
                      </span>
                    ))}
                  </div>
                </motion.div>
              );
            })}
            <motion.div
              className="lp2-commission-card"
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.4, delay: COMMISSIONS.length * 0.07 }}
              style={{ '--c-color': '#94a3b8' } as CSSProperties}
            >
              <div className="lp2-commission-accent" style={{ background: '#94a3b8' }} />
              <div className="lp2-comm-card-header">
                <div className="lp2-comm-icon-wrap" style={{ background: 'rgba(148,163,184,0.12)', color: '#94a3b8' }}>
                  <Sparkles size={18} />
                </div>
                <div className="lp2-commission-count" style={{ background: 'rgba(148,163,184,0.12)', color: '#94a3b8' }}>
                  All included
                </div>
              </div>
              <h3 className="lp2-commission-abbr" style={{ color: 'var(--lp-text-2)' }}>And More...</h3>
              <p className="lp2-commission-full">More commissions and exam papers are added after their question banks are verified.</p>
              <div className="lp2-comm-exams-list">
                <span className="lp2-comm-exam-tag" style={{ color: '#94a3b8', background: 'rgba(148,163,184,0.06)', borderColor: 'rgba(148,163,184,0.15)' }}>
                  SSC CGL
                </span>
                <span className="lp2-comm-exam-tag" style={{ color: '#94a3b8', background: 'rgba(148,163,184,0.06)', borderColor: 'rgba(148,163,184,0.15)' }}>
                  More PSCs
                </span>
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* ── Pricing ── */}
      <section className="lp2-section" id="pricing" ref={pricingRef}>
        <div className="lp2-section-inner">
          <div className="lp2-section-head">
            <div className="lp2-eyebrow">SIMPLE PLANS</div>
            <h2 className="lp2-h2">Start free. Make room for more when you’re ready.</h2>
            <p className="lp2-section-p">Unlock every verified PYQ paper, practice mode, exam mode, saved attempts, and mistake analysis with early-user pricing.</p>
          </div>

          <div className="lp2-pricing-offer-bar">
            <span>{PREMIUM_OFFER.label}</span>
            <strong>{PREMIUM_OFFER.discount}</strong>
            <p>{PREMIUM_OFFER.note} No per-paper charges.</p>
          </div>

          <div className="lp2-pricing-grid">
            <motion.div className="lp2-pricing-card"
              initial={{ opacity: 0, y: 28 }} animate={pricingInView ? { opacity: 1, y: 0 } : {}}
              transition={{ duration: 0.5, delay: 0.1 }}>
              <div className="lp2-plan-offer-row">
                <span>{PREMIUM_PLANS.half_yearly.badge}</span>
                <strong>{PREMIUM_PLANS.half_yearly.discountLabel}</strong>
              </div>
              <div className="lp2-plan-label">{PREMIUM_PLANS.half_yearly.label}</div>
              <div className="lp2-plan-original">{PREMIUM_PLANS.half_yearly.originalPrice}</div>
              <div className="lp2-plan-price">
                <span className="lp2-plan-amount">{PREMIUM_PLANS.half_yearly.price}</span>
              </div>
              <div className="lp2-plan-per">{PREMIUM_PLANS.half_yearly.subtext} · {PREMIUM_PLANS.half_yearly.savings} · all commissions included</div>
              <button className="lp2-plan-cta lp2-plan-cta-ghost" onClick={onUpgrade}>{PREMIUM_PLANS.half_yearly.cta}</button>
              <div className="lp2-plan-divider" />
              <ul className="lp2-plan-features">
                {landingPricingFeatures.map((f, i) => (
                  <li key={i} className="lp2-plan-feature">
                    <CheckCircle2 size={13} color="#14b8a6" style={{ flexShrink: 0 }} />{f}
                  </li>
                ))}
              </ul>
            </motion.div>

            <motion.div className="lp2-pricing-card lp2-pricing-card-featured"
              initial={{ opacity: 0, y: 28 }} animate={pricingInView ? { opacity: 1, y: 0 } : {}}
              transition={{ duration: 0.5, delay: 0.2 }}>
              <div className="lp2-plan-best-badge">{PREMIUM_PLANS.yearly.badge} · {PREMIUM_PLANS.yearly.discountLabel}</div>
              <div className="lp2-plan-label lp2-plan-label-white">{PREMIUM_PLANS.yearly.label}</div>
              <div className="lp2-plan-original">{PREMIUM_PLANS.yearly.originalPrice}</div>
              <div className="lp2-plan-price">
                <span className="lp2-plan-amount">{PREMIUM_PLANS.yearly.price}</span>
              </div>
              <div className="lp2-plan-per">{PREMIUM_PLANS.yearly.subtext} · {PREMIUM_PLANS.yearly.savings}</div>
              <button className="lp2-plan-cta lp2-plan-cta-primary" onClick={onUpgrade}>
                {PREMIUM_PLANS.yearly.cta} <ArrowRight size={15} />
              </button>
              <div className="lp2-plan-divider lp2-plan-divider-white" />
              <ul className="lp2-plan-features">
                {landingPricingFeatures.map((f, i) => (
                  <li key={i} className="lp2-plan-feature lp2-plan-feature-white">
                    <CheckCircle2 size={13} color="#2dd4bf" style={{ flexShrink: 0 }} />{f}
                  </li>
                ))}
              </ul>
            </motion.div>
          </div>

          <p className="lp2-pricing-note">
            Free plan stays available with one paper per commission and up to 100 bookmarks. Launch pricing applies while early seats are available.
          </p>

          <div className="lp2-plan-compare">
            <div>
              <span>Free plan</span>
              <strong>Explore before paying</strong>
              <p>One free paper per commission, practice and exam mode for that paper, and up to 100 bookmarks.</p>
            </div>
            <div>
              <span>Premium plan</span>
              <strong>Full preparation access</strong>
              <p>All papers across all commissions, full practice and exam mode, PYQ feed, saved attempts, and mistake analysis.</p>
            </div>
          </div>
        </div>
      </section>

      <section className="lp2-section lp-notes-section" id="study-notes" ref={studyNotesRef}>
        <div className="lp2-section-inner">
          <div className="lp-notes-heading"><div><div className="lp2-eyebrow">YOUR REVISION SHELF</div><h2 className="lp2-h2 lp2-h2-left">A few good pages.<br/>A clearer understanding.</h2><p className="lp2-section-p lp2-section-p-left">Subject handbooks, monthly revision notes and exam analysis. Keep the material that matters close by.</p></div><a className="lp2-btn-ghost" href="/study-material">Browse the library <ArrowRight size={16}/></a></div>
          <div className="lp-notes-grid">{PUBLIC_STUDY_NOTES.map(note=><a className="lp-note-card" key={note.title} href={`/study-material?material=${note.id}`} aria-label={`Open ${note.title}`}><div className="lp-note-cover"><img src={note.cover} alt={`Cover of ${note.title}`} loading="lazy" width="240" height="320"/></div><div className="lp-note-copy"><small>{note.status.startsWith('Coming') ? 'Coming soon' : 'Revision resource'}</small><h3>{note.shortTitle}</h3><p>{note.detail}</p><span>Explore handbook <ArrowRight size={14}/></span></div></a>)}
            {magazines.slice(0, 3).map(issue => <a className="lp-note-card" key={`magazine-${issue.slug}`} href={`/study-material?material=magazine-${encodeURIComponent(issue.slug)}`} aria-label={`Open ${issue.title}`}>
              <div className="lp-note-cover"><MagazineCover slug={issue.slug} title={issue.title} loading="lazy" width="240" height="320" /></div>
              <div className="lp-note-copy"><small>Current affairs magazine · {MAGAZINE_SALES_ENABLED ? 'Personalised PDF · ₹49' : 'Read online'}</small><h3>{issue.title}</h3><p>{issue.page_count} pages · {issue.sample_pages} free preview pages. {MAGAZINE_SALES_ENABLED ? 'Buy your watermarked PDF once and read offline.' : 'Invite two friends to unlock the full issue.'}</p><span>Explore magazine <ArrowRight size={14}/></span></div>
            </a>)}
          </div>
        </div>
      </section>
      {/* ── FAQ ── */}
      <section className="lp2-section lp2-section-alt" id="faq">
        <div className="lp2-section-inner">
          <div className="lp-faq-layout"><div className="lp-faq-intro"><div className="lp2-eyebrow">BEFORE YOU START</div><h2 className="lp2-h2 lp2-h2-left">A few questions?<br/>Let’s clear them up.</h2><p className="lp2-section-p lp2-section-p-left">How the papers, plans and practice modes work.</p><a href="mailto:support@parikshagpt.in">Ask us a question <ArrowRight size={15}/></a></div><FaqList /></div>
        </div>
      </section>

      {/* ── Final CTA ── */}
      <section className="lp2-cta-section">
        {/* Decorative SVG arc */}
        <svg className="lp2-cta-arc" viewBox="0 0 1440 120" preserveAspectRatio="none" aria-hidden>
          <path d="M0,60 C360,110 1080,10 1440,60 L1440,0 L0,0 Z" fill="var(--lp-bg-alt)" />
        </svg>
        {/* Ambient glow orb */}
        <div className="lp2-cta-glow-orb" aria-hidden />
        <div className="lp2-cta-inner">
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.6 }}
            style={{ textAlign: 'center' }}
          >
            {/* Shield icon */}
            <div className="lp2-cta-icon">
              <BookOpenCheck size={32} color="#14b8a6" />
            </div>
            <h2 className="lp2-cta-h2">
              Your next chapter<br />
              <span className="lp2-h1-accent">starts with one question.</span>
            </h2>
            <p className="lp2-cta-p">
              You bring the ambition. We’ll bring the official papers, thoughtful explanations, and a clearer path forward.
            </p>
            <motion.button
              className="lp2-btn-primary lp2-btn-primary-lg"
              onClick={onLogin}
              whileHover={{ scale: 1.04 }}
              whileTap={{ scale: 0.97 }}
            >
              Start practising free <ArrowRight size={18} />
            </motion.button>
            <div style={{ marginTop: 16, fontSize: 12, color: 'var(--lp-text-4)' }}>
              One free paper per commission · No credit card required
            </div>
          </motion.div>
        </div>
      </section>

      {/* ── Footer ── */}
      </main>
      <footer className="lp2-footer">
        <div className="lp2-footer-inner">
          <div className="lp2-footer-main">
            <div className="lp2-footer-brand-block">
              <div className="lp2-footer-brand">
                <LogoMark />
                <span className="lp2-brand-name" style={{ fontSize: 15 }}>Pariksha<span className="lp2-brand-dot">GPT</span></span>
              </div>
              <p className="lp2-footer-p">
                AI-powered PYQ practice for serious aspirants. Real papers, focused revision, and exam readiness across Indian competitive exams.
              </p>
              <div className="lp2-footer-actions">
                <button type="button" onClick={onLogin}>Start free</button>
                <button type="button" onClick={onUpgrade}>View plans</button>
              </div>
              <div className="lp2-footer-social">
                <a href="https://x.com/ParikshaGPT" target="_blank" rel="noopener noreferrer" aria-label="ParikshaGPT on Twitter / X">
                  <Twitter size={16} />
                </a>
                <a href="https://www.instagram.com/parikshagpt/" target="_blank" rel="noopener noreferrer" aria-label="ParikshaGPT on Instagram">
                  <Instagram size={16} />
                </a>
                <a href="https://www.youtube.com/@parikshagpt" target="_blank" rel="noopener noreferrer" aria-label="ParikshaGPT on YouTube">
                  <Youtube size={16} />
                </a>
              </div>
            </div>

            <div className="lp2-footer-columns">
              <div className="lp2-footer-col">
                <h3>Product</h3>
                <a href="/#features">Features</a>
                <a href="/#how">How it works</a>
                <a href="/#pricing">Pricing</a>
                <button type="button" onClick={onLogin}>Sign in</button>
              </div>
              <div className="lp2-footer-col">
                <h3>Exams</h3>
                <a href="/upsc-pyq">UPSC</a>
                <a href="/appsc-pyq">APPSC</a>
                <a href="/tspsc-pyq">TSPSC</a>
                <a href="/police-si-pyq">Police SI</a>
              </div>
              <div className="lp2-footer-col">
                <h3>Company</h3>
                <a href="/#faq">FAQ</a>
                <a href="/contact">Contact</a>
                <a href="/pricing">Premium</a>
              </div>
              <div className="lp2-footer-col">
                <h3>Legal</h3>
                <a href="/legal">Privacy Policy</a>
                <a href="/legal">Terms</a>
              </div>
            </div>
          </div>

          <div className="lp2-footer-bottom">
            <span>© {new Date().getFullYear()} ParikshaGPT. All rights reserved.</span>
            <span>Made for focused exam preparation.</span>
          </div>
        </div>
      </footer>

      {/* ── Live Activity Pulse ── */}


    </div>
    {tourOpen && <OnboardingModal userName="friend" onComplete={() => setTourOpen(false)}/> }
    </MotionConfig>
  );
}
