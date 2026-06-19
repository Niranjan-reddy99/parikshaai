import { Check, Crown, CreditCard, Lock, Sparkles, X } from 'lucide-react';
import { PREMIUM_FEATURES, PREMIUM_PLANS, type PremiumPlanKey } from '../lib/pricing';

interface PremiumViewProps {
  isPremium: boolean;
  onUpgrade: () => void;
}

const FREE_FEATURES = [
  { label: 'One free paper per commission', included: true },
  { label: 'Practice Mode and Exam Mode on free papers', included: true },
  { label: 'Up to 100 bookmarked questions', included: true },
  { label: 'All papers and years', included: false },
  { label: 'Advanced progress insights', included: false },
  { label: 'Unlimited bookmarks and revision', included: false },
];

function FeatureMark({ included }: { included: boolean }) {
  return (
    <span
      style={{
        width: 22,
        height: 22,
        borderRadius: 7,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
        background: included ? 'var(--green-soft)' : 'var(--bg-alt)',
        color: included ? 'var(--green)' : 'var(--text-tert)',
        border: `1px solid ${included ? 'rgba(15,159,140,0.22)' : 'var(--border)'}`,
      }}
    >
      {included ? <Check size={13} /> : <X size={13} />}
    </span>
  );
}

export function PremiumView({ isPremium, onUpgrade }: PremiumViewProps) {
  return (
    <div className="premium-page">
      <section className="premium-hero">
        <div>
          <div className="premium-eyebrow">
            <Crown size={14} />
            Premium
          </div>
          <h1>{isPremium ? 'Your Premium plan is active' : 'Unlock the full PYQ workspace'}</h1>
          <p>
            Compare the free plan with Premium and upgrade when you are ready to unlock every paper,
            unlimited bookmarks, full attempt history, and deeper progress insights.
          </p>
        </div>
        <div className="premium-status-card">
          <span>{isPremium ? 'Current plan' : 'Recommended'}</span>
          <strong>{isPremium ? 'Premium' : `${PREMIUM_PLANS.yearly.label} Premium`}</strong>
          <p>{isPremium ? 'All student features are unlocked.' : 'Best value for serious exam preparation.'}</p>
        </div>
      </section>

      <div className="premium-plan-grid">
        <section className="premium-plan-card">
          <div className="premium-plan-head">
            <span>Free</span>
            <strong>₹0</strong>
            <p>Good for trying the product and sampling papers.</p>
          </div>

          <div className="premium-feature-list">
            {FREE_FEATURES.map((item) => (
              <div key={item.label}>
                <FeatureMark included={item.included} />
                <span>{item.label}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="premium-plan-card is-featured">
          <div className="premium-plan-head">
            <span>Premium</span>
            <div className="premium-price-options">
              {(Object.entries(PREMIUM_PLANS) as [PremiumPlanKey, typeof PREMIUM_PLANS[PremiumPlanKey]][]).map(([key, plan]) => (
                <div key={key}>
                  {plan.badge && <em>{plan.badge}</em>}
                  <strong>{plan.price}</strong>
                  <p>{plan.subtext}</p>
                </div>
              ))}
            </div>
            <p>Built for daily practice, mock review, and complete paper coverage.</p>
          </div>

          <div className="premium-feature-list">
            {PREMIUM_FEATURES.map((item) => (
              <div key={item}>
                <FeatureMark included />
                <span>{item}</span>
              </div>
            ))}
          </div>

          {isPremium ? (
            <div className="premium-active-note">
              <Check size={16} />
              Premium active on this account
            </div>
          ) : (
            <button className="premium-pay-button" onClick={onUpgrade}>
              <CreditCard size={16} />
              Pay with Razorpay
            </button>
          )}
        </section>
      </div>

      <section className="premium-value-grid">
        {[
          {
            icon: <Lock size={16} />,
            title: 'Unlock every paper',
            copy: 'Move beyond the sample/free papers and practice across all uploaded years.',
          },
          {
            icon: <Sparkles size={16} />,
            title: 'Review smarter',
            copy: 'Use saved attempts and mistake analysis to stop repeating the same errors.',
          },
          {
            icon: <Crown size={16} />,
            title: 'Built for serious prep',
            copy: 'Designed for aspirants who want daily focus, revision loops, and complete coverage.',
          },
        ].map((item) => (
          <div key={item.title}>
            <span>{item.icon}</span>
            <strong>{item.title}</strong>
            <p>{item.copy}</p>
          </div>
        ))}
      </section>
    </div>
  );
}
