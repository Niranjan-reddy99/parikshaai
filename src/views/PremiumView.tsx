import { BarChart3, BookOpenCheck, Bookmark, Brain, Check, Crown, CreditCard, ShieldCheck, Sparkles } from 'lucide-react';
import { Capacitor } from '@capacitor/core';
import { PREMIUM_FEATURES, PREMIUM_OFFER, PREMIUM_PLANS } from '../lib/pricing';

interface PremiumViewProps {
  isPremium: boolean;
  onUpgrade: () => void;
}

const BENEFITS = [
  { icon: BookOpenCheck, title: 'Every official paper', copy: 'Practice all available exams and years.' },
  { icon: Brain, title: 'Explanations included', copy: 'Understand why each answer is correct.' },
  { icon: BarChart3, title: 'See what to improve', copy: 'Track weak subjects, topics and mistakes.' },
  { icon: Bookmark, title: 'Unlimited revision', copy: 'Save questions and revisit past attempts.' },
];

export function PremiumView({ isPremium, onUpgrade }: PremiumViewProps) {
  const isNativeApp = Capacitor.isNativePlatform();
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

      {!isPremium && isNativeApp && (
        <section className="premium-purchase-card" style={{ textAlign: 'center' }}>
          <span style={{ display: 'inline-flex', marginBottom: 12, color: '#0f9f8c' }}><Sparkles size={22} /></span>
          <h2 style={{ margin: '0 0 10px' }}>Premium access</h2>
          <p style={{ maxWidth: 480, margin: '0 auto 12px', lineHeight: 1.7 }}>
            To purchase premium test preparation access, visit the ParikshaGPT website from any browser.
          </p>
          <p style={{ margin: 0, color: 'var(--text-tert)', fontSize: 13 }}>
            Already purchased? Use the same Google account in this app to unlock Premium automatically.
          </p>
        </section>
      )}

      {!isPremium && !isNativeApp && (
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
            {Object.entries(PREMIUM_PLANS).map(([key, plan]) => (
              <div key={key} data-recommended={key === 'yearly'}>
                <div className="premium-plan-label-row">
                  <strong>{plan.label}</strong>
                  {key === 'yearly' && <span>Best value</span>}
                </div>
                <div className="premium-clean-price"><del>{plan.originalPrice}</del><strong>{plan.price}</strong></div>
                <p>{plan.savings}{key === 'yearly' ? ' · ₹75/month' : ''}</p>
              </div>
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

          <button type="button" className="premium-clean-cta" onClick={onUpgrade}>
            <CreditCard size={17} /> Choose plan and pay
          </button>
          <div className="premium-payment-note"><ShieldCheck size={14} /> Secure payment through Razorpay</div>
        </section>
      )}
    </main>
  );
}
