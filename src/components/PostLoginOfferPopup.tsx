import { useEffect, useState } from 'react';
import { Check, Gift, X } from 'lucide-react';
import { phCapture } from '../lib/posthog';
import { freeDayEndLabel } from '../lib/freeDay';
import { FREE_DAY, PREMIUM_PLANS } from '../lib/pricing';
import { FreeDayPhoneStep, freeDayCanStart, freeDayStatusText, useFreeDay } from './premium/FreeDayOffer';
import { Chiluka } from './mascot/Chiluka';
import { Spinner } from './ui/Spinner';
import '../styles/play/bank.css';
import '../styles/play/free-day.css';

/* A small card on the home screen for free students who have practised enough to see
   the value. It offers the free Premium day while the account still has it, and
   otherwise the plans with their real prices. No "% off", no countdowns.
   Class prefix: plo- (free-day.css).

   Shows at most once every SHOW_EVERY_DAYS days, stamped when shown, not when closed. */
const LAST_SHOWN_KEY = 'post_login_offer_last_shown_date';
const SHOW_DELAY_MS = 900;
const SHOW_EVERY_DAYS = 3;

function daysSince(dateStr: string | null): number {
  if (!dateStr) return Infinity;
  const then = new Date(`${dateStr}T00:00:00`);
  const now = new Date(`${localDateStr()}T00:00:00`);
  const diff = Math.round((now.getTime() - then.getTime()) / 86_400_000);
  return Number.isFinite(diff) ? diff : Infinity;
}

function localDateStr(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const POINTS = [
  'Every official paper for your exam, all years',
  'Practice Mode and timed Exam Mode',
  'An explanation for every question',
];

interface PostLoginOfferPopupProps {
  isPremium: boolean;
  enabled: boolean;
  onOpenPremium: () => void;
}

export function PostLoginOfferPopup({ isPremium, enabled, onOpenPremium }: PostLoginOfferPopupProps) {
  const [visible, setVisible] = useState(false);
  const freeDay = useFreeDay('offer', undefined, visible);
  const offerFreeDay = freeDay.visible;

  useEffect(() => {
    if (isPremium || !enabled) return;
    let lastShown: string | null = null;
    try { lastShown = localStorage.getItem(LAST_SHOWN_KEY); } catch { /* storage blocked */ }
    if (daysSince(lastShown) < SHOW_EVERY_DAYS) return;

    const timer = setTimeout(() => {
      setVisible(true);
      try { localStorage.setItem(LAST_SHOWN_KEY, localDateStr()); } catch { /* storage blocked */ }
    }, SHOW_DELAY_MS);

    return () => clearTimeout(timer);
  }, [isPremium, enabled]);

  useEffect(() => {
    if (!visible) return;
    phCapture('home_offer_shown', { free_day: offerFreeDay });
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setVisible(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // Record "shown" once per opening, with what it offered at that moment.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  if (!visible) return null;

  const close = () => setVisible(false);
  const openPlans = () => {
    phCapture('home_offer_plans_clicked', { free_day: offerFreeDay });
    setVisible(false);
    onOpenPremium();
  };

  const { phase } = freeDay;
  const status = freeDayStatusText(phase);

  return (
    <div className="plo-backdrop" onClick={close}>
      <div
        className="plo-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="plo-title"
        onClick={(e) => e.stopPropagation()}
      >
        <button type="button" className="plo-close" onClick={close} aria-label="Close">
          <X size={17} />
        </button>

        {phase.kind === 'started' ? (
          <>
            <div className="plo-head">
              <Chiluka mood="cheer" size={68} />
              <div>
                <span className="plo-kicker">Free Premium day</span>
                <h2 id="plo-title">Premium is on</h2>
              </div>
            </div>
            <p>Every paper, mock test and explanation is open until {freeDayEndLabel(phase.endsAt)}. No payment was taken.</p>
            <button type="button" className="qb-btn plo-cta" onClick={close}>Start practising</button>
          </>
        ) : offerFreeDay ? (
          <>
            <div className="plo-head">
              <Chiluka mood="wave" size={68} />
              <div>
                <span className="plo-kicker">Free for 1 day</span>
                <h2 id="plo-title">Try Premium free for a day</h2>
              </div>
            </div>
            <p>
              Open every paper, mock test and explanation for {FREE_DAY.hours} hours. No payment needed.
              Once per account and phone number.
            </p>
            <ul className="plo-list">
              {POINTS.map((text) => (
                <li key={text}><span aria-hidden="true"><Check size={12} strokeWidth={3} /></span>{text}</li>
              ))}
            </ul>
            {status && <p className="fd-status" data-tone="warn" role="status">{status}</p>}
            <FreeDayPhoneStep controls={freeDay} />
            {freeDayCanStart(phase) && (
              <button
                type="button"
                className="qb-btn plo-cta"
                data-tone="violet"
                disabled={phase.kind === 'loading'}
                onClick={() => void freeDay.start()}
              >
                {phase.kind === 'loading' ? <><Spinner size={16} /> Checking…</> : <><Gift size={18} aria-hidden="true" /> Start my free day</>}
              </button>
            )}
            <div className="plo-links">
              <button type="button" className="plo-link" onClick={openPlans}>See Premium plans</button>
              <button type="button" className="plo-link" onClick={close}>Not now</button>
            </div>
          </>
        ) : (
          <>
            <div className="plo-head">
              <Chiluka mood="wave" size={68} />
              <div>
                <span className="plo-kicker" data-tone="teal">Premium</span>
                <h2 id="plo-title">Practise every paper for your exam</h2>
              </div>
            </div>
            <ul className="plo-list">
              {POINTS.map((text) => (
                <li key={text}><span aria-hidden="true"><Check size={12} strokeWidth={3} /></span>{text}</li>
              ))}
            </ul>
            <p className="plo-price">
              <b>{PREMIUM_PLANS.half_yearly.price}</b> for 6 months or <b>{PREMIUM_PLANS.yearly.price}</b> for 12 months.
              {' '}You pay once. It never renews on its own.
            </p>
            <button type="button" className="qb-btn plo-cta" onClick={openPlans}>See Premium plans</button>
            <div className="plo-links">
              <span />
              <button type="button" className="plo-link" onClick={close}>Not now</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
