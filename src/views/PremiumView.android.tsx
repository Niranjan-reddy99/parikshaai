import { useState } from 'react';
import { BarChart3, BookOpenCheck, Bookmark, Brain, Check, Crown, CreditCard, ExternalLink, ShieldCheck, Sparkles } from 'lucide-react';
import { Capacitor } from '@capacitor/core';
import { Browser } from '@capacitor/browser';
import { PREMIUM_FEATURES, PREMIUM_OFFER, PREMIUM_PLANS, type PremiumPlanKey } from '../lib/pricing';
import type { CatalogSummary } from '../types';

const PREMIUM_WEBSITE_URL = 'https://parikshagpt.in/premium';

async function openWebsiteForPayment(plan: PremiumPlanKey) {
  const url = `${PREMIUM_WEBSITE_URL}?plan=${plan}&ref=android-app`;
  await Browser.open({ url, presentationStyle: 'popover' });
}

interface PremiumViewProps {
  isPremium: boolean;
  onUpgrade: (plan?: PremiumPlanKey) => void;
  catalogSummary?: CatalogSummary | null;
}

const BENEFITS = [
  { icon: BookOpenCheck, title: 'Every official paper', copy: 'Practice all available exams and years.' },
  { icon: Brain, title: 'Explanations included', copy: 'Understand why each answer is correct.' },
  { icon: BarChart3, title: 'See what to improve', copy: 'Track weak subjects, topics and mistakes.' },
  { icon: Bookmark, title: 'Unlimited revision', copy: 'Save questions and revisit past attempts.' },
];

export function PremiumView({ isPremium, onUpgrade, catalogSummary }: PremiumViewProps) {
  const isNativeAndroid = Capacitor.isNativePlatform();
  const [selectedPlan, setSelectedPlan] = useState<PremiumPlanKey>('yearly');
  const totalQuestions = catalogSummary?.total_questions ?? 0;

  const handleCta = () => {
    if (isNativeAndroid) {
      // Go directly to website — no duplicate modal needed on the dedicated Premium page
      void openWebsiteForPayment(selectedPlan);
    } else {
      // Web: open Razorpay inline modal
      onUpgrade(selectedPlan);
    }
  };

  return (
    <main className="premium-clean-shell">
      <header className="premium-clean-header">
        <span><Crown size={14} /> PARIKSHAGPT PREMIUM</span>
        <h1>{isPremium ? 'Premium is active' : 'Prepare without limits'}</h1>
        <p>{isPremium
          ? 'Your account has complete access to all available papers and premium study tools.'
          : 'Unlock the complete PYQ library and turn every practice session into a focused revision plan.'}</p>
        {isPremium && <strong><Check size={15} /> All Premium features unlocked</strong>}
      </header>

      <section className="premium-benefit-list" aria-label="Premium benefits">
        {BENEFITS.map(({ icon: Icon, title, copy }) => (
          <div key={title}>
            <span><Icon size={17} /></span>
            <div>
              <strong>{title}</strong>
              <p>{copy}</p>
            </div>
          </div>
        ))}
      </section>

      {!isPremium && (
        <section className="premium-purchase-card">
          <div className="premium-purchase-head">
            <div>
              <span><Sparkles size={13} /> {PREMIUM_OFFER.label}</span>
              <h2>Choose your access</h2>
              <p>One payment. No automatic renewal.</p>
            </div>
            <strong>{PREMIUM_OFFER.discount}</strong>
          </div>

          <div className="premium-clean-plans">
            {(Object.entries(PREMIUM_PLANS) as [PremiumPlanKey, typeof PREMIUM_PLANS[PremiumPlanKey]][]).map(([key, plan]) => (
              <button
                type="button"
                key={key}
                className="premium-plan-btn"
                data-recommended={key === 'yearly'}
                data-selected={selectedPlan === key}
                onClick={() => setSelectedPlan(key)}
              >
                {key === 'yearly' && <span className="premium-plan-ribbon">Best value</span>}
                <div className="premium-plan-label-row">
                  <strong>{plan.label}</strong>
                </div>
                <div className="premium-clean-price">
                  <del>{plan.originalPrice}</del>
                  <strong>{plan.price}</strong>
                </div>
                <p>{plan.savings}{key === 'yearly' ? ` · ₹${Math.round(plan.paise / 100 / 12)}/month` : ''}</p>
              </button>
            ))}
          </div>

          <div className="premium-includes">
            <h3>Everything included</h3>
            <div>
              {totalQuestions > 0 && (
                <span><Check size={14} /> {totalQuestions.toLocaleString('en-IN')}+ questions from official papers and growing</span>
              )}
              {PREMIUM_FEATURES.map(feature => (
                <span key={feature}><Check size={14} /> {feature}</span>
              ))}
            </div>
          </div>

          <button type="button" className="premium-clean-cta" onClick={handleCta}>
            {isNativeAndroid ? <ExternalLink size={17} /> : <CreditCard size={17} />}
            {isNativeAndroid
              ? `Pay ${PREMIUM_PLANS[selectedPlan].price} on Website (Razorpay)`
              : `Pay ${PREMIUM_PLANS[selectedPlan].price} — ${PREMIUM_PLANS[selectedPlan].label}`}
          </button>
          <div className="premium-trust-row">
            <span><ShieldCheck size={12} /> {isNativeAndroid ? 'Secure payment at parikshagpt.in' : 'Secure Razorpay payment'}</span>
            <span><Check size={12} /> No auto-renewal</span>
          </div>
        </section>
      )}
    </main>
  );
}
