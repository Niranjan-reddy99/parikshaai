export type PremiumPlanKey = 'half_yearly' | 'yearly';

export const PREMIUM_OFFER = {
  label: 'First 100 aspirants launch offer',
  shortLabel: 'First 100 aspirants',
  discount: '70% off',
  note: 'Limited launch pricing for early ParikshaGPT users.',
};

export const PREMIUM_PLANS: Record<
  PremiumPlanKey,
  {
    label: string;
    originalPrice: string;
    price: string;
    subtext: string;
    paise: number;
    badge?: string;
    discountLabel: string;
    savings: string;
    cta: string;
  }
> = {
  half_yearly: {
    label: '6 Months',
    originalPrice: '₹999',
    price: '₹299',
    subtext: 'for 6 months',
    paise: 29900,
    badge: 'Launch offer',
    discountLabel: '70% off',
    savings: 'Save ₹700',
    cta: 'Get 6-month access',
  },
  yearly: {
    label: '12 Months',
    originalPrice: '₹1,799',
    price: '₹499',
    subtext: 'for 12 months · best value',
    paise: 49900,
    badge: 'Best value',
    discountLabel: '72% off',
    savings: 'Save ₹1,300',
    cta: 'Get 1-year access',
  },
};

export const PREMIUM_FEATURES = [
  'All live previous year papers across available commissions',
  'Practice Mode and Exam Mode for every paper',
  'Saved attempt history and mistake analysis across all papers',
  'Advanced progress insights and weak-area drilldowns',
  'Unlimited bookmarks and focused revision',
  'AI explanations for every question',
];

export const LANDING_PRICING_FEATURES = [
  '8,940+ questions from official papers and growing',
  'Live commissions: UPSC, APPSC, TSPSC, APSLPRB, TSLPRB',
  'Practice Mode and Exam Mode across every premium paper',
  'AI explanation on every question',
  'Pattern intelligence tags for traps, skill, and question frame',
  'Topic-wise accuracy tracking',
  'Timed mock test mode with saved attempt history',
  'New exams and papers added during your subscription',
];
