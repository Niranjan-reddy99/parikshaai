import { useEffect, useRef, useState } from 'react';
import {
  BarChart3, BookOpenCheck, Bookmark, Brain, Check, ChevronDown, Clock, CreditCard, ExternalLink, Mail, ShieldCheck, X,
} from 'lucide-react';
import { phCapture } from '../../lib/posthog';
import { Capacitor } from '@capacitor/core';
import { FREE_DAY, PAYMENT_HELP_EMAIL, PREMIUM_FEATURES, PREMIUM_OFFER, PREMIUM_PLANS, type PremiumPlanKey } from '../../lib/pricing';
import { freeDayEndLabel } from '../../lib/freeDay';
import { useOptionalAuth } from '../../contexts/AuthContext';
import { FreeDayOffer } from '../../components/premium/FreeDayOffer';
import { PayTrust } from '../../components/premium/PayTrust';
import type { CatalogSummary } from '../../types';
import { Chiluka } from '../../components/mascot/Chiluka';
import '../../styles/play/bank.css';
import '../../styles/play/premium.css';
import '../../styles/play/free-day.css';

const PREMIUM_WEBSITE_URL = 'https://parikshagpt.in/premium';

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

/* Answers to what stops students from paying. Keep every line true. */
const FAQ: Array<{ q: string; a: string }> = [
  { q: 'Is this a subscription?', a: 'No. You pay once for 6 or 12 months. It does not renew, and we never charge you again on our own.' },
  { q: 'Can I try before I pay?', a: `Yes. One full paper per exam board is always free, in Practice Mode and Exam Mode. After your first ${FREE_DAY.minAnswers} answers you can also turn on one free Premium day: every paper for ${FREE_DAY.hours} hours, with no payment. You check your mobile number with a one-time SMS code first; each account and each number gets one free day.` },
  { q: 'Which exams are covered?', a: 'Official papers from UPSC, APPSC, TGPSC/TSPSC, APSLPRB and TSLPRB. New papers are added while your plan is active, at no extra cost.' },
  { q: 'How can I pay?', a: 'Through Razorpay: UPI apps, debit and credit cards, and net banking.' },
  { q: 'I paid but Premium is not on. What now?', a: `Please do not pay again. Email ${PAYMENT_HELP_EMAIL} with your payment ID and we will switch it on.` },
];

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
  // On the free Premium day everything is open, but the plans stay here so the
  // student can pay to keep Premium.
  const freeDayEndsAt = useOptionalAuth()?.freeDayEndsAt ?? null;
  const onFreeDay = isPremium && Boolean(freeDayEndsAt);
  const [selected, setSelected] = useState<PremiumPlanKey>('yearly');
  const totalQuestions = catalogSummary?.total_questions ?? 0;
  const plan = PREMIUM_PLANS[selected];
  const viewedRef = useRef(false);

  useEffect(() => {
    if ((isPremium && !onFreeDay) || viewedRef.current) return;
    viewedRef.current = true;
    phCapture('paywall_viewed', { surface: 'page', native: isNativeApp, free_day: onFreeDay });
  }, [isPremium, onFreeDay, isNativeApp]);

  const pay = () => {
    phCapture('paywall_plan_chosen', { surface: 'page', plan: selected });
    // The Android app sends students to the website to pay; on the web, Razorpay opens in place.
    if (isNativeApp) void openWebsiteForPayment(selected);
    else onUpgrade(selected);
  };

  if (isPremium && !onFreeDay) {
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
            <a className="pr-help" href={`mailto:${PAYMENT_HELP_EMAIL}`}><Mail size={14} /> Payment question? {PAYMENT_HELP_EMAIL}</a>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="qb pr">
      <section className="pr-hero ph-rise" style={{ ['--i' as string]: 0 }}>
        <div className="pr-hero-copy">
          <span className="pr-offer"><b>{PREMIUM_OFFER.label}</b> {PREMIUM_PLANS.half_yearly.price} for 6 months · {PREMIUM_PLANS.yearly.price} for 12</span>
          <h1>{onFreeDay ? 'Keep Premium after your free day' : 'Practise every paper, with no limits'}</h1>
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
          {onFreeDay && freeDayEndsAt && (
            <div className="fdb" role="status">
              <span className="fd-icon" aria-hidden="true"><Clock size={18} /></span>
              <div>
                <b>Your free Premium day ends at {freeDayEndLabel(freeDayEndsAt)}</b>
                <p>Every paper is open until then. To keep it, pick a plan and pay once.</p>
              </div>
            </div>
          )}
          <h2 id="pr-buy-title">Choose your plan</h2>
          <p className="pr-buy-sub">Pick 6 or 12 months. Your free paper stays free either way.</p>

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
                  {key === 'yearly' && <span className="pr-ribbon">Full exam year</span>}
                  <span className="pr-radio" aria-hidden="true">{on && <Check size={13} />}</span>
                  <span className="pr-plan-copy">
                    <b>{p.label}</b>
                    <small>{months} months of full access · <span className="pr-nowrap">{p.perDay}</span></small>
                  </span>
                  <span className="pr-plan-price">
                    <b>{p.price}</b>
                    <small>one time</small>
                  </span>
                </button>
              );
            })}
          </div>

          <PayTrust native={isNativeApp} />
          <button type="button" className="qb-btn pr-cta" onClick={pay}>
            {isNativeApp ? <ExternalLink size={18} /> : <CreditCard size={18} />}
            {isNativeApp ? `Pay ${plan.price} on our website` : `Pay ${plan.price} for ${plan.label.toLowerCase()}`}
          </button>
          <ul className="pr-trust">
            <li><ShieldCheck size={14} /> {isNativeApp ? 'Secure payment at parikshagpt.in' : 'Secure payment by Razorpay'}</li>
          </ul>

          <FreeDayOffer surface="page" />

          <div className="pr-faq" aria-label="Common questions">
            <h3>Before you pay</h3>
            {FAQ.map(({ q, a }) => (
              <details key={q} onToggle={(e) => { if ((e.currentTarget as HTMLDetailsElement).open) phCapture('paywall_faq_opened', { question: q }); }}>
                <summary>{q}<ChevronDown size={16} aria-hidden="true" /></summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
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
