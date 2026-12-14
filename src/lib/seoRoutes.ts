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
  | '/contact'
  | '/about'
  | '/legal'
  | '/study-material';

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
}

export const PUBLIC_PAGE_CONFIG: Record<PublicLandingPath, PublicPageConfig> = {
  '/': {
    path: '/',
    title: 'Stop guessing what to practise. Attempt real PYQ papers and learn from every mistake.',
    metaTitle: 'ParikshaGPT: UPSC, APPSC & TSPSC PYQ Practice with AI',
    description: 'Practice official UPSC, APPSC, TSPSC & Police previous year questions with AI explanations, timed mocks, and Pattern Intelligence. Start free trial.',
    ogTitle: 'ParikshaGPT — UPSC & State PSC PYQ Practice with AI',
    ogDescription: 'Official PYQs from UPSC, APPSC, TSPSC, APSLPRB and TSLPRB. AI explanations, timed mocks, attempt history, and Pattern Intelligence. Free trial — no card needed.',
    eyebrow: 'Free paper for every commission · Premium unlocks the full bank',
    ctaLabel: 'Start free trial',
    secondaryHref: '/#pricing',
    secondaryLabel: 'View pricing',
    panelTitle: 'Built for serious PYQ revision',
    panelCopy: 'Use real papers to understand exam patterns, traps, and weak areas instead of practising random questions.',
    points: ['Official previous year papers', 'Timed exam mode', 'Mistake review with explanations'],
  },
  '/pricing': {
    path: '/pricing',
    title: 'Launch pricing for complete PYQ access across live commissions.',
    metaTitle: 'ParikshaGPT Pricing | Premium PYQ Practice Plans',
    description: 'Premium is ₹299 for 6 months or ₹599 for 12 months, paid once with no auto-renewal. Try one free Premium day after your first 10 answers. Verified papers across all commissions with AI explanations.',
    ogTitle: 'ParikshaGPT Pricing — Premium PYQ Practice Plans',
    ogDescription: 'Premium is ₹299 for 6 months or ₹599 for 12 months, paid once. Unlock all verified papers, exam mode, and attempt history. One free Premium day to try it.',
    eyebrow: 'Pay once · no auto-renewal',
    ctaLabel: 'Unlock premium',
    secondaryHref: '/#commissions',
    secondaryLabel: 'See exams',
    panelTitle: 'What premium unlocks',
    panelCopy: 'Premium is designed for aspirants who want complete paper access, saved attempts, and structured revision across commissions.',
    points: ['All live verified papers', 'Practice and exam mode access', '100 bookmarks on free plan, more with premium'],
  },
  '/exams': {
    path: '/exams',
    title: 'Practice verified papers from UPSC, APPSC, TSPSC and police boards.',
    metaTitle: 'ParikshaGPT Exams | UPSC, APPSC & TSPSC PYQ Practice',
    description: 'Browse verified previous year papers across UPSC, APPSC, TSPSC, APSLPRB and TSLPRB. Practice real exam questions with AI explanations and timed mocks.',
    ogTitle: 'ParikshaGPT Exams — UPSC, APPSC, TSPSC & Police PYQ Practice',
    ogDescription: 'Browse the live exam bank across UPSC, APPSC, TSPSC, APSLPRB and TSLPRB — verified papers only, more commissions added carefully.',
    eyebrow: 'Verified exam coverage · More papers added carefully',
    ctaLabel: 'Explore free papers',
    secondaryHref: '/#pricing',
    secondaryLabel: 'View plans',
    panelTitle: 'Exam coverage that stays honest',
    panelCopy: 'Only papers with verified questions and answer keys are promoted as live. Upcoming exams stay clearly marked until the bank is ready.',
    points: ['UPSC Prelims, CDS, CAPF and NDA GS', 'APPSC and TSPSC Group papers', 'APSLPRB and TSLPRB SI papers'],
  },
  '/upsc-pyq': {
    path: '/upsc-pyq',
    title: 'Practice UPSC previous year questions with explanations and pattern tags.',
    metaTitle: 'UPSC Prelims Previous Year Questions with Answers | ParikshaGPT',
    description: 'Practice UPSC Prelims GS previous year questions with answers, AI explanations and topic tags. Take timed mock tests and review every mistake. Start a free trial.',
    ogTitle: 'UPSC PYQ Practice with AI Explanations | ParikshaGPT',
    ogDescription: 'Attempt official UPSC previous year questions in practice or timed exam mode, then review mistakes with explanations and pattern tags.',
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
    metaTitle: 'APPSC Group 1 & 2 Previous Year Question Papers | ParikshaGPT',
    description: 'APPSC Group 1, Group 2 and AEE previous year question papers with answers and AI explanations. Practice topic-wise or take timed mock tests. Start a free trial.',
    ogTitle: 'APPSC Previous Year Question Papers with Answers | ParikshaGPT',
    ogDescription: 'Practice verified APPSC papers with explanations, topic breakdowns, timed mocks and saved attempt history.',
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
    metaTitle: 'TSPSC Group 1 & 2 Previous Year Question Papers | ParikshaGPT',
    description: 'TSPSC (TGPSC) Group 1, Group 2, AEE and DAO previous year question papers with answers, AI explanations and timed mock tests. Start a free trial.',
    ogTitle: 'TSPSC Previous Year Question Papers with Answers | ParikshaGPT',
    ogDescription: 'Use verified TSPSC papers for practice, exam simulation, explanations and weak-area tracking.',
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
    metaTitle: 'Telangana & AP Police SI Previous Year Papers | ParikshaGPT',
    description: 'Telangana (TSLPRB) and AP (APSLPRB) Police SI previous year question papers with answers, AI explanations and timed mock tests. Start a free trial.',
    ogTitle: 'Telangana & AP Police SI Previous Year Question Papers | ParikshaGPT',
    ogDescription: 'Practice APSLPRB and TSLPRB SI previous year questions with explanations, exam mode and score review.',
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
    description: 'Contact ParikshaGPT support for questions regarding your account, premium billing, exam paper coverage, or question verification. We are here to help.',
    ogTitle: 'Contact ParikshaGPT Support',
    ogDescription: 'Get help with account, payment, exam coverage or question-bank issues.',
    eyebrow: 'Support · Questions, billing and paper coverage',
    ctaLabel: 'Sign in for support',
    secondaryHref: 'mailto:support@parikshagpt.in',
    secondaryLabel: 'Email support',
    panelTitle: 'Contact ParikshaGPT',
    panelCopy: 'For payment, login, paper coverage or question-bank issues, write to support@parikshagpt.in with your registered email address.',
    points: ['Payment and subscription support', 'Question-bank issue reporting', 'Exam coverage requests'],
  },
  '/about': {
    path: '/about',
    title: 'About ParikshaGPT — Built for serious civil services and state PSC aspirants.',
    metaTitle: 'About ParikshaGPT | Verification & AI Methodology',
    description: 'Learn how ParikshaGPT verifies official UPSC and State PSC exam papers, creates AI explanations, and maintains rigorous question accuracy standards.',
    ogTitle: 'About ParikshaGPT — Mission & Methodology',
    ogDescription: 'How ParikshaGPT verifies official UPSC and State PSC question papers with AI explanations and Pattern Intelligence.',
    eyebrow: 'About us · Mission, verification standards and AI methodology',
    ctaLabel: 'Start practicing free',
    secondaryHref: '/exams',
    secondaryLabel: 'Explore exams',
    panelTitle: 'Our verification promise',
    panelCopy: 'Every single question is sourced directly from published official booklets and verified against final revised commission keys.',
    points: ['100% official past papers', 'Dual-stage key verification', 'AI for explanations only, never fake MCQs'],
  },
  '/legal': {
    path: '/legal',
    title: 'ParikshaGPT Legal Documentation, Terms & Privacy.',
    metaTitle: 'Privacy Policy & Terms of Service | ParikshaGPT',
    description: 'Review the ParikshaGPT Privacy Policy and Terms of Service. Learn how we safeguard aspirant data, ensure account security, and provide our services.',
    ogTitle: 'ParikshaGPT Legal — Privacy Policy & Terms of Service',
    ogDescription: 'Review the ParikshaGPT Privacy Policy and Terms of Service. Learn how we protect aspirant data and privacy.',
    eyebrow: 'Legal · Privacy policy, terms of service and compliance',
    ctaLabel: 'Read policy',
    secondaryHref: '/contact',
    secondaryLabel: 'Contact support',
    panelTitle: 'Privacy & Terms of Service',
    panelCopy: 'ParikshaGPT complies with applicable data protection requirements. Questions regarding terms or personal data can be directed to support.',
    points: ['Account data protection', 'No sale of personal information', 'Transparent subscription terms'],
  },
  '/study-material': {
    path: '/study-material',
    title: 'Free master revision notes and handbooks for civil services aspirants.',
    metaTitle: 'Free UPSC & PSC Study Material | ParikshaGPT',
    description: 'Download free master revision notes and handbooks for Biology, Physics, Chemistry, and PIB Current Affairs. Structured with exam pins and formulas.',
    ogTitle: 'ParikshaGPT Free Study Material & Master Notes',
    ogDescription: 'Download free master revision notes and handbooks for Biology, Physics, Chemistry, and PIB Current Affairs. Structured with exam pins.',
    eyebrow: 'Free study material · Master revision handbooks',
    ctaLabel: 'Download free notes',
    secondaryHref: '/exams',
    secondaryLabel: 'Explore exams',
    panelTitle: 'Visual handbooks built for fast revision',
    panelCopy: 'Designed for rapid revision before competitive exams. Synthesizes core facts into structured tables, comparative callouts, and memory hooks.',
    points: ['Biology, Physics & Chemistry master notes', 'PIB September monthly revision notes', 'Free downloads for all registered aspirants'],
  },
};
