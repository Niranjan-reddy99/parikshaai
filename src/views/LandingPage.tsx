import { useRef, useState, useEffect, type CSSProperties } from 'react';
import { motion, useInView, AnimatePresence } from 'motion/react';
import {
  ArrowRight, BarChart3, BookOpenCheck, Brain, CheckCircle2,
  Clock, Moon, ShieldCheck, Sparkles, Sun, TrendingUp, XCircle, Zap,
  Award, Shield, GraduationCap, Target, FileCheck2, History,
} from 'lucide-react';
import type { CatalogSummary, FeedSummary } from '../types';
import { LANDING_PRICING_FEATURES, PREMIUM_PLANS } from '../lib/pricing';
import { getCommissionEmblemSrc } from '../lib/displayMeta';

interface LandingPageProps {
  onLogin: () => void;
  onUpgrade: () => void;
  catalogSummary: CatalogSummary | null;
  feedSummary: FeedSummary | null;
  /** When true, Firebase auth is still resolving. The page renders immediately
   * with sign-in buttons disabled until auth is confirmed. */
  authLoading?: boolean;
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


const MARQUEE_ITEMS = [
  'UPSC Prelims GS', 'UPSC CAPF', 'UPSC CDS', 'APPSC Group I',
  'APPSC Group II', 'TSPSC Group I', 'TSPSC Group II',
  'AP Police SI Mains', 'TS Police SI Mains', 'SSC CGL coming soon',
  'APPSC Forest SO', 'APPSC AEE', 'TSPSC AEE', 'TSPSC DAO',
  'APPSC EO Grade 3', 'UPSC NDA GS', 'AP High Court',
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

type PublicLandingPath =
  | '/'
  | '/pricing'
  | '/exams'
  | '/upsc-pyq'
  | '/appsc-pyq'
  | '/tspsc-pyq'
  | '/police-si-pyq'
  | '/contact';

type PublicPageConfig = {
  path: PublicLandingPath;
  title: string;
  metaTitle: string;
  description: string;
  eyebrow: string;
  ctaLabel: string;
  secondaryHref: string;
  secondaryLabel: string;
  panelTitle: string;
  panelCopy: string;
  points: string[];
};

const PUBLIC_PAGE_CONFIG: Record<PublicLandingPath, PublicPageConfig> = {
  '/': {
    path: '/',
    title: 'Stop guessing what to practise. Attempt real PYQ papers and learn from every mistake.',
    metaTitle: 'ParikshaGPT | Practice UPSC, APPSC & TSPSC PYQs with AI Explanations',
    description: 'ParikshaGPT turns official UPSC, APPSC, TSPSC and police exam papers into timed mocks, topic practice, saved attempts, and explanation-led mistake review.',
    eyebrow: 'Free paper for every commission · Premium unlocks the full bank',
    ctaLabel: 'Start free trial',
    secondaryHref: '/pricing',
    secondaryLabel: 'View pricing',
    panelTitle: 'Built for serious PYQ revision',
    panelCopy: 'Use real papers to understand exam patterns, traps, and weak areas instead of practising random questions.',
    points: ['Official previous year papers', 'Timed exam mode', 'Mistake review with explanations'],
  },
  '/pricing': {
    path: '/pricing',
    title: 'Simple pricing for full PYQ access across live commissions.',
    metaTitle: 'ParikshaGPT Pricing | Premium PYQ Practice Plans',
    description: 'Start with one free paper per commission. Upgrade to unlock all verified papers, exam mode, practice mode, bookmarks, attempt history, and future additions.',
    eyebrow: 'Transparent plans · No per-paper charges',
    ctaLabel: 'Unlock premium',
    secondaryHref: '/exams',
    secondaryLabel: 'See exams',
    panelTitle: 'What premium unlocks',
    panelCopy: 'Premium is designed for aspirants who want complete paper access, saved attempts, and structured revision across commissions.',
    points: ['All live verified papers', 'Practice and exam mode access', '100 bookmarks on free plan, more with premium'],
  },
  '/exams': {
    path: '/exams',
    title: 'Practice verified papers from UPSC, APPSC, TSPSC and police boards.',
    metaTitle: 'ParikshaGPT Exams | UPSC, APPSC, TSPSC & Police PYQ Practice',
    description: 'Browse the live ParikshaGPT exam bank across UPSC, APPSC, TSPSC, APSLPRB and TSLPRB. SSC and more commissions are added after verification.',
    eyebrow: 'Verified exam coverage · More papers added carefully',
    ctaLabel: 'Explore free papers',
    secondaryHref: '/pricing',
    secondaryLabel: 'View plans',
    panelTitle: 'Exam coverage that stays honest',
    panelCopy: 'Only papers with verified questions and answer keys are promoted as live. Upcoming exams stay clearly marked until the bank is ready.',
    points: ['UPSC Prelims, CDS, CAPF and NDA GS', 'APPSC and TSPSC Group papers', 'APSLPRB and TSLPRB SI papers'],
  },
  '/upsc-pyq': {
    path: '/upsc-pyq',
    title: 'Practice UPSC previous year questions with explanations and pattern tags.',
    metaTitle: 'UPSC PYQ Practice | ParikshaGPT',
    description: 'Attempt official UPSC PYQs in practice or timed exam mode, then review mistakes with explanations, topics, traps and question-frame intelligence.',
    eyebrow: 'UPSC PYQ practice · Official questions only',
    ctaLabel: 'Start UPSC practice',
    secondaryHref: '/pricing',
    secondaryLabel: 'Unlock all papers',
    panelTitle: 'UPSC revision, built around actual papers',
    panelCopy: 'Use past papers to identify repeating frames, statement traps, and topics that repeatedly cost marks.',
    points: ['Prelims GS practice', 'Timed mock attempts', 'Mistake review and topic accuracy'],
  },
  '/appsc-pyq': {
    path: '/appsc-pyq',
    title: 'Prepare for APPSC with official previous year question papers.',
    metaTitle: 'APPSC PYQ Practice | ParikshaGPT',
    description: 'Practice verified APPSC papers with explanations, topic breakdowns, timed mocks and saved attempt history.',
    eyebrow: 'APPSC practice · Group papers and state exams',
    ctaLabel: 'Start APPSC practice',
    secondaryHref: '/exams',
    secondaryLabel: 'See all exams',
    panelTitle: 'APPSC preparation with a clear revision loop',
    panelCopy: 'Move from paper attempts to subject-level clarity, so every mock tells you what to study next.',
    points: ['Group I and Group II coverage', 'AEE General Studies practice', 'Subject and topic performance'],
  },
  '/tspsc-pyq': {
    path: '/tspsc-pyq',
    title: 'Practice TSPSC previous year questions with clear mistake review.',
    metaTitle: 'TSPSC PYQ Practice | ParikshaGPT',
    description: 'Use verified TSPSC papers for practice, exam simulation, explanations and weak-area tracking.',
    eyebrow: 'TSPSC practice · Verified question banks',
    ctaLabel: 'Start TSPSC practice',
    secondaryHref: '/exams',
    secondaryLabel: 'See all exams',
    panelTitle: 'TSPSC practice without dashboard noise',
    panelCopy: 'Focus on real questions, saved attempts, and the subjects that need attention before the next mock.',
    points: ['Group I and Group II papers', 'DAO and AEE practice', 'Attempt history for revision'],
  },
  '/police-si-pyq': {
    path: '/police-si-pyq',
    title: 'Practice AP and Telangana Police SI papers with timed mocks.',
    metaTitle: 'Police SI PYQ Practice | ParikshaGPT',
    description: 'Practice APSLPRB and TSLPRB SI previous year questions with explanations, exam mode and score review.',
    eyebrow: 'Police SI PYQs · APSLPRB and TSLPRB',
    ctaLabel: 'Start SI practice',
    secondaryHref: '/pricing',
    secondaryLabel: 'View premium',
    panelTitle: 'Police exam practice with real paper discipline',
    panelCopy: 'Use timed attempts and mistake review to prepare from official board papers instead of generic quizzes.',
    points: ['AP Police SI papers', 'Telangana Police SI papers', 'Practice and exam mode workflows'],
  },
  '/contact': {
    path: '/contact',
    title: 'Need help with ParikshaGPT? We are easy to reach.',
    metaTitle: 'Contact ParikshaGPT | Support for Aspirants',
    description: 'Contact ParikshaGPT support for account, payment, exam coverage or question-bank issues.',
    eyebrow: 'Support · Questions, billing and paper coverage',
    ctaLabel: 'Sign in for support',
    secondaryHref: 'mailto:support@parikshagpt.in',
    secondaryLabel: 'Email support',
    panelTitle: 'Contact ParikshaGPT',
    panelCopy: 'For payment, login, paper coverage or question-bank issues, write to support@parikshagpt.in with your registered email address.',
    points: ['Payment and subscription support', 'Question-bank issue reporting', 'Exam coverage requests'],
  },
};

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

// ── SVG Components ──────────────────────────────────────────────────────────

function LogoMark() {
  return (
    <img src="/pwa-192x192.png" alt="" width="30" height="30" aria-hidden />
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

// ── Interactive hero demo question ─────────────────────────────────────────

function HeroDemoCard({ onLogin, totalQuestions }: { onLogin: () => void; totalQuestions: number }) {
  const [selected, setSelected] = useState<string | null>(null);
  const correct = 'C';
  const revealed = selected !== null;

  const opts = [
    { key: 'A', text: '1 only' },
    { key: 'B', text: '2 only' },
    { key: 'C', text: 'Both 1 and 2' },
    { key: 'D', text: 'Neither 1 nor 2' },
  ];

  return (
    <div className="lp2-demo-card">
      {/* Header */}
      <div className="lp2-demo-header">
        <span className="lp2-demo-badge lp2-demo-badge-blue">UPSC Prelims 2023</span>
        <span className="lp2-demo-badge lp2-demo-badge-purple">History · Q.14</span>
        {!revealed && <span className="lp2-demo-live-pill"><span className="lp2-live-dot" />Try it</span>}
      </div>

      {/* Question */}
      <p className="lp2-demo-q">
        Consider the following statements regarding the Regulating Act of 1773:
      </p>
      <div className="lp2-demo-stmts">
        <div className="lp2-demo-stmt"><span>1.</span> It was the first step taken by British Parliament to control the East India Company.</div>
        <div className="lp2-demo-stmt"><span>2.</span> It established a Supreme Court at Calcutta.</div>
      </div>
      <p className="lp2-demo-stem">Which of the statements given above is/are correct?</p>

      {/* Options */}
      <div className="lp2-demo-opts">
        {opts.map(o => {
          const isCorrect = o.key === correct;
          const isSelected = selected === o.key;
          let cls = 'lp2-demo-opt';
          if (revealed) cls += isCorrect ? ' lp2-demo-opt-correct' : isSelected ? ' lp2-demo-opt-wrong' : ' lp2-demo-opt-dim';
          return (
            <button key={o.key} className={cls} onClick={() => !revealed && setSelected(o.key)}>
              <span className="lp2-demo-key">{o.key}</span>
              <span className="lp2-demo-opt-text">{o.text}</span>
              {revealed && isCorrect && <CheckCircle2 size={14} className="lp2-demo-result-icon" />}
              {revealed && isSelected && !isCorrect && <XCircle size={14} className="lp2-demo-result-icon lp2-demo-result-wrong" />}
            </button>
          );
        })}
      </div>

      {/* Explanation reveal */}
      <AnimatePresence>
        {revealed && (
          <motion.div
            key="exp"
            initial={{ opacity: 0, y: 8, height: 0 }}
            animate={{ opacity: 1, y: 0, height: 'auto' }}
            className="lp2-demo-exp"
          >
            <Sparkles size={13} className="lp2-demo-exp-icon" />
            <span>Both are correct. The Regulating Act 1773 was the first parliamentary intervention into Company affairs and established India's first Supreme Court at Calcutta.</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Pattern tags */}
      {revealed && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.2 }} className="lp2-demo-tags">
          <span className="lp2-mock-ptag lp2-mock-ptag-teal">statement-based</span>
          <span className="lp2-mock-ptag lp2-mock-ptag-amber">elimination</span>
          <span className="lp2-mock-ptag lp2-mock-ptag-blue">is/are trap</span>
        </motion.div>
      )}

      {/* Footer */}
      <div className="lp2-demo-footer">
        {!revealed
          ? <span className="lp2-demo-hint-text">← Select an option to see the answer & explanation</span>
          : (
            <motion.button
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.3 }}
              className="lp2-demo-unlock-btn"
              onClick={onLogin}
            >
              Practice {totalQuestions.toLocaleString()}+ questions like this <ArrowRight size={14} />
            </motion.button>
          )
        }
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

export function LandingPage({ onLogin, onUpgrade, catalogSummary, authLoading = false }: LandingPageProps) {
  const totalQuestions = catalogSummary?.total_questions ?? 8940;
  const commissionMap = catalogSummary?.commission_map ?? {};
  const [publicPath, setPublicPath] = useState<PublicLandingPath>(() => {
    const path = window.location.pathname as PublicLandingPath;
    return PUBLIC_PAGE_CONFIG[path] ? path : '/';
  });
  const pageConfig = PUBLIC_PAGE_CONFIG[publicPath];

  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try { return (localStorage.getItem('lp-theme') as 'light' | 'dark') || 'light'; } catch { return 'light'; }
  });
  const toggleTheme = () => {
    const next = theme === 'light' ? 'dark' : 'light';
    setTheme(next);
    try { localStorage.setItem('lp-theme', next); } catch { /* ignore */ }
  };

  const stepsRef = useRef<HTMLDivElement>(null);
  const stepsInView = useInView(stepsRef, { once: true, margin: '-60px' });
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
    const description = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    if (description) description.content = pageConfig.description;
  }, [pageConfig]);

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
            <a href="/exams" className="lp2-nav-link">Exams</a>
            <a href="/pricing" className="lp2-nav-link">Pricing</a>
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
              {pageConfig.eyebrow}
            </div>

            <h1 className="lp2-h1">
              {pageConfig.title.includes('PYQ papers') ? (
                <>
                  Stop guessing what to practise.{' '}
                  <span className="lp2-h1-accent">Attempt real PYQ papers</span>
                  {' '}and learn from every mistake.
                </>
              ) : pageConfig.title}
            </h1>

            <p className="lp2-hero-p">
              {pageConfig.description}
            </p>

            <div className="lp2-hero-actions">
              <motion.button
                className="lp2-btn-primary"
                onClick={onLogin}
                whileHover={{ scale: 1.03 }}
                whileTap={{ scale: 0.97 }}
              >
                {pageConfig.ctaLabel} <ArrowRight size={16} />
              </motion.button>
              <a href={pageConfig.secondaryHref} className="lp2-btn-ghost">{pageConfig.secondaryLabel}</a>
            </div>

            <div className="lp2-trust-row">
              {['Official papers only', 'One free paper per commission', 'Attempts saved for review'].map(t => (
                <div key={t} className="lp2-trust-item">
                  <CheckCircle2 size={12} color="#14b8a6" />
                  {t}
                </div>
              ))}
            </div>

            {/* Mini stat row under trust badges */}
            <div className="lp2-hero-stats-mini">
              <div className="lp2-hero-stat-mini">
                <span className="lp2-hero-stat-mini-num">{Math.floor(totalQuestions / 1000)}k+</span>
                <span className="lp2-hero-stat-mini-label">Official PYQs</span>
              </div>
              <div className="lp2-hero-stat-sep" />
              <div className="lp2-hero-stat-mini">
                <span className="lp2-hero-stat-mini-num">6+</span>
                <span className="lp2-hero-stat-mini-label">Commissions</span>
              </div>
              <div className="lp2-hero-stat-sep" />
              <div className="lp2-hero-stat-mini">
                <span className="lp2-hero-stat-mini-num">15+</span>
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
            <HeroDemoCard onLogin={onLogin} totalQuestions={totalQuestions} />
          </motion.div>
        </div>
      </section>

      {publicPath !== '/' && (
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
            <span className="lp2-announcement-label">Now live</span>
            <strong>Premium access for full PYQ banks</strong>
            <span>Free users can explore one paper per commission before upgrading.</span>
          </div>
          <button type="button" onClick={onUpgrade}>
            See premium plans <ArrowRight size={14} />
          </button>
        </div>
      </section>

      {/* ── Stats bar ── */}
      <div className="lp2-stats-bar">
        {[
          { to: Math.floor(totalQuestions / 100) * 100, suffix: '+', label: 'Official PYQs' },
          { to: 6, suffix: '+',  label: 'Commissions & growing' },
          { to: 15, suffix: '+', label: 'Years of papers' },
          { to: 22, suffix: '',  label: 'Pattern types tagged' },
        ].map((s, i) => (
          <div key={i} className="lp2-stat">
            <div className="lp2-stat-num"><CountUp to={s.to} suffix={s.suffix} /></div>
            <div className="lp2-stat-label">{s.label}</div>
          </div>
        ))}
      </div>

      {/* ── Marquee ── */}
      <div className="lp2-marquee-wrap">
        <div className="lp2-marquee-clip">
          <div className="lp2-marquee-track">
            {[...MARQUEE_ITEMS, ...MARQUEE_ITEMS].map((item, i) => (
              <span key={i} className="lp2-marquee-item">
                <span className="lp2-marquee-dot" />
                {item}
              </span>
            ))}
          </div>
        </div>
      </div>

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
              const rawCount = Object.entries(commissionMap).find(([k]) => k.toUpperCase().startsWith(c.key))?.[1];
              const count = typeof rawCount === 'number' ? rawCount : 0;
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

      {/* ── Pricing ── */}
      <section className="lp2-section" id="pricing" ref={pricingRef}>
        <div className="lp2-section-inner">
          <div className="lp2-section-head">
            <div className="lp2-eyebrow">Pricing</div>
            <h2 className="lp2-h2">One flat price. Every PYQ. All commissions.</h2>
            <p className="lp2-section-p">No per-exam fees. No subject restrictions. Fixed-duration access.</p>
          </div>

          <div className="lp2-pricing-grid">
            <motion.div className="lp2-pricing-card"
              initial={{ opacity: 0, y: 28 }} animate={pricingInView ? { opacity: 1, y: 0 } : {}}
              transition={{ duration: 0.5, delay: 0.1 }}>
              <div className="lp2-plan-label">{PREMIUM_PLANS.half_yearly.label}</div>
              <div className="lp2-plan-price">
                <span className="lp2-plan-amount">{PREMIUM_PLANS.half_yearly.price}</span>
              </div>
              <div className="lp2-plan-per">{PREMIUM_PLANS.half_yearly.subtext} · all commissions included</div>
              <button className="lp2-plan-cta lp2-plan-cta-ghost" onClick={onUpgrade}>{PREMIUM_PLANS.half_yearly.cta}</button>
              <div className="lp2-plan-divider" />
              <ul className="lp2-plan-features">
                {LANDING_PRICING_FEATURES.map((f, i) => (
                  <li key={i} className="lp2-plan-feature">
                    <CheckCircle2 size={13} color="#14b8a6" style={{ flexShrink: 0 }} />{f}
                  </li>
                ))}
              </ul>
            </motion.div>

            <motion.div className="lp2-pricing-card lp2-pricing-card-featured"
              initial={{ opacity: 0, y: 28 }} animate={pricingInView ? { opacity: 1, y: 0 } : {}}
              transition={{ duration: 0.5, delay: 0.2 }}>
              <div className="lp2-plan-best-badge">{PREMIUM_PLANS.yearly.badge}</div>
              <div className="lp2-plan-label lp2-plan-label-white">{PREMIUM_PLANS.yearly.label}</div>
              <div className="lp2-plan-price">
                <span className="lp2-plan-amount">{PREMIUM_PLANS.yearly.price}</span>
              </div>
              <div className="lp2-plan-per">{PREMIUM_PLANS.yearly.subtext}</div>
              <button className="lp2-plan-cta lp2-plan-cta-primary" onClick={onUpgrade}>
                {PREMIUM_PLANS.yearly.cta} <ArrowRight size={15} />
              </button>
              <div className="lp2-plan-divider lp2-plan-divider-white" />
              <ul className="lp2-plan-features">
                {LANDING_PRICING_FEATURES.map((f, i) => (
                  <li key={i} className="lp2-plan-feature lp2-plan-feature-white">
                    <CheckCircle2 size={13} color="#2dd4bf" style={{ flexShrink: 0 }} />{f}
                  </li>
                ))}
              </ul>
            </motion.div>
          </div>

          <p className="lp2-pricing-note">
            Free trial available — no payment needed to explore. Questions answered before payment are saved.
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
            </div>

            <div className="lp2-footer-columns">
              <div className="lp2-footer-col">
                <h3>Product</h3>
                <a href="/#features">Features</a>
                <a href="/#how">How it works</a>
                <a href="/pricing">Pricing</a>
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

    </div>
  );
}
