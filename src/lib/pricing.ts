export type PremiumPlanKey = 'half_yearly' | 'yearly';

/* Prices and promises shown to students. Keep every word true: no struck-through
   "original" price nobody ever paid, no "first N students" or countdown that is not
   real. The plans are a one-time payment through Razorpay; nothing renews. */
export const PREMIUM_OFFER = {
  label: 'Launch price',
  note: 'You pay once. It never renews on its own.',
};

/* Where students write about payments. Shown next to every Pay button. */
export const PAYMENT_HELP_EMAIL = 'parikshagpt@gmail.com';

/* The free Premium day (backend: subscriptions._start_free_day). It unlocks after
   FREE_DAY.minAnswers answered questions and lasts FREE_DAY.hours, once per account. */
export const FREE_DAY = { hours: 24, minAnswers: 10 } as const;

export const PREMIUM_PLANS: Record<
  PremiumPlanKey,
  {
    label: string;
    price: string;
    subtext: string;
    paise: number;
    badge?: string;
    perDay: string;
    cta: string;
  }
> = {
  half_yearly: {
    label: '6 Months',
    price: '₹299',
    subtext: 'for 6 months',
    paise: 29900,
    perDay: 'about ₹1.6 a day',
    cta: 'Get 6-month access',
  },
  yearly: {
    label: '12 Months',
    price: '₹599',
    subtext: 'for 12 months · best value',
    paise: 59900,
    badge: 'Best value',
    perDay: 'about ₹1.6 a day',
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

// Question count is caller-supplied (live catalog data) rather than hardcoded here,
// since a static number goes stale the moment more papers are ingested.
export function getLandingPricingFeatures(totalQuestions: number): string[] {
  return [
    `${totalQuestions.toLocaleString('en-IN')}+ questions from official papers and growing`,
    'Live commissions: UPSC, APPSC, TSPSC, APSLPRB, TSLPRB',
    'Practice Mode and Exam Mode across every premium paper',
    'AI explanation on every question',
    'Pattern intelligence tags for traps, skill, and question frame',
    'Topic-wise accuracy tracking',
    'Timed mock test mode with saved attempt history',
    'New exams and papers added during your subscription',
  ];
}
