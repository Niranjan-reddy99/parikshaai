import { useRef, useState, useEffect, type CSSProperties } from 'react';
import { motion, useInView, AnimatePresence } from 'motion/react';
import {
  ArrowRight, BarChart3, BookOpenCheck, Brain, CheckCircle2,
  Clock, Moon, ShieldCheck, Sparkles, Sun, TrendingUp, XCircle, Zap,
  Award, Shield, GraduationCap, Target, FileCheck2, History,
  Twitter, Instagram, ChevronLeft, ChevronRight, Lock,
} from 'lucide-react';
import type { CatalogSummary, FeedSummary } from '../types';
import { getLandingPricingFeatures, PREMIUM_OFFER, PREMIUM_PLANS } from '../lib/pricing';
import { getCommissionEmblemSrc } from '../lib/displayMeta';
import { PUBLIC_PAGE_CONFIG, type PublicLandingPath } from '../lib/seoRoutes';
import { LandingSprint } from '../components/sprint/LandingSprint';

const LANDING_STUDY_MATERIALS = [
  {
    id: 'biology',
    title: 'Biology — Complete Master Revision Notes',
    category: 'Biology & Life Sciences',
    stats: '7.2 MB • 22 Pages • 12 Core Chapters',
    badge: 'AVAILABLE NOW',
    badgeColor: '#10b981',
    coverImage: '/study-material/biology_cover.png',
    description: 'Covers Cell Biology, Genetics, Human Physiology, Plant Science, Animal Kingdom, Nutrition, Diseases & Immunity, Biotechnology, and 40 Golden Master One-Liners.',
    points: [
      '4-Color learning taxonomy & "Don\'t Confuse" trap callouts',
      'High-retention mnemonics & 30-second rapid revision checkpoints',
      'Tailored for SSC CGL, RRB NTPC, State PSCs & UPSC Prelims',
    ],
    status: 'available',
    tabLabel: '🧬 Biology (Available)',
  },
  {
    id: 'physics',
    title: 'Physics — Complete Master Revision Notes',
    category: 'Physics & Applied Sciences',
    stats: '14.9 MB • 25 Pages • Complete 8 Modules',
    badge: 'AVAILABLE NOW',
    badgeColor: '#3b82f6',
    coverImage: '/study-material/physics_cover.png',
    description: 'Covers 7 Fundamental SI Units, Mechanics, Gravitation, Thermodynamics, Wave Motion, Optics, Electricity, Nuclear, 30-Second Revision Strips & High-Yield Traps.',
    points: [
      '7 Fundamental SI Units, Base Dimensions & Astronomical Units (Parsec > Ly > AU)',
      'Kinematics, Newton\'s Laws of Motion & Momentum with real exam triggers',
      'High-Yield Trap Warnings (Current is scalar, Parsec is distance not time)',
    ],
    status: 'available',
    tabLabel: '⚡ Physics (Available)',
  },
  {
    id: 'chemistry',
    title: 'Chemistry — Complete Master Revision Notes',
    category: 'Chemistry & Materials',
    stats: '12.7 MB • 21 Pages • 10 Master Sections',
    badge: 'AVAILABLE NOW',
    badgeColor: '#10b981',
    coverImage: '/study-material/chemistry_cover.png',
    description: 'Covers Five States of Matter, Colloids vs True Solutions vs Suspensions (Tyndall effect), Phase Interconversions, C-N-A-D I Sublimation Mnemonics & Separation Master Chart.',
    points: [
      '5 States of Matter (Solid, Liquid, Gas, Plasma, BEC) with IMF & kinetic energy trends',
      'Colloids vs True Solutions & Tyndall Effect comparative rules',
      '9 Separation Techniques master chart with real-life exam applications',
    ],
    status: 'available',
    tabLabel: '🧪 Chemistry (Available)',
  },
  {
    id: 'pib-september',
    title: 'PIB Monthly Revision Notes — September 2026',
    category: 'PIB & Current Affairs',
    stats: '4.5 MB • 29 Pages • 47 Topics & 24 MCQs',
    badge: 'AVAILABLE NOW',
    badgeColor: '#0284c7',
    coverImage: '/study-material/pib_september_2026_cover.png',
    description: 'Complete 29-page high-yield revision handbook covering 47 PIB topics across Economy, Sci-Tech, Energy, Agriculture, Social Schemes, Polity, Schemes Matrix & 24 MCQs.',
    points: [
      '47 Core PIB Topics with bold exam-pin takeaways for rapid recall',
      'Schemes at a Glance master matrix covering 25+ government initiatives & outlays',
      'September 2026 Calendar, Rapid-Fire numbers & 24 curated practice MCQs with solutions',
    ],
    status: 'available',
    tabLabel: '📰 PIB Sep (Available)',
  },
  {
    id: 'telangana-si-pyq-analysis',
    title: 'Telangana SI — Arithmetic & Reasoning PYQ Analysis',
    category: 'TSLPRB SI / Previous-Year Analysis',
    stats: '1.0 MB • 50 Pages • 897 Questions Across 6 Papers',
    badge: 'AVAILABLE NOW',
    badgeColor: '#0f766e',
    coverImage: '/study-material/telangana_si_pyq_analysis_cover.svg',
    description: 'A previous-year analysis of Telangana SI Arithmetic and Reasoning papers from 2016, 2018, 2022, and 2023 — built to show what to study, what to attempt, and what to leave.',
    points: [
      '897 analysed questions across six Telangana SI papers',
      '30 ranked topics and 81 recurring question patterns',
      'Easy, medium, and hard attempt strategy with source-question bank',
    ],
    status: 'available',
    tabLabel: '🎯 SI PYQ Analysis (Available)',
  },
  {
    id: 'telangana',
    title: 'Telangana Movement & State Formation (1948–2014)',
    category: 'Telangana & State History',
    stats: '8.4 MB • 35 Pages • Full Timeline',
    badge: 'COMING SOON',
    badgeColor: '#f59e0b',
    coverImage: '/study-material/telangana_cover.svg',
    description: 'Complete chronological blueprint of Phase I (1948–1970), Phase II (1971–1990) & Phase III (1991–2014) with commission traps.',
    points: [
      'Committee recommendation matrix (Wanchoo, Bhargava, Kumarayya)',
      'Official GO 36, Eight-Point & Five-Point Formulae, 32nd Amendment',
      'High-yield PYQ patterns tailored for TSPSC Group 1, 2, 3 & Police SI',
    ],
    status: 'coming_soon',
    tabLabel: '🏛️ Telangana (Coming Soon)',
  },
];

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

const FEATURES = [
  { icon: <ShieldCheck size={22} />, color: '#3b82f6', title: 'Official Exam Papers Only', desc: 'Every question is sourced directly from published official exam papers. Covers UPSC, APPSC, TSPSC, APSLPRB, TSLPRB, and more as we add verified papers. Zero filler — ever.' },
  { icon: <Brain size={22} />, color: '#8b5cf6', title: 'Pattern Intelligence & AI', desc: 'Every question has detailed AI explanations and is tagged with its question frame, trap type, and cognitive skill needed to solve it.' },
  { icon: <BarChart3 size={22} />, color: '#14b8a6', title: 'Performance & Trend Tracking', desc: 'Track your weakness by topic and subtopic automatically. Simulates real past papers under timed mock test conditions.' },
];

const STEPS = [
  { num: '01', icon: '🎯', title: 'Pick your exam', desc: 'Choose from UPSC, APPSC, TSPSC, APSLPRB, TSLPRB and more. New verified papers are added regularly — your bank grows automatically.' },
  { num: '02', icon: '📚', title: 'Practice real PYQs', desc: 'Work through actual past questions organised by subject and topic. Each shows the exact year and paper it appeared in.' },
  { num: '03', icon: '📊', title: 'Fix weak areas', desc: 'Your dashboard shows which patterns you struggle with and which topics need attention — updated after every session.' },
];


const FAQ_ITEMS = [
  { q: 'Is this only for UPSC aspirants?', a: 'Not at all. ParikshaGPT covers UPSC, APPSC, TSPSC, APSLPRB, TSLPRB and more. We add new commissions and papers only after verified question papers are ready — your subscription includes everything live and future.' },
  { q: 'Are these real official questions or AI-generated?', a: 'Every question is sourced directly from published official exam papers. We never generate or simulate questions. AI is only used for explanations and pattern tagging — the questions themselves are 100% official.' },
  { q: 'What is "Pattern Intelligence" and why does it matter?', a: 'Each question is tagged with three layers: the question frame (e.g. statement-based, assertion-reason), the examiner\'s trap (e.g. absolute wording, negation), and the cognitive skill you need to solve it. This tells you HOW to approach a question type — not just whether your answer was right or wrong.' },
  { q: 'Will new papers be added during my subscription?', a: 'Yes. Every new official paper we add is immediately available to all subscribers at no extra charge. There are no per-exam fees ever.' },
];

const PROOF_POINTS = [
  {
    icon: <FileCheck2 size={18} />,
    label: 'Official-question bank',
    title: 'No made-up practice questions',
    desc: 'Every practice session starts from real papers, not generic MCQs created to fill a dashboard.',
  },
  {
    icon: <Clock size={18} />,
    label: 'Exam-mode workflow',
    title: 'Attempt like the real paper',
    desc: 'Timed attempts, saved sessions, score breakdowns, and mistake review after submission.',
  },
  {
    icon: <Target size={18} />,
    label: 'Weak-area clarity',
    title: 'Know what to fix next',
    desc: 'Subject and topic performance turns a mock into a revision plan instead of just a score.',
  },
  {
    icon: <History size={18} />,
    label: 'Attempt history',
    title: 'Revisit past mistakes',
    desc: 'Completed sessions stay available so you can analyse wrong answers before the next mock.',
  },
];

const TESTIMONIALS = [
  {
    name: 'APPSC Group I aspirant',
    exam: 'State PSC preparation',
    text: 'The useful part is not just the explanation. It shows the exact paper and topic, so I can revise my weak areas instead of doing random practice.',
  },
  {
    name: 'UPSC Prelims aspirant',
    exam: 'PYQ revision',
    text: 'Exam mode made PYQs feel closer to the actual test. After submitting, I could immediately see where I lost marks and review those questions.',
  },
  {
    name: 'TSPSC aspirant',
    exam: 'Group exams',
    text: 'I wanted one place for official papers across commissions. The free paper helped me test it first, then premium made sense.',
  },
];

const PRODUCT_FLOW = [
  { label: 'Choose', title: 'Pick commission and paper', desc: 'Start from UPSC, APPSC, TSPSC or police exam papers.' },
  { label: 'Attempt', title: 'Practice or exam mode', desc: 'Use topic practice for revision or timed mode for real-paper simulation.' },
  { label: 'Review', title: 'See score and mistakes', desc: 'Every wrong and skipped question becomes part of your revision loop.' },
  { label: 'Improve', title: 'Return to weak topics', desc: 'Use subject and topic breakdowns to decide what to study next.' },
];

const OUTCOME_CARDS = [
  {
    icon: <BookOpenCheck size={18} />,
    title: 'Practise from verified papers',
    desc: 'No generated filler. Every session starts from real exam questions with year, paper, subject and topic context.',
  },
  {
    icon: <Clock size={18} />,
    title: 'Simulate the actual attempt',
    desc: 'Use exam mode when you need pressure, timing, saved responses and a clean score review after submission.',
  },
  {
    icon: <TrendingUp size={18} />,
    title: 'Know exactly what to revise',
    desc: 'Mistakes become a revision map across subjects, topics, traps and previous attempts.',
  },
];

function formatQuestionCount(value: number) {
  if (value >= 1000) return `${Math.floor(value / 100) * 100}+`;
  if (value >= 100) return `${Math.floor(value / 10) * 10}+`;
  return `${value}+`;
}

function getCatalogStats(catalogSummary: CatalogSummary | null) {
  const commissionMap = catalogSummary?.commission_map ?? {};
  const summaryCommissions = catalogSummary?.commissions ?? [];
  const commissionCount = summaryCommissions.length || Object.keys(commissionMap).length || 5;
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
    totalQuestions: catalogSummary?.total_questions ?? 8940,
    commissionCount,
    yearCount: years.size || 15,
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

// ── Animated count-up ───────────────────────────────────────────────────────

function CountUp({ to, suffix = '' }: { to: number; suffix?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true });
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (!inView) return;
    const duration = 1600;
    const start = performance.now();
    const frame = (now: number) => {
      const elapsed = now - start;
      const progress = Math.min(elapsed / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      setCount(Math.floor(eased * to));
      if (progress < 1) requestAnimationFrame(frame);
      else setCount(to);
    };
    requestAnimationFrame(frame);
  }, [inView, to]);
  return <span ref={ref}>{count.toLocaleString()}{suffix}</span>;
}

function HeroProductVisual({ onLogin, totalQuestions }: { onLogin: () => void; totalQuestions: number }) {
  return (
    <div className="lp2-product-hero-card">
      <div className="lp2-product-hero-topbar">
        <div className="lp2-product-hero-dots"><span /><span /><span /></div>
        <strong>ParikshaGPT · Exam Workspace</strong>
        <span className="lp2-product-hero-live">Live</span>
      </div>
      <div className="lp2-product-hero-body">
        <aside className="lp2-product-hero-sidebar">
          {[
            ['Question bank', `${formatQuestionCount(totalQuestions)} PYQs`],
            ['Exam mode', 'Timed papers'],
            ['Mistake review', 'Saved attempts'],
          ].map(([label, value], index) => (
            <div key={label} className={index === 0 ? 'is-active' : ''}>
              <span>{label}</span>
              <strong>{value}</strong>
            </div>
          ))}
        </aside>

        <main className="lp2-product-hero-main">
          <div className="lp2-product-hero-paper">
            <span>UPSC Prelims 2023 · History · Q14</span>
            <strong>Which statements about the Regulating Act of 1773 are correct?</strong>
            <div className="lp2-product-hero-options">
              {['1 only', '2 only', 'Both 1 and 2', 'Neither 1 nor 2'].map((option, index) => (
                <div key={option} className={index === 2 ? 'is-correct' : ''}>
                  <small>{['A', 'B', 'C', 'D'][index]}</small>
                  <span>{option}</span>
                  {index === 2 && <CheckCircle2 size={14} />}
                </div>
              ))}
            </div>
          </div>

          <div className="lp2-product-hero-insight">
            <div>
              <span>After submission</span>
              <strong>Know what to revise next</strong>
              <p>Pattern: statement-based · Trap: is/are · Skill: elimination</p>
            </div>
            <button type="button" onClick={onLogin}>Try a free paper</button>
          </div>
        </main>

        <aside className="lp2-product-hero-score">
          <div className="lp2-product-hero-ring">72%</div>
          <span>Exam readiness</span>
          <strong>Weak spots</strong>
          <p>Ancient History, Geography mapping, Science basics</p>
        </aside>
      </div>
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

  const stepsRef = useRef<HTMLDivElement>(null);
  const stepsInView = useInView(stepsRef, { once: true, margin: '-60px' });
  const pricingRef = useRef<HTMLDivElement>(null);
  const [studySlideIdx, setStudySlideIdx] = useState(0);
  const touchStartXRef = useRef<number | null>(null);

  const currentStudyItem = LANDING_STUDY_MATERIALS[studySlideIdx];

  const handleNextStudy = () => {
    setStudySlideIdx((prev) => (prev + 1) % LANDING_STUDY_MATERIALS.length);
  };
  const handlePrevStudy = () => {
    setStudySlideIdx((prev) => (prev - 1 + LANDING_STUDY_MATERIALS.length) % LANDING_STUDY_MATERIALS.length);
  };

  const handleStudyTouchStart = (e: React.TouchEvent) => {
    touchStartXRef.current = e.touches[0].clientX;
  };
  const handleStudyTouchEnd = (e: React.TouchEvent) => {
    if (touchStartXRef.current === null) return;
    const diff = touchStartXRef.current - e.changedTouches[0].clientX;
    if (diff > 40) {
      handleNextStudy();
    } else if (diff < -40) {
      handlePrevStudy();
    }
    touchStartXRef.current = null;
  };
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
    <div className="lp2-shell" data-theme={theme}>
      {/* ── Navbar ── */}
      <header className="lp2-header">
        <div className="lp2-header-inner">
          <a href="/" className="lp2-brand">
            <LogoMark />
            <span className="lp2-brand-name">Pariksha<span className="lp2-brand-dot">GPT</span></span>
          </a>
          <nav className="lp2-nav">
            <a href="/#proof" className="lp2-nav-link">Why it works</a>
            <a href="/#features" className="lp2-nav-link">Features</a>
            <a href="/#sprint" className="lp2-nav-link" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <span>Sprint</span>
              <span style={{ fontSize: 9.5, padding: '1px 5px', background: 'rgba(124, 58, 237, 0.14)', color: '#7c3aed', borderRadius: 4, fontWeight: 800 }}>NEW</span>
            </a>
            <a href="/#commissions" className="lp2-nav-link">Exams</a>
            <a href="/#pricing" className="lp2-nav-link">Pricing</a>
            <a
              href="#study-notes"
              className="lp2-nav-link"
              onClick={(e) => {
                e.preventDefault();
                document.getElementById('study-notes')?.scrollIntoView({ behavior: 'smooth' });
              }}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
            >
              <span>Study Notes</span>
              <span style={{ fontSize: 9.5, padding: '1px 5px', background: 'rgba(16, 185, 129, 0.15)', color: '#059669', borderRadius: 4, fontWeight: 800 }}>FREE</span>
            </a>
          </nav>
          <div className="lp2-header-actions">
            <button className="lp2-btn-icon-sm" onClick={toggleTheme} aria-label="Toggle theme">
              {theme === 'light' ? <Moon size={15} /> : <Sun size={15} />}
            </button>
            <button className="lp2-btn-ghost-sm" onClick={onLogin}>Sign in</button>
            <button className="lp2-btn-primary-sm" onClick={onLogin}>Get started free</button>
          </div>
        </div>
      </header>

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
              {publicPath === '/' || isLandingSectionPath ? 'Official PYQ practice · AI mistake review' : heroConfig.eyebrow}
            </div>

            <h1 className="lp2-h1">
              {publicPath === '/' || isLandingSectionPath ? (
                <>
                  Practice real exam papers.{' '}
                  <span className="lp2-h1-accent">Know exactly what to revise next.</span>
                </>
              ) : heroConfig.title}
            </h1>

            <p className="lp2-hero-p">
              {publicPath === '/' || isLandingSectionPath
                ? 'ParikshaGPT turns official UPSC, APPSC, TSPSC and police exam papers into timed mocks, topic practice, saved attempts, AI explanations and weak-area insights.'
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
              {['Official papers only', 'Timed exam mode', 'Mistakes become revision targets'].map(t => (
                <div key={t} className="lp2-trust-item">
                  <CheckCircle2 size={12} color="#14b8a6" />
                  {t}
                </div>
              ))}
            </div>

            {/* Mini stat row under trust badges */}
            <div className="lp2-hero-stats-mini">
              <div className="lp2-hero-stat-mini">
                <span className="lp2-hero-stat-mini-num">{formatQuestionCount(totalQuestions)}</span>
                <span className="lp2-hero-stat-mini-label">Official PYQs</span>
              </div>
              <div className="lp2-hero-stat-sep" />
              <div className="lp2-hero-stat-mini">
                <span className="lp2-hero-stat-mini-num">{commissionCount}+</span>
                <span className="lp2-hero-stat-mini-label">Commissions</span>
              </div>
              <div className="lp2-hero-stat-sep" />
              <div className="lp2-hero-stat-mini">
                <span className="lp2-hero-stat-mini-num">{yearCount}+</span>
                <span className="lp2-hero-stat-mini-label">Years of papers</span>
              </div>
            </div>
          </motion.div>

          {/* Right: interactive demo */}
          <motion.div
            className="lp2-hero-visual"
            initial={{ opacity: 0, x: 40 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.8, delay: 0.25, ease: [0.22, 0.61, 0.36, 1] }}
          >
            <div className="lp2-hero-glow" />
            <HeroProductVisual onLogin={onLogin} totalQuestions={totalQuestions} />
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

      <section className="lp2-announcement-band">
        <div className="lp2-announcement-inner">
          <div>
            <span className="lp2-announcement-label">{PREMIUM_OFFER.discount}</span>
            <strong>{PREMIUM_OFFER.label}</strong>
            <span>6 months at {PREMIUM_PLANS.half_yearly.price} and 12 months at {PREMIUM_PLANS.yearly.price} while early seats are available.</span>
          </div>
          <button type="button" onClick={onUpgrade}>
            See premium plans <ArrowRight size={14} />
          </button>
        </div>
      </section>

      {/* ── Sprint: free game, no sign-in ── */}
      <LandingSprint />

      <section className="lp2-outcome-section">
        <div className="lp2-section-inner">
          <div className="lp2-stats-card-row">
            {[
              { to: Math.floor(totalQuestions / 100) * 100, suffix: '+', label: 'Official PYQs' },
              { to: commissionCount, suffix: '+',  label: 'Live commissions' },
              { to: yearCount, suffix: '+', label: 'Years of papers' },
              { to: 22, suffix: '',  label: 'Pattern types tagged' },
            ].map((s, i) => (
              <div key={i} className="lp2-stat-card">
                <div className="lp2-stat-num"><CountUp to={s.to} suffix={s.suffix} /></div>
                <div className="lp2-stat-label">{s.label}</div>
              </div>
            ))}
          </div>
          <div className="lp2-outcome-panel">
            <div className="lp2-outcome-copy">
              <div className="lp2-eyebrow">What ParikshaGPT does</div>
              <h2 className="lp2-h2 lp2-h2-left">Turns past papers into a daily preparation system.</h2>
              <p className="lp2-section-p lp2-section-p-left">
                Aspirants do not need more random questions. They need a focused loop that starts with official papers,
                shows why marks were lost, and tells them what to fix before the next attempt.
              </p>
            </div>
            <div className="lp2-outcome-cards">
              {OUTCOME_CARDS.map((card, index) => (
                <motion.div
                  key={card.title}
                  className="lp2-outcome-card"
                  initial={{ opacity: 0, y: 18 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, margin: '-40px' }}
                  transition={{ duration: 0.42, delay: index * 0.07 }}
                >
                  <div>{card.icon}</div>
                  <strong>{card.title}</strong>
                  <p>{card.desc}</p>
                </motion.div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ── Product demo video ── */}
      <section className="lp2-section lp2-demo-section" id="demo">
        <div className="lp2-section-inner">
          <div className="lp2-demo-layout">
            <div className="lp2-demo-copy">
              <div className="lp2-eyebrow">See it in action</div>
              <h2 className="lp2-h2 lp2-h2-left">A quick look inside ParikshaGPT.</h2>
              <p className="lp2-section-p lp2-section-p-left">
                Watch how official previous-year papers become focused practice, clear explanations,
                and a practical next step for revision.
              </p>
              <div className="lp2-demo-points" aria-label="What the demo covers">
                <span><CheckCircle2 size={16} /> Choose an official paper</span>
                <span><CheckCircle2 size={16} /> Practise and review answers</span>
                <span><CheckCircle2 size={16} /> Find what to revise next</span>
              </div>
              <button type="button" className="lp2-btn-primary lp2-demo-cta" onClick={onLogin}>
                Try one paper free <ArrowRight size={17} />
              </button>
            </div>

            <motion.div
              className="lp2-demo-video-shell"
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: '-60px' }}
              transition={{ duration: 0.5 }}
            >
              <div className="lp2-demo-video-topbar" aria-hidden="true">
                <span className="lp2-demo-video-dots"><i /><i /><i /></span>
                <span>ParikshaGPT walkthrough</span>
                <span className="lp2-demo-video-status">Product demo</span>
              </div>
              <div className="lp2-demo-video-frame">
                <iframe
                  src="https://www.youtube.com/embed/6ze4l16_3hA?rel=0"
                  title="ParikshaGPT product walkthrough"
                  loading="lazy"
                  referrerPolicy="strict-origin-when-cross-origin"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                  allowFullScreen
                />
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* ── Product proof ── */}
      <section className="lp2-section" id="proof">
        <div className="lp2-section-inner">
          <div className="lp2-section-head">
            <div className="lp2-eyebrow">Why aspirants use it</div>
            <h2 className="lp2-h2">A mock test should tell you what to do next.</h2>
            <p className="lp2-section-p">ParikshaGPT is built around the full attempt loop: choose a real paper, submit, review mistakes, and return to weak topics.</p>
          </div>
          <div className="lp2-proof-grid">
            {PROOF_POINTS.map((point, i) => (
              <motion.div
                key={point.title}
                className="lp2-proof-card"
                initial={{ opacity: 0, y: 18 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: '-40px' }}
                transition={{ duration: 0.4, delay: i * 0.06 }}
              >
                <div className="lp2-proof-icon">{point.icon}</div>
                <div className="lp2-proof-label">{point.label}</div>
                <h3>{point.title}</h3>
                <p>{point.desc}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Product walkthrough ── */}
      <section className="lp2-section lp2-section-alt" id="product">
        <div className="lp2-section-inner">
          <div className="lp2-product-grid">
            <div className="lp2-product-copy">
              <div className="lp2-eyebrow">Product walkthrough</div>
              <h2 className="lp2-h2 lp2-h2-left">From paper attempt to revision plan in one flow.</h2>
              <p className="lp2-section-p lp2-section-p-left">
                Most test apps stop at a score. ParikshaGPT keeps the useful parts connected:
                real PYQs, timed attempts, explanations, attempt history, and weak-topic practice.
              </p>
              <div className="lp2-product-flow">
                {PRODUCT_FLOW.map((item, index) => (
                  <div key={item.label} className="lp2-product-flow-row">
                    <span>{index + 1}</span>
                    <div>
                      <strong>{item.title}</strong>
                      <small>{item.desc}</small>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <motion.div
              className="lp2-product-preview"
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: '-60px' }}
              transition={{ duration: 0.55 }}
            >
              <div className="lp2-product-window">
                <div className="lp2-product-topbar">
                  <span />
                  <span />
                  <span />
                  <strong>UPSC Prelims 2024 · Exam Mode</strong>
                </div>
                <div className="lp2-product-content">
                  <div className="lp2-product-score">
                    <div>
                      <small>Latest attempt</small>
                      <strong>92 / 150</strong>
                      <span>61% accuracy · 1h 48m</span>
                    </div>
                    <div className="lp2-product-score-ring">61%</div>
                  </div>
                  <div className="lp2-product-bars">
                    {[
                      ['Polity', 78, '#14b8a6'],
                      ['Environment', 64, '#3b82f6'],
                      ['Ancient History', 38, '#f59e0b'],
                      ['Geography', 44, '#ef4444'],
                    ].map(([label, value, color]) => (
                      <div key={label as string} className="lp2-product-bar-row">
                        <div>
                          <span>{label}</span>
                          <small>{value}%</small>
                        </div>
                        <i><b style={{ width: `${value}%`, background: color as string }} /></i>
                      </div>
                    ))}
                  </div>
                  <div className="lp2-product-review-card">
                    <div>
                      <small>Focus here next</small>
                      <strong>Ancient History · Art & Culture</strong>
                      <span>12 wrong questions from your last 3 attempts.</span>
                    </div>
                    <button type="button" onClick={onLogin}>Practice weak topic</button>
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        </div>
      </section>


      {/* ── Pattern Intelligence ── */}
      <section className="lp2-section">
        <div className="lp2-section-inner">
          <div className="lp2-pattern-grid">
            <div className="lp2-pattern-text">
              <div className="lp2-eyebrow">Unique to ParikshaGPT</div>
              <h2 className="lp2-h2 lp2-h2-left">Pattern Intelligence — know HOW to solve it</h2>
              <p className="lp2-section-p lp2-section-p-left">
                Every question is classified with three layers of intelligence. Not just "statement-based"
                — but what trap the examiner set, what cognitive skill you need, and a specific solve hint.
                No other platform does this.
              </p>
              <div className="lp2-pattern-tag-explain">
                {[
                  { label: 'Pattern tag', ex: 'statement-based', color: '#14b8a6', desc: 'How the question is framed' },
                  { label: 'Trap tag',    ex: 'negation',         color: '#f59e0b', desc: "The examiner's trick to watch for" },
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
              <div className="lp2-pd-meta"><span className="lp2-pd-exam">UPSC Prelims 2022 · Economy · Q.7</span></div>
              <p className="lp2-pd-q">With reference to the Indian economy, consider the following statements:</p>
              <p className="lp2-pd-statements">
                1. An increase in Nominal Effective Exchange Rate always indicates currency appreciation.<br />
                2. A decrease in Real Effective Exchange Rate indicates that the country's exports are becoming more expensive.
              </p>
              <p className="lp2-pd-stem">Which of the statements given above is/are correct?</p>
              <div className="lp2-pd-opts">
                {['1 only', '2 only', 'Both 1 and 2', 'Neither 1 nor 2'].map((o, i) => (
                  <div key={i} className={`lp2-pd-opt${i === 3 ? ' lp2-pd-opt-correct' : ''}`}>
                    <span>{['A','B','C','D'][i]}</span> {o}
                    {i === 3 && <CheckCircle2 size={12} />}
                  </div>
                ))}
              </div>
              <div className="lp2-pd-tags">
                <span className="lp2-pd-tag lp2-pd-tag-teal">statement-based</span>
                <span className="lp2-pd-tag lp2-pd-tag-amber">absolute-wording</span>
                <span className="lp2-pd-tag lp2-pd-tag-blue">elimination</span>
              </div>
              <div className="lp2-pd-hint">
                <Zap size={12} color="#14b8a6" style={{ flexShrink: 0 }} />
                "Always" is the trap — NEER is nominal and can appreciate or depreciate. Evaluate each statement independently, then the "always" in S1 makes it false.
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* ── Features ── */}
      <section className="lp2-section lp2-section-alt" id="features">
        <div className="lp2-section-inner">
          <div className="lp2-section-head">
            <div className="lp2-eyebrow">What you get</div>
            <h2 className="lp2-h2">Built for serious government exam aspirants</h2>
            <p className="lp2-section-p">Not a generic quiz app. Every feature is designed around how official examiners actually test — across every commission we cover.</p>
          </div>
          <div className="lp2-features-grid">
            {FEATURES.map((f, i) => (
              <motion.div
                key={i}
                className="lp2-feature-card"
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: '-40px' }}
                transition={{ duration: 0.45, delay: (i % 3) * 0.08 }}
                whileHover={{ y: -5, transition: { duration: 0.2 } }}
              >
                <div className="lp2-feature-icon-wrap" style={{ background: f.color + '15', borderColor: f.color + '30' }}>
                  <div style={{ color: f.color }}>{f.icon}</div>
                </div>
                <h3 className="lp2-feature-title">{f.title}</h3>
                <p className="lp2-feature-desc">{f.desc}</p>
                <div className="lp2-feature-accent-line" style={{ background: f.color }} />
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Commission coverage ── */}
      <section className="lp2-section" id="commissions">
        <div className="lp2-section-inner">
          <div className="lp2-section-head">
            <div className="lp2-eyebrow">Coverage</div>
            <h2 className="lp2-h2">One subscription. Every commission. Keeps growing.</h2>
            <p className="lp2-section-p">No per-exam fees. No subject restrictions. Access every paper we have, and every new exam added in the future.</p>
          </div>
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

      {/* ── How it works ── */}
      <section className="lp2-section lp2-section-alt" id="how">
        <div className="lp2-section-inner">
          <div className="lp2-section-head">
            <div className="lp2-eyebrow">How it works</div>
            <h2 className="lp2-h2">Pick your exam. Start practising. See results.</h2>
          </div>
          <div className="lp2-steps-grid" ref={stepsRef}>
            {STEPS.map((s, i) => (
              <motion.div
                key={i}
                className="lp2-step"
                initial={{ opacity: 0, y: 24 }}
                animate={stepsInView ? { opacity: 1, y: 0 } : {}}
                transition={{ duration: 0.5, delay: i * 0.15 }}
              >
                {/* Connector line */}
                {i < STEPS.length - 1 && (
                  <div className="lp2-step-connector">
                    <svg width="100%" height="2" viewBox="0 0 100 2" preserveAspectRatio="none">
                      <line x1="0" y1="1" x2="100" y2="1" stroke="var(--lp-step-line)" strokeWidth="1.5" strokeDasharray="4 3" />
                    </svg>
                    <ArrowRight size={14} className="lp2-step-arrow" />
                  </div>
                )}
                <div className="lp2-step-icon-wrap">
                  <span className="lp2-step-emoji">{s.icon}</span>
                </div>
                <div className="lp2-step-num">{s.num}</div>
                <h3 className="lp2-step-title">{s.title}</h3>
                <p className="lp2-step-desc">{s.desc}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Testimonials ── */}
      <section className="lp2-section">
        <div className="lp2-section-inner">
          <div className="lp2-section-head">
            <div className="lp2-eyebrow">What aspirants notice</div>
            <h2 className="lp2-h2">Less dashboard noise. More exam clarity.</h2>
            <p className="lp2-section-p">The product is designed for revision decisions, not vanity analytics.</p>
          </div>
          <div className="lp2-testimonials-grid">
            {TESTIMONIALS.map((t, i) => (
              <motion.div
                key={t.name}
                className="lp2-testimonial-card"
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: '-40px' }}
                transition={{ duration: 0.45, delay: i * 0.08 }}
              >
                <div className="lp2-testimonial-mark">“</div>
                <p>{t.text}</p>
                <div className="lp2-testimonial-person">
                  <div>{t.name.charAt(0)}</div>
                  <span>
                    <strong>{t.name}</strong>
                    <small>{t.exam}</small>
                  </span>
                </div>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Free Study Notes Section with Side-Swipe Carousel ── */}
      <section className="lp2-section" id="study-notes" style={{ scrollMarginTop: 80 }}>
        <div className="lp2-section-inner">
          <div className="lp2-section-head" style={{ marginBottom: 28 }}>
            <div className="lp2-eyebrow" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: '#10b981' }}>
              <Sparkles size={14} /> Free Study Material
            </div>
            <h2 className="lp2-h2">High-Yield Master Revision Notes &amp; Cheat Sheets</h2>
            <p className="lp2-section-p">
              Visual, color-coded revision handbooks crafted to help you review entire subjects in under 30 minutes before your exam. 100% free for registered aspirants.
            </p>
          </div>

          {/* Carousel Controls Bar */}
          <div style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            marginBottom: 16,
            flexWrap: 'wrap',
          }}>
            {/* Quick-switch Category Pills */}
            <div style={{ display: 'flex', gap: 8, overflowX: 'auto', scrollbarWidth: 'none', paddingBottom: 4 }}>
              {LANDING_STUDY_MATERIALS.map((item, idx) => {
                const active = studySlideIdx === idx;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setStudySlideIdx(idx)}
                    style={{
                      border: active ? '1px solid #2563eb' : '1px solid var(--c-border)',
                      background: active ? '#2563eb' : 'var(--c-surface)',
                      color: active ? '#ffffff' : 'var(--c-subtext)',
                      padding: '6px 14px',
                      borderRadius: 99,
                      fontSize: 12.5,
                      fontWeight: active ? 700 : 500,
                      cursor: 'pointer',
                      whiteSpace: 'nowrap',
                      transition: 'all 0.15s ease',
                    }}
                  >
                    {item.tabLabel}
                  </button>
                );
              })}
            </div>

            {/* Next / Prev Arrow Buttons */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginLeft: 'auto' }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--c-subtext)', marginRight: 4 }}>
                {studySlideIdx + 1} / {LANDING_STUDY_MATERIALS.length}
              </span>
              <button
                type="button"
                onClick={handlePrevStudy}
                aria-label="Previous handbook"
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 99,
                  border: '1px solid var(--c-border)',
                  background: 'var(--c-surface)',
                  color: 'var(--c-text)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                }}
              >
                <ChevronLeft size={18} />
              </button>
              <button
                type="button"
                onClick={handleNextStudy}
                aria-label="Next handbook"
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 99,
                  border: '1px solid var(--c-border)',
                  background: 'var(--c-surface)',
                  color: 'var(--c-text)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                }}
              >
                <ChevronRight size={18} />
              </button>
            </div>
          </div>

          {/* Swipeable Slide Card */}
          <div
            onTouchStart={handleStudyTouchStart}
            onTouchEnd={handleStudyTouchEnd}
            style={{
              background: 'var(--c-surface)',
              border: '1.5px solid rgba(37, 99, 235, 0.25)',
              borderRadius: 20,
              padding: 'clamp(20px, 3.5vw, 36px)',
              boxShadow: '0 12px 36px -12px rgba(37, 99, 235, 0.12)',
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
              gap: 32,
              alignItems: 'center',
              userSelect: 'none',
              transition: 'opacity 0.2s ease',
            }}
          >
            {/* Book Cover Frame (Aspect Ratio Preserved, No Clipping) */}
            <div style={{ display: 'flex', justifyContent: 'center' }}>
              <div style={{
                position: 'relative',
                width: '100%',
                maxWidth: 270,
                aspectRatio: '1 / 1.414',
                borderRadius: 14,
                overflow: 'hidden',
                boxShadow: '0 16px 36px rgba(15, 23, 42, 0.2)',
                border: '1px solid var(--c-border)',
                background: '#ffffff',
              }}>
                <img
                  src={currentStudyItem.coverImage}
                  alt={currentStudyItem.title}
                  style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }}
                  loading="lazy"
                />
                <div style={{
                  position: 'absolute',
                  top: 12,
                  left: 12,
                  background: currentStudyItem.badgeColor,
                  color: '#ffffff',
                  fontSize: 10.5,
                  fontWeight: 800,
                  padding: '3px 9px',
                  borderRadius: 6,
                  letterSpacing: '0.04em',
                }}>
                  {currentStudyItem.badge}
                </div>
              </div>
            </div>

            {/* Content & Action Column */}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 12, fontWeight: 750, color: '#2563eb', background: 'rgba(37, 99, 235, 0.1)', padding: '2px 8px', borderRadius: 5 }}>
                  {currentStudyItem.category}
                </span>
                <span style={{ fontSize: 12, color: 'var(--c-subtext)' }}>• {currentStudyItem.stats}</span>
              </div>

              <h3 style={{ fontSize: 'clamp(20px, 2.6vw, 25px)', fontWeight: 850, color: 'var(--c-text)', margin: '0 0 12px 0', lineHeight: 1.25 }}>
                {currentStudyItem.title}
              </h3>

              <p style={{ fontSize: 14, color: 'var(--c-subtext)', lineHeight: 1.6, margin: '0 0 18px 0' }}>
                {currentStudyItem.description}
              </p>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 7, marginBottom: 22 }}>
                {currentStudyItem.points.map((pt, i) => (
                  <div key={i} style={{ fontSize: 13, color: 'var(--c-text)', display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ color: currentStudyItem.badgeColor }}>✓</span>
                    <span>{pt}</span>
                  </div>
                ))}
              </div>

              {currentStudyItem.status === 'available' ? (
                <div>
                  <button
                    type="button"
                    className="lp2-btn-primary"
                    onClick={onLogin}
                    style={{ width: '100%', maxWidth: 360, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}
                  >
                    <Lock size={16} /> Sign In to Download Free PDF
                  </button>
                  <div style={{ fontSize: 12, color: 'var(--c-subtext)', marginTop: 8 }}>
                    Instant unlock upon signing in with your Google account.
                  </div>
                </div>
              ) : (
                <div>
                  <button
                    type="button"
                    disabled
                    style={{
                      width: '100%',
                      maxWidth: 360,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 8,
                      padding: '12px 20px',
                      background: 'var(--c-surface-2)',
                      color: 'var(--c-subtext)',
                      border: '1px solid var(--c-border)',
                      borderRadius: 12,
                      fontSize: 13.5,
                      fontWeight: 700,
                      cursor: 'not-allowed',
                    }}
                  >
                    <Clock size={16} /> In Preparation — Releasing Soon
                  </button>
                  <div style={{ fontSize: 12, color: 'var(--c-subtext)', marginTop: 8 }}>
                    Curating syllabus traps, diagrams, and formulas. Swipe to explore available notes.
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Swipe Indicator Dots */}
          <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 8, marginTop: 18 }}>
            {LANDING_STUDY_MATERIALS.map((_, dotIdx) => (
              <button
                key={dotIdx}
                type="button"
                onClick={() => setStudySlideIdx(dotIdx)}
                aria-label={`Go to slide ${dotIdx + 1}`}
                style={{
                  width: studySlideIdx === dotIdx ? 24 : 8,
                  height: 8,
                  borderRadius: 99,
                  background: studySlideIdx === dotIdx ? '#2563eb' : 'var(--c-border)',
                  border: 'none',
                  cursor: 'pointer',
                  padding: 0,
                  transition: 'all 0.2s ease',
                }}
              />
            ))}
          </div>

        </div>
      </section>

      {/* ── Pricing ── */}
      <section className="lp2-section" id="pricing" ref={pricingRef}>
        <div className="lp2-section-inner">
          <div className="lp2-section-head">
            <div className="lp2-eyebrow">Launch Offer</div>
            <h2 className="lp2-h2">First 100 aspirants get {PREMIUM_OFFER.discount} Premium.</h2>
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

      {/* ── FAQ ── */}
      <section className="lp2-section lp2-section-alt" id="faq">
        <div className="lp2-section-inner">
          <div className="lp2-section-head">
            <div className="lp2-eyebrow">FAQ</div>
            <h2 className="lp2-h2">Frequently Asked Questions</h2>
            <p className="lp2-section-p">Everything you need to know before you start.</p>
          </div>
          <FaqList />
        </div>
      </section>

      {/* ── Final CTA ── */}
      <section className="lp2-cta-section">
        {/* Decorative SVG arc */}
        <svg className="lp2-cta-arc" viewBox="0 0 1440 120" preserveAspectRatio="none" aria-hidden>
          <path d="M0,60 C360,110 1080,10 1440,60 L1440,0 L0,0 Z" fill="var(--lp-bg-alt)" />
        </svg>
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
              Stop practising blind.<br />
              <span className="lp2-h1-accent">Start practising what actually appeared.</span>
            </h2>
            <p className="lp2-cta-p">
              Every minute spent on questions your exam never asked is a minute wasted.
              Real papers. Real patterns. Every commission.
            </p>
            <motion.button
              className="lp2-btn-primary lp2-btn-primary-lg"
              onClick={onLogin}
              whileHover={{ scale: 1.04 }}
              whileTap={{ scale: 0.97 }}
            >
              Start your free trial <ArrowRight size={18} />
            </motion.button>
            <div style={{ marginTop: 16, fontSize: 12, color: 'var(--lp-text-4)' }}>
              No credit card · Cancel anytime · Free questions saved automatically
            </div>
          </motion.div>
        </div>
      </section>

      {/* ── Footer ── */}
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
                <h3>Resources</h3>
                <a
                  href="#study-notes"
                  onClick={(e) => {
                    e.preventDefault();
                    document.getElementById('study-notes')?.scrollIntoView({ behavior: 'smooth' });
                  }}
                >
                  Free Study Notes
                </a>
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

    </div>
  );
}
