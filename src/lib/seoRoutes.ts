import { PREMIUM_OFFER } from './pricing';

/** Single source of truth for public-page SEO metadata.
 * Consumed by LandingPage.tsx (client-side title/description/canonical swap)
 * AND by scripts/generate-seo-pages.ts (build-time static HTML per route,
 * for crawlers/social-preview bots that never execute JS). Keeping one file
 * means marketing copy edits can't silently drift out of sync between the
 * two consumers. */

export type PublicLandingPath =
  | '/'
  | '/pricing'
  | '/exams'
  | '/upsc-pyq'
  | '/appsc-pyq'
  | '/tspsc-pyq'
  | '/police-si-pyq'
  | '/contact';

export interface BreadcrumbItem {
  name: string;
  item: string;
}

export interface PublicPageConfig {
  path: PublicLandingPath;
  title: string;
  metaTitle: string;
  description: string;
  /** Open Graph / Twitter card title — trimmed for social-preview rendering,
   * distinct from metaTitle only when the full title runs long. */
  ogTitle: string;
  ogDescription: string;
  eyebrow: string;
  ctaLabel: string;
  secondaryHref: string;
  secondaryLabel: string;
  panelTitle: string;
  panelCopy: string;
  points: string[];
  /** BreadcrumbList items for structured data injection at build time. */
  breadcrumbItems: BreadcrumbItem[];
}

export const PUBLIC_PAGE_CONFIG: Record<PublicLandingPath, PublicPageConfig> = {
  '/': {
    path: '/',
    title: 'Stop guessing what to practise. Attempt real PYQ papers and learn from every mistake.',
    metaTitle: 'ParikshaGPT | Practice UPSC, APPSC & TSPSC PYQs with AI Explanations',
    description: 'ParikshaGPT turns official UPSC, APPSC, TSPSC and police exam papers into timed mocks, topic practice, saved attempts, and explanation-led mistake review.',
    ogTitle: 'ParikshaGPT — Practice UPSC & State PSC PYQs with AI Explanations',
    ogDescription: 'Official PYQs from UPSC, APPSC, TSPSC, APSLPRB and TSLPRB. AI explanations, timed mocks, attempt history, and Pattern Intelligence. Free trial — no card needed.',
    eyebrow: 'Free paper for every commission · Premium unlocks the full bank',
    ctaLabel: 'Start free trial',
    secondaryHref: '/#pricing',
    secondaryLabel: 'View pricing',
    panelTitle: 'Built for serious PYQ revision',
    panelCopy: 'Use real papers to understand exam patterns, traps, and weak areas instead of practising random questions.',
    points: ['Official previous year papers', 'Timed exam mode', 'Mistake review with explanations'],
    breadcrumbItems: [
      { name: 'Home', item: 'https://parikshagpt.in/' },
    ],
  },
  '/pricing': {
    path: '/pricing',
    title: 'Launch pricing for complete PYQ access across live commissions.',
    metaTitle: 'ParikshaGPT Pricing | Premium PYQ Practice Plans',
    description: `${PREMIUM_OFFER.shortLabel} get ${PREMIUM_OFFER.discount} Premium. Start with one free paper per commission, then upgrade to unlock all verified papers, exam mode, practice mode, bookmarks, attempt history, and future additions.`,
    ogTitle: 'ParikshaGPT Pricing — Premium PYQ Practice Plans',
    ogDescription: `${PREMIUM_OFFER.shortLabel} get ${PREMIUM_OFFER.discount} Premium. One free paper per commission, then unlock every verified paper, exam mode, and attempt history.`,
    eyebrow: `${PREMIUM_OFFER.shortLabel} · ${PREMIUM_OFFER.discount}`,
    ctaLabel: 'Unlock premium',
    secondaryHref: '/#commissions',
    secondaryLabel: 'See exams',
    panelTitle: 'What premium unlocks',
    panelCopy: 'Premium is designed for aspirants who want complete paper access, saved attempts, and structured revision across commissions.',
    points: ['All live verified papers', 'Practice and exam mode access', '100 bookmarks on free plan, more with premium'],
    breadcrumbItems: [
      { name: 'Home', item: 'https://parikshagpt.in/' },
      { name: 'Pricing', item: 'https://parikshagpt.in/pricing' },
    ],
  },
  '/exams': {
    path: '/exams',
    title: 'Practice verified papers from UPSC, APPSC, TSPSC and police boards.',
    metaTitle: 'ParikshaGPT Exams | UPSC, APPSC, TSPSC & Police PYQ Practice',
    description: 'Browse the live ParikshaGPT exam bank across UPSC, APPSC, TSPSC, APSLPRB and TSLPRB. SSC and more commissions are added after verification.',
    ogTitle: 'ParikshaGPT Exams — UPSC, APPSC, TSPSC & Police PYQ Practice',
    ogDescription: 'Browse the live exam bank across UPSC, APPSC, TSPSC, APSLPRB and TSLPRB — verified papers only, more commissions added carefully.',
    eyebrow: 'Verified exam coverage · More papers added carefully',
    ctaLabel: 'Explore free papers',
    secondaryHref: '/#pricing',
    secondaryLabel: 'View plans',
    panelTitle: 'Exam coverage that stays honest',
    panelCopy: 'Only papers with verified questions and answer keys are promoted as live. Upcoming exams stay clearly marked until the bank is ready.',
    points: ['UPSC Prelims, CDS, CAPF and NDA GS', 'APPSC and TSPSC Group papers', 'APSLPRB and TSLPRB SI papers'],
    breadcrumbItems: [
      { name: 'Home', item: 'https://parikshagpt.in/' },
      { name: 'Exams', item: 'https://parikshagpt.in/exams' },
    ],
  },
  '/upsc-pyq': {
    path: '/upsc-pyq',
    title: 'Practice UPSC previous year questions with explanations and pattern tags.',
    metaTitle: 'UPSC PYQ Practice | ParikshaGPT',
    description: 'Attempt official UPSC PYQs in practice or timed exam mode, then review mistakes with explanations, topics, traps and question-frame intelligence.',
    ogTitle: 'UPSC PYQ Practice with AI Explanations | ParikshaGPT',
    ogDescription: 'Attempt official UPSC previous year questions in practice or timed exam mode, then review mistakes with explanations and pattern tags.',
    eyebrow: 'UPSC PYQ practice · Official questions only',
    ctaLabel: 'Start UPSC practice',
    secondaryHref: '/pricing',
    secondaryLabel: 'Unlock all papers',
    panelTitle: 'UPSC revision, built around actual papers',
    panelCopy: 'Use past papers to identify repeating frames, statement traps, and topics that repeatedly cost marks.',
    points: ['Prelims GS practice', 'Timed mock attempts', 'Mistake review and topic accuracy'],
    breadcrumbItems: [
      { name: 'Home', item: 'https://parikshagpt.in/' },
      { name: 'Exams', item: 'https://parikshagpt.in/exams' },
      { name: 'UPSC PYQs', item: 'https://parikshagpt.in/upsc-pyq' },
    ],
  },
  '/appsc-pyq': {
    path: '/appsc-pyq',
    title: 'Prepare for APPSC with official previous year question papers.',
    metaTitle: 'APPSC PYQ Practice | ParikshaGPT',
    description: 'Practice verified APPSC papers with explanations, topic breakdowns, timed mocks and saved attempt history.',
    ogTitle: 'APPSC PYQ Practice | ParikshaGPT',
    ogDescription: 'Practice verified APPSC papers with explanations, topic breakdowns, timed mocks and saved attempt history.',
    eyebrow: 'APPSC practice · Group papers and state exams',
    ctaLabel: 'Start APPSC practice',
    secondaryHref: '/exams',
    secondaryLabel: 'See all exams',
    panelTitle: 'APPSC preparation with a clear revision loop',
    panelCopy: 'Move from paper attempts to subject-level clarity, so every mock tells you what to study next.',
    points: ['Group I and Group II coverage', 'AEE General Studies practice', 'Subject and topic performance'],
    breadcrumbItems: [
      { name: 'Home', item: 'https://parikshagpt.in/' },
      { name: 'Exams', item: 'https://parikshagpt.in/exams' },
      { name: 'APPSC PYQs', item: 'https://parikshagpt.in/appsc-pyq' },
    ],
  },
  '/tspsc-pyq': {
    path: '/tspsc-pyq',
    title: 'Practice TSPSC previous year questions with clear mistake review.',
    metaTitle: 'TSPSC PYQ Practice | ParikshaGPT',
    description: 'Use verified TSPSC papers for practice, exam simulation, explanations and weak-area tracking.',
    ogTitle: 'TSPSC PYQ Practice | ParikshaGPT',
    ogDescription: 'Use verified TSPSC papers for practice, exam simulation, explanations and weak-area tracking.',
    eyebrow: 'TSPSC practice · Verified question banks',
    ctaLabel: 'Start TSPSC practice',
    secondaryHref: '/exams',
    secondaryLabel: 'See all exams',
    panelTitle: 'TSPSC practice without dashboard noise',
    panelCopy: 'Focus on real questions, saved attempts, and the subjects that need attention before the next mock.',
    points: ['Group I and Group II papers', 'DAO and AEE practice', 'Attempt history for revision'],
    breadcrumbItems: [
      { name: 'Home', item: 'https://parikshagpt.in/' },
      { name: 'Exams', item: 'https://parikshagpt.in/exams' },
      { name: 'TSPSC PYQs', item: 'https://parikshagpt.in/tspsc-pyq' },
    ],
  },
  '/police-si-pyq': {
    path: '/police-si-pyq',
    title: 'Practice AP and Telangana Police SI papers with timed mocks.',
    metaTitle: 'Police SI PYQ Practice | ParikshaGPT',
    description: 'Practice APSLPRB and TSLPRB SI previous year questions with explanations, exam mode and score review.',
    ogTitle: 'AP & Telangana Police SI PYQ Practice | ParikshaGPT',
    ogDescription: 'Practice APSLPRB and TSLPRB SI previous year questions with explanations, exam mode and score review.',
    eyebrow: 'Police SI PYQs · APSLPRB and TSLPRB',
    ctaLabel: 'Start SI practice',
    secondaryHref: '/pricing',
    secondaryLabel: 'View premium',
    panelTitle: 'Police exam practice with real paper discipline',
    panelCopy: 'Use timed attempts and mistake review to prepare from official board papers instead of generic quizzes.',
    points: ['AP Police SI papers', 'Telangana Police SI papers', 'Practice and exam mode workflows'],
    breadcrumbItems: [
      { name: 'Home', item: 'https://parikshagpt.in/' },
      { name: 'Exams', item: 'https://parikshagpt.in/exams' },
      { name: 'Police SI PYQs', item: 'https://parikshagpt.in/police-si-pyq' },
    ],
  },
  '/contact': {
    path: '/contact',
    title: 'Need help with ParikshaGPT? We are easy to reach.',
    metaTitle: 'Contact ParikshaGPT | Support for Aspirants',
    description: 'Contact ParikshaGPT support for account, payment, exam coverage or question-bank issues.',
    ogTitle: 'Contact ParikshaGPT Support',
    ogDescription: 'Get help with account, payment, exam coverage or question-bank issues.',
    eyebrow: 'Support · Questions, billing and paper coverage',
    ctaLabel: 'Sign in for support',
    secondaryHref: 'mailto:support@parikshagpt.in',
    secondaryLabel: 'Email support',
    panelTitle: 'Contact ParikshaGPT',
    panelCopy: 'For payment, login, paper coverage or question-bank issues, write to support@parikshagpt.in with your registered email address.',
    points: ['Payment and subscription support', 'Question-bank issue reporting', 'Exam coverage requests'],
    breadcrumbItems: [
      { name: 'Home', item: 'https://parikshagpt.in/' },
      { name: 'Contact', item: 'https://parikshagpt.in/contact' },
    ],
  },
};
