import { useEffect, useState } from 'react';
import { X } from 'lucide-react';

// Shows once on the first sign-in of each calendar day, same cooldown pattern as
// PWAInstallBanner / LaunchOfferPopup — stamped when shown, not when dismissed.
const LAST_SHOWN_KEY = 'post_login_offer_last_shown_date';
const SHOW_DELAY_MS = 900;

function localDateStr(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

interface PostLoginOfferPopupProps {
  isPremium: boolean;
  onOpenPremium: () => void;
}

export function PostLoginOfferPopup({ isPremium, onOpenPremium }: PostLoginOfferPopupProps) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (isPremium) return;
    const today = localDateStr();
    if (localStorage.getItem(LAST_SHOWN_KEY) === today) return;

    const timer = setTimeout(() => {
      setVisible(true);
      localStorage.setItem(LAST_SHOWN_KEY, today);
    }, SHOW_DELAY_MS);

    return () => clearTimeout(timer);
  }, [isPremium]);

  useEffect(() => {
    if (!visible) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setVisible(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [visible]);

  if (!visible) return null;

  const handleOpenPremium = () => {
    setVisible(false);
    onOpenPremium();
  };

  return (
    <div
      className="post-login-offer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Launch offer"
      onClick={() => setVisible(false)}
    >
      <div className="post-login-offer-card" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          className="post-login-offer-close"
          onClick={() => setVisible(false)}
          aria-label="Close"
        >
          <X size={16} />
        </button>
        <button
          type="button"
          className="post-login-offer-image-btn"
          onClick={handleOpenPremium}
          aria-label="View Premium plans — 70% off launch offer"
        >
          <picture>
            <source srcSet="/promo/launch-offer.webp" type="image/webp" />
            <img src="/promo/launch-offer.png" alt="ParikshaGPT Premium — 70% off launch offer for the first 100 aspirants" />
          </picture>
        </button>
      </div>
    </div>
  );
}
