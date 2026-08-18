import { useEffect, useState } from 'react';
import { X, Sparkles, CheckCircle2 } from 'lucide-react';
import { PREMIUM_FEATURES, PREMIUM_OFFER, PREMIUM_PLANS } from '../lib/pricing';

// Shows once on the first visit of each calendar day, same cooldown pattern as
// PWAInstallBanner — stamped when shown, not when dismissed, so there's no
// separate "did they say no" state to track.
const LAST_SHOWN_KEY = 'launch_offer_popup_last_shown_date';
const SHOW_DELAY_MS = 1200;

function localDateStr(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

interface LaunchOfferPopupProps {
  onClaim: () => void;
}

export function LaunchOfferPopup({ onClaim }: LaunchOfferPopupProps) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const today = localDateStr();
    if (localStorage.getItem(LAST_SHOWN_KEY) === today) return;

    const timer = setTimeout(() => {
      setVisible(true);
      localStorage.setItem(LAST_SHOWN_KEY, today);
    }, SHOW_DELAY_MS);

    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!visible) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setVisible(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [visible]);

  if (!visible) return null;

  const handleClaim = () => {
    setVisible(false);
    onClaim();
  };

  return (
    <div
      className="launch-offer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Launch offer"
      onClick={() => setVisible(false)}
    >
      <div className="launch-offer-card" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          className="launch-offer-close"
          onClick={() => setVisible(false)}
          aria-label="Close"
        >
          <X size={16} />
        </button>

        <div className="launch-offer-brand">
          <img src="/pwa-192x192.png?v=original-logo" alt="" width={30} height={30} />
          <span>Pariksha<b>GPT</b></span>
        </div>

        <div className="launch-offer-badge">
          <Sparkles size={13} />
          {PREMIUM_OFFER.label}
        </div>

        <h2 className="launch-offer-headline">
          <span className="launch-offer-discount">{PREMIUM_OFFER.discount}</span> Premium access
        </h2>
        <p className="launch-offer-sub">All commissions. Every paper. One price, while early seats last.</p>

        <div className="launch-offer-plans">
          <div className="launch-offer-plan">
            <div className="launch-offer-plan-top">
              <span>{PREMIUM_PLANS.half_yearly.label}</span>
              <em>{PREMIUM_PLANS.half_yearly.discountLabel}</em>
            </div>
            <div className="launch-offer-plan-price">
              <s>{PREMIUM_PLANS.half_yearly.originalPrice}</s>
              <strong>{PREMIUM_PLANS.half_yearly.price}</strong>
            </div>
          </div>
          <div className="launch-offer-plan launch-offer-plan-best">
            <div className="launch-offer-plan-top">
              <span>{PREMIUM_PLANS.yearly.label}</span>
              <em>{PREMIUM_PLANS.yearly.badge}</em>
            </div>
            <div className="launch-offer-plan-price">
              <s>{PREMIUM_PLANS.yearly.originalPrice}</s>
              <strong>{PREMIUM_PLANS.yearly.price}</strong>
            </div>
          </div>
        </div>

        <ul className="launch-offer-features">
          {PREMIUM_FEATURES.slice(0, 4).map((f) => (
            <li key={f}>
              <CheckCircle2 size={14} />
              <span>{f}</span>
            </li>
          ))}
        </ul>

        <button type="button" className="launch-offer-cta" onClick={handleClaim}>
          Claim {PREMIUM_OFFER.discount} now
        </button>
        <button type="button" className="launch-offer-dismiss" onClick={() => setVisible(false)}>
          Maybe later
        </button>
      </div>
    </div>
  );
}
