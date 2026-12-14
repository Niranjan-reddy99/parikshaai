import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Gift } from 'lucide-react';
import { useOptionalAuth } from '../../contexts/AuthContext';
import { phCapture } from '../../lib/posthog';
import { freeDayEndLabel, type FreeDayResult } from '../../lib/freeDay';
import { FREE_DAY } from '../../lib/pricing';
import { Spinner } from '../ui/Spinner';
import '../../styles/play/free-day.css';

/* The free Premium day: 24 hours of Premium, once per account, after 10 answers. The
   server decides (POST /user/trial/start); this only offers it and words its answer.
   Shown in the plan popup, on the Premium page, after Today's 10 and in the home offer.

   Analytics (PostHog, no personal data): free_day_offer_shown, free_day_start_clicked,
   free_day_started, free_day_blocked {code}. */

export type FreeDaySurface = 'popup' | 'page' | 'summary' | 'offer';

export type FreeDayPhase =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'started'; endsAt: string }
  | { kind: 'blocked'; result: Exclude<FreeDayResult, { ok: true }> };

/* Offer state and the start action, shared by the card below and the home offer.
   `onScreen` is false while the offer is mounted but hidden (the home offer before
   it opens), so "shown" is only recorded when a student can see it. */
export function useFreeDay(surface: FreeDaySurface, onStarted?: (endsAt: string) => void, onScreen = true) {
  const auth = useOptionalAuth();
  const [phase, setPhase] = useState<FreeDayPhase>({ kind: 'idle' });
  const offered = Boolean(auth?.user && auth.freeDayAvailable && !auth.isPremium);
  // Keep showing the answer (started, used) after the offer itself goes away.
  const visible = offered || phase.kind === 'started' || phase.kind === 'blocked';

  const shownRef = useRef(false);
  useEffect(() => {
    if (!offered || !onScreen || shownRef.current) return;
    shownRef.current = true;
    phCapture('free_day_offer_shown', { surface });
  }, [offered, onScreen, surface]);

  const start = async () => {
    if (!auth || phase.kind === 'loading') return;
    phCapture('free_day_start_clicked', { surface });
    setPhase({ kind: 'loading' });
    const result = await auth.startFreeDay();
    if (result.ok) {
      phCapture('free_day_started', { surface });
      setPhase({ kind: 'started', endsAt: result.endsAt });
      onStarted?.(result.endsAt);
      return;
    }
    phCapture('free_day_blocked', { surface, code: result.code });
    if (result.code === 'signin') auth.handleLogin();
    setPhase({ kind: 'blocked', result });
  };

  return { visible, phase, start };
}

/* What the student reads after tapping the button, or null while nothing is known. */
export function freeDayStatusText(phase: FreeDayPhase): string | null {
  if (phase.kind === 'started') return `Your free Premium day has started. Premium is on until ${freeDayEndLabel(phase.endsAt)}.`;
  if (phase.kind !== 'blocked') return null;
  const { result } = phase;
  switch (result.code) {
    case 'need_answers': {
      const left = Math.max(1, result.needed - result.answered);
      return `Answer ${left} more ${left === 1 ? 'question' : 'questions'} first, then tap again. Today's 10 counts too.`;
    }
    case 'used':
      return 'The free Premium day was already used on this account.';
    case 'already_premium':
      return 'Premium is already on for this account.';
    case 'signin':
      return 'Please sign in, then tap again.';
    default:
      return 'It could not start just now. Please try again in a minute.';
  }
}

interface FreeDayOfferProps {
  surface: FreeDaySurface;
  /** Called with the end time once the free day has started. */
  onStarted?: (endsAt: string) => void;
}

export function FreeDayOffer({ surface, onStarted }: FreeDayOfferProps) {
  const { visible, phase, start } = useFreeDay(surface, onStarted);
  if (!visible) return null;
  const status = freeDayStatusText(phase);

  if (phase.kind === 'started') {
    return (
      <section className="fd fd-done" aria-live="polite">
        <span className="fd-icon" aria-hidden="true"><CheckCircle2 size={18} /></span>
        <p className="fd-status">{status}</p>
      </section>
    );
  }

  const canStart = !(phase.kind === 'blocked' && (phase.result.code === 'used' || phase.result.code === 'already_premium'));

  return (
    <section className="fd" aria-labelledby={`fd-title-${surface}`}>
      <div className="fd-head">
        <span className="fd-icon" aria-hidden="true"><Gift size={18} /></span>
        <div>
          <b id={`fd-title-${surface}`}>Not sure yet? Try Premium free for 1 day</b>
          <p>
            Every paper, mock test and explanation for {FREE_DAY.hours} hours. No payment needed.
            {' '}Once per account, after your first {FREE_DAY.minAnswers} answers.
          </p>
        </div>
      </div>
      {canStart && (
        <button type="button" className="fd-btn" disabled={phase.kind === 'loading'} onClick={() => void start()}>
          {phase.kind === 'loading' ? <><Spinner size={14} /> Starting…</> : <><Gift size={16} aria-hidden="true" /> Start my free day</>}
        </button>
      )}
      {status && <p className="fd-status" data-tone="warn" role="status">{status}</p>}
    </section>
  );
}
