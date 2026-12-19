import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from 'motion/react';
import { ArrowRight, BookOpenCheck, CalendarDays, Check, CheckCircle2, Instagram, Landmark, Moon, Play, Plus, Shield, Sun, Twitter } from 'lucide-react';
import { getCommissionEmblemSrc } from '../lib/displayMeta';
import type { CatalogSummary, FeedSummary } from '../types';
import { getLandingPricingFeatures, PREMIUM_OFFER, PREMIUM_PLANS } from '../lib/pricing';
import { PUBLIC_PAGE_CONFIG, type PublicLandingPath } from '../lib/seoRoutes';
import { LandingSprint } from '../components/sprint/LandingSprint';
import { SPRINT_URL } from '../components/sprint/SprintCard';
import { formatQuestionCount, getCatalogStats } from './landing/landingData';
import { HeroDemo } from './landing/HeroDemo';
import { TryQuestions } from './landing/TryQuestions';
import { FeatureTour } from './landing/FeatureTour';
import { HabitSection } from './landing/HabitSection';
import { StudentReviews } from './landing/StudentReviews';
import { CurrentAffairsSection } from './landing/CurrentAffairsSection';
import { useCountUp } from './landing/landingHooks';
import { PoliceSiPapers } from './landing/PoliceSiPapers';
import { LandingMocks, LandingTopBar } from '../components/testSeries/TestSeriesPromo';
import { POLICE_SI_FAQS } from '../lib/policeSiPapers';
import { FOOTER_HUBS } from '../lib/footerHubs';
import { ExamMarquee, Exams, Faq, FinalCta, HowItWorks, Pricing, StudyNotes, VideoDemo } from './landing/LandingSections';
import '../styles/play/landing.css';
import '../styles/play/landing-motion.css';

/* Public landing page (and the SEO pages that share it) in the "Play" design.
   Numbers come from the live catalogue; there are no invented users, reviews or claims. */

interface LandingPageProps {
  onLogin: () => void;
  onUpgrade: () => void;
  catalogSummary: CatalogSummary | null;
  feedSummary: FeedSummary | null;
  /** When true, Firebase auth is still resolving. The page renders immediately. */
  authLoading?: boolean;
  /** Owned by App, so the choice made here is the same one the app uses. */
  theme: 'light' | 'dark';
  toggleTheme: () => void;
}

const NAV = [
  { href: '/#features', label: 'Features' },
  { href: '/#play', label: 'Daily habit' },
  { href: '/#commissions', label: 'Exams' },
  { href: '/test-series', label: 'Free mocks' },
  { href: '/current-affairs', label: 'Current affairs' },
  { href: '/#study-notes', label: 'Free notes' },
  { href: '/#pricing', label: 'Pricing' },
];

const HERO_EXAMS = [
  { label: 'UPSC', key: 'UPSC' },
  { label: 'APPSC', key: 'APPSC' },
  { label: 'TSPSC', key: 'TSPSC' },
  { label: 'Police SI', key: 'TSLPRB' },
];

/** The exam in the headline, as a glass chip with the board's emblem that flips to the next board
    every few seconds. Screen readers get one fixed sentence. */
function ExamBadge() {
  const reduce = useReducedMotion() ?? false;
  const [i, setI] = useState(0);
  useEffect(() => {
    if (reduce) return;
    const t = window.setInterval(() => setI(n => (n + 1) % HERO_EXAMS.length), 2600);
    return () => window.clearInterval(t);
  }, [reduce]);
  const exam = HERO_EXAMS[i];
  const emblem = exam.key === 'TSLPRB' ? null : getCommissionEmblemSrc(exam.key);
  return (
    <>
      <span className="ln-sr">your exam</span>
      <motion.span
        layout={!reduce}
        className="ln-exam-badge"
        aria-hidden="true"
        transition={{ layout: { type: 'spring', stiffness: 380, damping: 32 } }}
      >
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.span
            key={exam.label}
            className="ln-exam-badge-in"
            initial={{ y: '110%', rotateX: -70, opacity: 0 }}
            animate={{ y: 0, rotateX: 0, opacity: 1 }}
            exit={{ y: '-110%', rotateX: 70, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 420, damping: 30 }}
          >
            <span className="ln-exam-badge-icon">{emblem ? <img src={emblem} alt="" /> : <Shield size={22} strokeWidth={2.6} />}</span>
            {exam.label}
          </motion.span>
        </AnimatePresence>
      </motion.span>
    </>
  );
}

/** Moves the hero's floating pieces a little with the mouse, for depth. Off for touch and reduced motion. */
function useHeroParallax(ref: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = ref.current;
    if (!el || !window.matchMedia?.('(hover: hover) and (pointer: fine)').matches) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let frame = 0;
    const onMove = (e: MouseEvent) => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        const r = el.getBoundingClientRect();
        el.style.setProperty('--mx', ((e.clientX - r.left) / r.width - 0.5).toFixed(3));
        el.style.setProperty('--my', ((e.clientY - r.top) / r.height - 0.5).toFixed(3));
      });
    };
    el.addEventListener('mousemove', onMove);
    return () => { el.removeEventListener('mousemove', onMove); if (frame) window.cancelAnimationFrame(frame); };
  }, [ref]);
}

/** A hero fact whose number counts up when the page opens. */
function CountFact({ value, suffix = '', label, format, icon }: { value: number; suffix?: string; label: string; format?: (n: number) => string; icon: React.ReactNode }) {
  const reduce = typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const shown = useCountUp(value, true, 1500, reduce);
  return (
    <li>
      <span className="ln-fact-icon" aria-hidden="true">{icon}</span>
      <span><b>{format ? format(shown) : shown.toLocaleString('en-IN')}{suffix}</b><small>{label}</small></span>
    </li>
  );
}

/** Thin bar under the header that fills as the visitor scrolls, and a shadow once they leave the top. */
function useScrollChrome(headerRef: React.RefObject<HTMLElement | null>, barRef: React.RefObject<HTMLSpanElement | null>) {
  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const doc = document.documentElement;
      const max = Math.max(1, doc.scrollHeight - window.innerHeight);
      const share = Math.min(1, Math.max(0, window.scrollY / max));
      if (barRef.current) barRef.current.style.transform = `scaleX(${share})`;
      if (headerRef.current) headerRef.current.toggleAttribute('data-scrolled', window.scrollY > 8);
    };
    const onScroll = () => { if (!frame) frame = window.requestAnimationFrame(update); };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [headerRef, barRef]);
}

function LogoMark({ size = 32 }: { size?: number }) {
  return <img src="/pwa-192x192.png?v=original-logo" alt="" width={size} height={size} aria-hidden="true" className="ln-logo" />;
}

/** Reveal cards as they scroll into view. Without IntersectionObserver everything shows at once. */
function useReveal(rootRef: React.RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const items = Array.from(root.querySelectorAll<HTMLElement>('.ln-reveal:not([data-in])'));
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduce || typeof IntersectionObserver === 'undefined') {
      items.forEach(el => el.setAttribute('data-in', ''));
      return;
    }
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.setAttribute('data-in', '');
          io.unobserve(entry.target);
        }
      });
    }, { rootMargin: '0px 0px -40px 0px', threshold: 0.08 });
    items.forEach(el => io.observe(el));
    return () => io.disconnect();
  });
}

const PHONE_FOOTER = '(max-width: 640px)';

/** True on phone-width screens, where the footer sections fold up. */
function usePhoneFooter(): boolean {
  const [phone, setPhone] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.(PHONE_FOOTER).matches);
  useEffect(() => {
    const mq = window.matchMedia?.(PHONE_FOOTER);
    if (!mq) return;
    const sync = () => setPhone(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);
  return phone;
}

/** A footer section: always open on wide screens; on phones a row you tap to open.
 *  Its links stay in the page either way, so search engines still read them. */
function FooterCol({ title, twoUp, children }: { title: string; twoUp?: boolean; children: ReactNode }) {
  const phone = usePhoneFooter();
  return (
    <details key={phone ? 'phone' : 'wide'} className="ln-fcol" open={phone ? undefined : true}>
      <summary onClick={(e) => { if (!phone) e.preventDefault(); }} tabIndex={phone ? undefined : -1}>
        <h3>{title}</h3>
        <Plus size={18} aria-hidden="true" className="ln-fcol-icon" />
      </summary>
      <div className={twoUp ? 'ln-fcol-links ln-fcol-two' : 'ln-fcol-links'}>{children}</div>
    </details>
  );
}

export function LandingPage({ onLogin, onUpgrade, catalogSummary, theme, toggleTheme }: LandingPageProps) {
  const { totalQuestions, commissionCount, yearCount, questionsFor } = getCatalogStats(catalogSummary);
  const pricingFeatures = getLandingPricingFeatures(totalQuestions);
  const rootRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  const barRef = useRef<HTMLSpanElement>(null);
  const heroRef = useRef<HTMLElement>(null);
  const [publicPath, setPublicPath] = useState<PublicLandingPath>(() => {
    const path = window.location.pathname as PublicLandingPath;
    return PUBLIC_PAGE_CONFIG[path] ? path : '/';
  });
  const pageConfig = PUBLIC_PAGE_CONFIG[publicPath];
  const isSectionPath = publicPath === '/pricing' || publicPath === '/exams';
  const isHome = publicPath === '/' || isSectionPath;
  const heroConfig = isSectionPath ? PUBLIC_PAGE_CONFIG['/'] : pageConfig;
  const isPoliceSi = publicPath === '/police-si-pyq';

  useReveal(rootRef);
  useScrollChrome(headerRef, barRef);
  useHeroParallax(heroRef);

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
    if (!isSectionPath) return;
    const targetId = publicPath === '/pricing' ? 'pricing' : 'commissions';
    window.requestAnimationFrame(() => {
      document.getElementById(targetId)?.scrollIntoView({ block: 'start' });
    });
  }, [isSectionPath, publicPath]);

  const scrollTo = (e: React.MouseEvent<HTMLAnchorElement>, href: string) => {
    const id = href.split('#')[1];
    const el = id ? document.getElementById(id) : null;
    if (!el || window.location.pathname !== '/') return;
    e.preventDefault();
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="ln" ref={rootRef}>
      {isHome && <LandingTopBar />}
      <header className="ln-header" ref={headerRef}>
        <span className="ln-scrollbar" ref={barRef} aria-hidden="true" />
        <div className="ln-header-inner">
          <a href="/" className="ln-brand" aria-label="ParikshaGPT home">
            <LogoMark />
            <span>Pariksha<b>GPT</b></span>
          </a>
          <nav className="ln-nav" aria-label="Main">
            {NAV.map(item => (
              <a key={item.href} href={item.href} onClick={(e) => scrollTo(e, item.href)}>{item.label}</a>
            ))}
          </nav>
          <div className="ln-header-actions">
            <button type="button" className="ln-icon-btn" onClick={toggleTheme} aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}>
              {theme === 'light' ? <Moon size={17} /> : <Sun size={17} />}
            </button>
            <button type="button" className="ln-link-btn" onClick={onLogin}>Sign in</button>
            <button type="button" className="ln-btn ln-btn-sm" onClick={onLogin}>Start free</button>
          </div>
        </div>
      </header>

      <main>
        <section className="ln-hero" ref={heroRef} aria-labelledby="ln-hero-title">
          <div className="ln-hero-bg" aria-hidden="true"><i /><i /><i /></div>
          <div className="ln-inner ln-hero-grid">
            <div className="ln-hero-copy">
              <span className="ln-eyebrow">
                <span className="ln-eyebrow-dot" aria-hidden="true" />
                {isHome ? 'Real previous-year papers · AI explanations' : heroConfig.eyebrow}
              </span>
              <h1 id="ln-hero-title" className={isHome ? undefined : 'ln-h1-long'}>
                {isHome ? (
                  <>
                    <LayoutGroup>
                      <span className="ln-h1-row">
                        <motion.span layout="position" transition={{ type: 'spring', stiffness: 380, damping: 32 }}>Crack</motion.span>{' '}
                        <ExamBadge />
                      </span>
                    </LayoutGroup>
                    <span className="ln-hero-line2">with real previous papers.</span>
                  </>
                ) : heroConfig.title}
              </h1>
              <p className="ln-hero-text">
                {isHome
                  ? 'Practise official exam papers, get every answer explained in three simple steps, and see exactly what to revise next. A few minutes a day is enough.'
                  : heroConfig.description}
              </p>
              <div className="ln-hero-actions">
                <button type="button" className="ln-btn ln-btn-lg ln-btn-hero" onClick={onLogin}>
                  {isHome ? 'Start practising free' : heroConfig.ctaLabel} <ArrowRight size={18} />
                </button>
                {isHome ? (
                  <a href="/#try" onClick={(e) => scrollTo(e, '/#try')} className="ln-btn ln-btn-ghost ln-btn-lg ln-btn-glass"><Play size={16} /> Try 3 questions</a>
                ) : (
                  <a href={heroConfig.secondaryHref} className="ln-btn ln-btn-ghost ln-btn-lg ln-btn-glass">{heroConfig.secondaryLabel}</a>
                )}
              </div>
              <ul className="ln-facts" aria-label="What is inside">
                <CountFact icon={<BookOpenCheck size={18} />} value={totalQuestions} format={formatQuestionCount} label="real questions" />
                <CountFact icon={<Landmark size={18} />} value={commissionCount} label="exam boards" />
                <CountFact icon={<CalendarDays size={18} />} value={yearCount} suffix="+" label="years of papers" />
              </ul>
            </div>
            <div className="ln-hero-visual">
              <HeroDemo />
              <p className="ln-hero-caption">A short demo with example questions.</p>
            </div>
          </div>
        </section>

        {isHome && <LandingMocks />}

        {!isHome && (
          <section className="ln-section ln-guide" aria-labelledby="ln-guide-title">
            <div className="ln-inner">
              <div className="ln-guide-card">
                <div>
                  <span className="ln-kicker">ParikshaGPT guide</span>
                  <h2 id="ln-guide-title">{pageConfig.panelTitle}</h2>
                  <p>{pageConfig.panelCopy}</p>
                </div>
                <ul className="ln-ticks">
                  {pageConfig.points.map(point => <li key={point}><CheckCircle2 size={17} /> {point}</li>)}
                </ul>
              </div>
            </div>
          </section>
        )}

        {isPoliceSi && <PoliceSiPapers />}

        <ExamMarquee />

        <div className="ln-offer">
          <div className="ln-inner ln-offer-inner">
            <span className="ln-offer-badge">{PREMIUM_OFFER.discount}</span>
            <p><b>{PREMIUM_OFFER.label}.</b> 6 months for {PREMIUM_PLANS.half_yearly.price}, 12 months for {PREMIUM_PLANS.yearly.price}, while early seats last.</p>
            <button type="button" onClick={onUpgrade}>See plans <ArrowRight size={15} /></button>
          </div>
        </div>

        <HowItWorks />
        <CurrentAffairsSection />
        <FeatureTour />
        <TryQuestions onLogin={onLogin} />
        <HabitSection />
        <div className="ln-sprint"><LandingSprint /></div>
        <VideoDemo onLogin={onLogin} />
        <Exams questionsFor={questionsFor} />
        <StudyNotes onLogin={onLogin} />
        <StudentReviews />
        <Pricing onLogin={onLogin} onUpgrade={onUpgrade} features={pricingFeatures} />
        {isPoliceSi ? <Faq items={POLICE_SI_FAQS} title="Police SI papers: questions students ask" /> : <Faq />}
        <FinalCta onLogin={onLogin} />
      </main>

      <footer className="ln-footer">
        <div className="ln-inner">
          <div className="ln-footer-main">
            <div className="ln-footer-brand">
              <a href="/" className="ln-brand"><LogoMark size={28} /><span>Pariksha<b>GPT</b></span></a>
              <p>Practice from official previous-year papers for Indian government exams, with explanations and a clear next step.</p>
              <div className="ln-social">
                <a href="https://x.com/ParikshaGPT" target="_blank" rel="noopener noreferrer" aria-label="ParikshaGPT on X"><Twitter size={17} /></a>
                <a href="https://www.instagram.com/parikshagpt/" target="_blank" rel="noopener noreferrer" aria-label="ParikshaGPT on Instagram"><Instagram size={17} /></a>
              </div>
            </div>
            <div className="ln-footer-cols">
              <FooterCol title="Product">
                <a href="/#features">Features</a>
                <a href="/#how">How it works</a>
                <a href="/#pricing">Pricing</a>
                <a href={SPRINT_URL}>Sprint</a>
                <button type="button" onClick={onLogin}>Sign in</button>
              </FooterCol>
              <FooterCol title="Exams">
                <a href="/upsc-pyq">UPSC</a>
                <a href="/appsc-pyq">APPSC</a>
                <a href="/tspsc-pyq">TSPSC</a>
                <a href="/police-si-pyq">Police SI</a>
                <a href="/papers">Solved papers</a>
              </FooterCol>
              <FooterCol title="Previous papers" twoUp>
                {FOOTER_HUBS.map(h => <a key={h.href} href={h.href}>{h.label}</a>)}
              </FooterCol>
              <FooterCol title="Help">
                <a href="/#study-notes" onClick={(e) => scrollTo(e, '/#study-notes')}>Free study notes</a>
                <a href="/current-affairs">Daily current affairs</a>
                <a href="/#faq">FAQ</a>
                <a href="/contact">Contact</a>
              </FooterCol>
              <FooterCol title="Legal">
                <a href="/legal">Privacy policy</a>
                <a href="/legal">Terms</a>
              </FooterCol>
            </div>
          </div>
          <div className="ln-footer-bottom">
            <span>© {new Date().getFullYear()} ParikshaGPT</span>
            <span className="ln-footer-made"><Check size={14} /> Made for focused exam preparation</span>
          </div>
        </div>
      </footer>
    </div>
  );
}

