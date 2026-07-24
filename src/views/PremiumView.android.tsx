import { useState } from 'react';
import { BarChart3, BookOpenCheck, Bookmark, Brain, Check, Crown, CreditCard, ExternalLink, ShieldCheck, Sparkles } from 'lucide-react';
import { Capacitor } from '@capacitor/core';
import { Browser } from '@capacitor/browser';
import { PREMIUM_FEATURES, PREMIUM_OFFER, PREMIUM_PLANS, type PremiumPlanKey } from '../lib/pricing';

const PREMIUM_WEBSITE_URL = 'https://parikshagpt.in/premium';

async function openWebsiteForPayment(plan: PremiumPlanKey) {
  const url = `${PREMIUM_WEBSITE_URL}?plan=${plan}&ref=android-app`;
  await Browser.open({ url, presentationStyle: 'popover' });
}

interface PremiumViewProps {
  isPremium: boolean;
  onUpgrade: (plan?: PremiumPlanKey) => void;
}

const BENEFITS = [
  { icon: BookOpenCheck, title: 'Every official paper', copy: 'Practice all available exams and years.' },
  { icon: Brain, title: 'Explanations included', copy: 'Understand why each answer is correct.' },
  { icon: BarChart3, title: 'See what to improve', copy: 'Track weak subjects, topics and mistakes.' },
  { icon: Bookmark, title: 'Unlimited revision', copy: 'Save questions and revisit past attempts.' },
];

export function PremiumView({ isPremium, onUpgrade }: PremiumViewProps) {
  const isNativeAndroid = Capacitor.isNativePlatform();
  const [selectedPlan, setSelectedPlan] = useState<PremiumPlanKey>('yearly');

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

      <section className="premium-benefit-grid" aria-label="Premium benefits">
        {BENEFITS.map(({ icon: Icon, title, copy }) => (
          <div key={title}>
            <span><Icon size={18} /></span>
            <strong>{title}</strong>
            <p>{copy}</p>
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
                data-recommended={key === 'yearly'}
                data-selected={selectedPlan === key}
                onClick={() => setSelectedPlan(key)}
                style={{
                  all: 'unset',
                  display: 'block',
                  cursor: 'pointer',
                  borderRadius: 'inherit',
                  width: '100%',
                  outline: selectedPlan === key ? '2px solid var(--blue)' : '2px solid transparent',
                  boxSizing: 'border-box',
                }}
              >
                <div className="premium-plan-label-row">
                  <strong>{plan.label}</strong>
                  {key === 'yearly' && <span>Best value</span>}
                </div>
                <div className="premium-clean-price">
                  <del>{plan.originalPrice}</del>
                  <strong style={{ color: selectedPlan === key ? 'var(--blue)' : undefined }}>{plan.price}</strong>
                </div>
                <p>{plan.savings}{key === 'yearly' ? ' · ₹75/month' : ''}</p>
              </button>
            ))}
          </div>

          <div className="premium-includes">
            <h3>Everything included</h3>
            <div>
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
          <div className="premium-payment-note">
            <ShieldCheck size={14} /> {isNativeAndroid ? 'Secure Razorpay payment at parikshagpt.in' : 'Secure payment through Razorpay'}
          </div>
        </section>
      )}
    </main>
  );
}
