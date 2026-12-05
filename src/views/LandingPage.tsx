import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Check, CheckCircle2, Instagram, Moon, Sun, Twitter } from 'lucide-react';
import type { CatalogSummary, FeedSummary } from '../types';
import { getLandingPricingFeatures, PREMIUM_OFFER, PREMIUM_PLANS } from '../lib/pricing';
import { PUBLIC_PAGE_CONFIG, type PublicLandingPath } from '../lib/seoRoutes';
import { LandingSprint } from '../components/sprint/LandingSprint';
import { SPRINT_URL } from '../components/sprint/SprintCard';
import { formatQuestionCount, getCatalogStats } from './landing/landingData';
import { HeroStage } from './landing/LandingVisuals';
import { Exams, Faq, Features, FinalCta, HowItWorks, Pricing, StudyNotes, VideoDemo } from './landing/LandingSections';
import '../styles/play/landing.css';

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
  { href: '/#how', label: 'How it works' },
  { href: '/#features', label: 'Features' },
  { href: '/#commissions', label: 'Exams' },
  { href: '/#study-notes', label: 'Free notes' },
  { href: '/#pricing', label: 'Pricing' },
];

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

export function LandingPage({ onLogin, onUpgrade, catalogSummary, theme, toggleTheme }: LandingPageProps) {
  const { totalQuestions, commissionCount, yearCount, questionsFor } = getCatalogStats(catalogSummary);
  const pricingFeatures = getLandingPricingFeatures(totalQuestions);
  const rootRef = useRef<HTMLDivElement>(null);
  const [publicPath, setPublicPath] = useState<PublicLandingPath>(() => {
    const path = window.location.pathname as PublicLandingPath;
    return PUBLIC_PAGE_CONFIG[path] ? path : '/';
  });
  const pageConfig = PUBLIC_PAGE_CONFIG[publicPath];
  const isSectionPath = publicPath === '/pricing' || publicPath === '/exams';
  const isHome = publicPath === '/' || isSectionPath;
  const heroConfig = isSectionPath ? PUBLIC_PAGE_CONFIG['/'] : pageConfig;

  useReveal(rootRef);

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
      <header className="ln-header">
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
        <section className="ln-hero" aria-labelledby="ln-hero-title">
          <div className="ln-hero-bg" aria-hidden="true"><i /><i /><i /></div>
          <div className="ln-inner ln-hero-grid">
            <div className="ln-hero-copy">
              <span className="ln-eyebrow">
                <span className="ln-eyebrow-dot" aria-hidden="true" />
                {isHome ? 'Real previous-year papers · AI explanations' : heroConfig.eyebrow}
              </span>
              <h1 id="ln-hero-title">
                {isHome ? (
                  <>Practise real exam papers. <span>Know exactly what to revise next.</span></>
                ) : heroConfig.title}
              </h1>
              <p className="ln-hero-text">
                {isHome
                  ? 'ParikshaGPT turns official UPSC, APPSC, TSPSC and police exam papers into practice sets, timed mock tests and clear explanations, then shows you which topics to work on.'
                  : heroConfig.description}
              </p>
              <div className="ln-hero-actions">
                <button type="button" className="ln-btn ln-btn-lg" onClick={onLogin}>
                  {isHome ? 'Start with a free paper' : heroConfig.ctaLabel} <ArrowRight size={18} />
                </button>
                <a href={heroConfig.secondaryHref} className="ln-btn ln-btn-ghost ln-btn-lg">{heroConfig.secondaryLabel}</a>
              </div>
              <ul className="ln-facts" aria-label="What is inside">
                <li><b>{formatQuestionCount(totalQuestions)}</b><small>questions from official papers</small></li>
                <li><b>{commissionCount}</b><small>exam boards</small></li>
                <li><b>{yearCount}+</b><small>years of papers</small></li>
              </ul>
            </div>
            <div className="ln-hero-visual">
              <HeroStage />
              <p className="ln-hero-caption">Screens shown with example data.</p>
            </div>
          </div>
        </section>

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

        <div className="ln-offer">
          <div className="ln-inner ln-offer-inner">
            <span className="ln-offer-badge">{PREMIUM_OFFER.discount}</span>
            <p><b>{PREMIUM_OFFER.label}.</b> 6 months for {PREMIUM_PLANS.half_yearly.price}, 12 months for {PREMIUM_PLANS.yearly.price}, while early seats last.</p>
            <button type="button" onClick={onUpgrade}>See plans <ArrowRight size={15} /></button>
          </div>
        </div>

        <HowItWorks />
        <div className="ln-sprint"><LandingSprint /></div>
        <Features />
        <VideoDemo onLogin={onLogin} />
        <Exams questionsFor={questionsFor} />
        <StudyNotes onLogin={onLogin} />
        <Pricing onLogin={onLogin} onUpgrade={onUpgrade} features={pricingFeatures} />
        <Faq />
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
              <div>
                <h3>Product</h3>
                <a href="/#features">Features</a>
                <a href="/#how">How it works</a>
                <a href="/#pricing">Pricing</a>
                <a href={SPRINT_URL}>Sprint</a>
                <button type="button" onClick={onLogin}>Sign in</button>
              </div>
              <div>
                <h3>Exams</h3>
                <a href="/upsc-pyq">UPSC</a>
                <a href="/appsc-pyq">APPSC</a>
                <a href="/tspsc-pyq">TSPSC</a>
                <a href="/police-si-pyq">Police SI</a>
              </div>
              <div>
                <h3>Help</h3>
                <a href="/#study-notes" onClick={(e) => scrollTo(e, '/#study-notes')}>Free study notes</a>
                <a href="/#faq">FAQ</a>
                <a href="/contact">Contact</a>
              </div>
              <div>
                <h3>Legal</h3>
                <a href="/legal">Privacy policy</a>
                <a href="/legal">Terms</a>
              </div>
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

