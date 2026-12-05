import { useState } from 'react';
import {
  BarChart3, BookOpenCheck, Bookmark, Brain, Check, CreditCard, ExternalLink, Mail, ShieldCheck, X,
} from 'lucide-react';
import { Capacitor } from '@capacitor/core';
import { PREMIUM_FEATURES, PREMIUM_OFFER, PREMIUM_PLANS, type PremiumPlanKey } from '../../lib/pricing';
import type { CatalogSummary } from '../../types';
import { Chiluka } from '../../components/mascot/Chiluka';
import '../../styles/play/bank.css';
import '../../styles/play/premium.css';

const PREMIUM_WEBSITE_URL = 'https://parikshagpt.in/premium';
const SUPPORT_EMAIL = 'support@parikshagpt.in';

export interface PremiumPageProps {
  isPremium: boolean;
  onUpgrade: (plan?: PremiumPlanKey) => void;
  catalogSummary?: CatalogSummary | null;
}

const BENEFITS = [
  { icon: BookOpenCheck, tone: 'teal', title: 'Every official paper', copy: 'All exams and all years we have, not just one free paper.' },
  { icon: Brain, tone: 'violet', title: 'Explanation for every answer', copy: 'See why the right option is right, and why the others are not.' },
  { icon: BarChart3, tone: 'sky', title: 'Know what to fix', copy: 'See your weak subjects and topics, and the mistakes you repeat.' },
  { icon: Bookmark, tone: 'amber', title: 'Save without limits', copy: 'Bookmark any number of questions and look back at past attempts.' },
] as const;

const COMPARE: Array<{ label: string; free: boolean | string; premium: boolean | string }> = [
  { label: 'Papers you can practise', free: '1 per exam board', premium: 'All papers' },
  { label: 'Practice mode and mock test mode', free: 'Free paper only', premium: true },
  { label: 'Saved questions', free: 'Up to 100', premium: 'No limit' },
  { label: 'Past attempts and mistake review', free: 'Free paper only', premium: 'All papers' },
  { label: 'Detailed weak-area insights', free: false, premium: true },
  { label: 'Ask Pariksha AI', free: false, premium: true },
];

const PLAN_KEYS: PremiumPlanKey[] = ['yearly', 'half_yearly'];

async function openWebsiteForPayment(plan: PremiumPlanKey) {
  const { Browser } = await import('@capacitor/browser');
  await Browser.open({ url: `${PREMIUM_WEBSITE_URL}?plan=${plan}&ref=android-app`, presentationStyle: 'popover' });
}

function Cell({ value }: { value: boolean | string }) {
  if (value === true) return <span className="pr-yes" aria-label="Included"><Check size={15} /></span>;
  if (value === false) return <span className="pr-no" aria-label="Not included"><X size={14} /></span>;
  return <span className="pr-cell-text">{value}</span>;
}

export function PremiumPage({ isPremium, onUpgrade, catalogSummary }: PremiumPageProps) {
  const isNativeApp = Capacitor.isNativePlatform();
  const [selected, setSelected] = useState<PremiumPlanKey>('yearly');
  const totalQuestions = catalogSummary?.total_questions ?? 0;
  const plan = PREMIUM_PLANS[selected];

  const pay = () => {
    // The Android app sends students to the website to pay; on the web, Razorpay opens in place.
    if (isNativeApp) void openWebsiteForPayment(selected);
    else onUpgrade(selected);
  };

  if (isPremium) {
    return (
      <main className="qb pr">
        <section className="pr-active ph-rise" style={{ ['--i' as string]: 0 }}>
          <Chiluka mood="cheer" size={110} />
          <div>
            <span className="qb-kicker">Premium</span>
            <h1>Premium is active</h1>
            <p>Every paper and every Premium feature is unlocked on this account.</p>
            <ul className="pr-checklist">
              {totalQuestions > 0 && <li><Check size={15} /> {totalQuestions.toLocaleString('en-IN')}+ questions from official papers</li>}
              {PREMIUM_FEATURES.map((f) => <li key={f}><Check size={15} /> {f}</li>)}
            </ul>
            <a className="pr-help" href={`mailto:${SUPPORT_EMAIL}`}><Mail size={14} /> Payment question? {SUPPORT_EMAIL}</a>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="qb pr">
      <section className="pr-hero ph-rise" style={{ ['--i' as string]: 0 }}>
        <div className="pr-hero-copy">
          <span className="pr-offer"><b>{PREMIUM_OFFER.discount}</b> {PREMIUM_OFFER.label}</span>
          <h1>Practise every paper, with no limits</h1>
          <p>
            {totalQuestions > 0
              ? `Unlock all ${totalQuestions.toLocaleString('en-IN')}+ questions from official papers, with an explanation for each one.`
              : 'Unlock every official paper, with an explanation for each question.'}
          </p>
        </div>
        <Chiluka mood="wave" size={104} className="pr-mascot" />
      </section>

      <div className="pr-layout">
        <section className="pr-buy ph-rise" style={{ ['--i' as string]: 1 }} aria-labelledby="pr-buy-title">
          <h2 id="pr-buy-title">Choose your plan</h2>
          <p className="pr-buy-sub">You pay once. It does not renew on its own.</p>

          <div className="pr-plans" role="radiogroup" aria-label="Plan">
            {PLAN_KEYS.map((key) => {
              const p = PREMIUM_PLANS[key];
              const on = selected === key;
              const months = key === 'yearly' ? 12 : 6;
              return (
                <button
                  key={key}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  className="pr-plan"
                  data-on={on || undefined}
                  onClick={() => setSelected(key)}
                >
                  {key === 'yearly' && <span className="pr-ribbon">Best value</span>}
                  <span className="pr-radio" aria-hidden="true">{on && <Check size={13} />}</span>
                  <span className="pr-plan-copy">
                    <b>{p.label}</b>
                    <small>{months} months of full access · {p.savings}</small>
                  </span>
                  <span className="pr-plan-price">
                    <del>{p.originalPrice}</del>
                    <b>{p.price}</b>
                  </span>
                </button>
              );
            })}
          </div>

          <button type="button" className="qb-btn pr-cta" onClick={pay}>
            {isNativeApp ? <ExternalLink size={18} /> : <CreditCard size={18} />}
            {isNativeApp ? `Pay ${plan.price} on our website` : `Pay ${plan.price} for ${plan.label.toLowerCase()}`}
          </button>
          <ul className="pr-trust">
            <li><ShieldCheck size={14} /> {isNativeApp ? 'Secure payment at parikshagpt.in' : 'Secure payment by Razorpay'}</li>
            <li><Check size={14} /> No automatic renewal</li>
          </ul>
          <a className="pr-help" href={`mailto:${SUPPORT_EMAIL}`}><Mail size={14} /> Payment problem? Email {SUPPORT_EMAIL}</a>
        </section>

        <div className="pr-side">
          <section className="pr-compare ph-rise" style={{ ['--i' as string]: 2 }} aria-labelledby="pr-compare-title">
            <h2 id="pr-compare-title">Free and Premium side by side</h2>
            <div className="pr-table" role="table">
              <div className="pr-tr pr-th" role="row">
                <span role="columnheader">What you get</span>
                <span role="columnheader">Free</span>
                <span role="columnheader" data-premium>Premium</span>
              </div>
              {COMPARE.map((row) => (
                <div className="pr-tr" role="row" key={row.label}>
                  <span role="rowheader">{row.label}</span>
                  <span role="cell"><Cell value={row.free} /></span>
                  <span role="cell" data-premium><Cell value={row.premium} /></span>
                </div>
              ))}
            </div>
          </section>

          <ul className="pr-benefits">
            {BENEFITS.map(({ icon: Icon, tone, title, copy }, i) => (
              <li key={title} className="ph-rise" data-tone={tone} style={{ ['--i' as string]: 3 + i }}>
                <span><Icon size={19} /></span>
                <b>{title}</b>
                <p>{copy}</p>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </main>
  );
}
