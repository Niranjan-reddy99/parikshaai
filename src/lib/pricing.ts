export type PremiumPlanKey = 'half_yearly' | 'yearly';

export const PREMIUM_PLANS: Record<
  PremiumPlanKey,
  { label: string; price: string; subtext: string; paise: number; badge?: string; cta: string }
> = {
  half_yearly: {
    label: '6 Months',
    price: '₹499',
    subtext: 'for 6 months',
    paise: 49900,
    cta: 'Get 6-month access',
  },
  yearly: {
    label: '1 Year',
    price: '₹899',
    subtext: 'for 1 year · best value',
    paise: 89900,
    badge: 'Best value',
    cta: 'Get 1-year access',
  },
};

export const PREMIUM_FEATURES = [
  'All previous year papers across every commission',
  'Practice Mode and Exam Mode for every paper',
  'Saved attempt history and mistake analysis across all papers',
  'Advanced progress insights and weak-area drilldowns',
  'Unlimited bookmarks and focused revision',
  'AI explanations for every question',
];

export const LANDING_PRICING_FEATURES = [
  '8,940+ questions from official papers and growing',
  'All current commissions: UPSC, APPSC, TSPSC, SSC, APSLPRB, TSLPRB',
  'Practice Mode and Exam Mode across every premium paper',
  'AI explanation on every question',
  'Pattern intelligence tags for traps, skill, and question frame',
  'Topic-wise accuracy tracking',
  'Timed mock test mode with saved attempt history',
  'New exams and papers added during your subscription',
];
