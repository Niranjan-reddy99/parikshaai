import { useEffect, useId, useRef, useState } from 'react';
import { CheckCircle2, Gift, ShieldCheck } from 'lucide-react';
import { useOptionalAuth } from '../../contexts/AuthContext';
import { phCapture } from '../../lib/posthog';
import { freeDayEndLabel, type FreeDayResult } from '../../lib/freeDay';
import {
  maskIndianMobile,
  normalizeIndianMobile,
  phoneCheckProblemOf,
  phoneCheckProblemText,
  sendPhoneCode,
  type PhoneCodeSession,
} from '../../lib/phoneCheck';
import { FREE_DAY } from '../../lib/pricing';
import { Spinner } from '../ui/Spinner';
import '../../styles/play/free-day.css';

/* The free Premium day: 24 hours of Premium, once per account and once per phone
   number, after 10 answers and an SMS check of the student's mobile number. The server
   decides (POST /user/trial/start); this only offers it, runs the SMS check
   (lib/phoneCheck) and words the answers.
   Shown in the plan popup, on the Premium page, after Today's 10 and in the home offer.

   Analytics (PostHog, no personal data, never the number): free_day_offer_shown,
   free_day_start_clicked, free_day_phone_asked, free_day_phone_code_sent,
   free_day_phone_failed {reason}, free_day_started, free_day_blocked {code}. */

export type FreeDaySurface = 'popup' | 'page' | 'summary' | 'offer';

type Refusal = Exclude<FreeDayResult, { ok: true }>;

export type FreeDayPhase =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'phone'; step: 'number' | 'code'; busy: boolean; error: string | null; mobile: string }
  | { kind: 'started'; endsAt: string }
  | { kind: 'blocked'; result: Refusal };

/* Offer state and its actions, shared by the card below and the home offer.
   `onScreen` is false while the offer is mounted but hidden (the home offer before
   it opens), so "shown" is only recorded when a student can see it. */
export function useFreeDay(surface: FreeDaySurface, onStarted?: (endsAt: string) => void, onScreen = true) {
  const auth = useOptionalAuth();
  const [phase, setPhase] = useState<FreeDayPhase>({ kind: 'idle' });
  const offered = Boolean(auth?.user && auth.freeDayAvailable && !auth.isPremium);
  // Keep showing the answer (started, used, the phone step) after the offer itself goes away.
  const visible = offered || phase.kind === 'started' || phase.kind === 'blocked' || phase.kind === 'phone';

  const sessionRef = useRef<PhoneCodeSession | null>(null);
  // A checked number's token, kept only until the server has answered, so a network
  // hiccup can be retried without a second SMS.
  const tokenRef = useRef<string | null>(null);
  useEffect(() => () => sessionRef.current?.cancel(), []);

  const shownRef = useRef(false);
  useEffect(() => {
    if (!offered || !onScreen || shownRef.current) return;
    shownRef.current = true;
    phCapture('free_day_offer_shown', { surface });
  }, [offered, onScreen, surface]);

  const askForPhone = (mobile = '', error: string | null = null) => {
    sessionRef.current?.cancel();
    sessionRef.current = null;
    tokenRef.current = null;
    setPhase({ kind: 'phone', step: 'number', busy: false, error, mobile });
  };

  const finish = async (result: FreeDayResult, mobile: string) => {
    if (result.ok) {
      tokenRef.current = null;
      phCapture('free_day_started', { surface });
      setPhase({ kind: 'started', endsAt: result.endsAt });
      onStarted?.(result.endsAt);
      return;
    }
    phCapture('free_day_blocked', { surface, code: result.code });
    if (result.code === 'need_phone') {
      phCapture('free_day_phone_asked', { surface });
      askForPhone();
      return;
    }
    if (result.code === 'phone_used') {
      askForPhone('', 'This number already had a free Premium day. You can use a different number.');
      return;
    }
    if (result.code === 'phone_check_failed') {
      askForPhone(mobile, 'The phone check did not go through. Please send a new code.');
      return;
    }
    if (result.code === 'error' && tokenRef.current) {
      setPhase({ kind: 'phone', step: 'code', busy: false, mobile, error: 'It could not start just now. Tap "Verify and start" to try again.' });
      return;
    }
    tokenRef.current = null;
    if (result.code === 'signin') auth?.handleLogin();
    setPhase({ kind: 'blocked', result });
  };

  const start = async () => {
    if (!auth || phase.kind === 'loading') return;
    phCapture('free_day_start_clicked', { surface });
    setPhase({ kind: 'loading' });
    await finish(await auth.startFreeDay(), '');
  };

  const sendCode = async (input: string) => {
    if (phase.kind !== 'phone' || phase.busy) return;
    const mobile = normalizeIndianMobile(input);
    if (!mobile) {
      setPhase({ ...phase, mobile: input, error: phoneCheckProblemText('invalid_number') });
      return;
    }
    sessionRef.current?.cancel();
    sessionRef.current = null;
    tokenRef.current = null;
    setPhase({ kind: 'phone', step: 'number', busy: true, error: null, mobile });
    try {
      sessionRef.current = await sendPhoneCode(mobile);
      phCapture('free_day_phone_code_sent', { surface });
      setPhase({ kind: 'phone', step: 'code', busy: false, error: null, mobile });
    } catch (error) {
      const problem = phoneCheckProblemOf(error);
      phCapture('free_day_phone_failed', { surface, reason: problem });
      setPhase({ kind: 'phone', step: 'number', busy: false, error: phoneCheckProblemText(problem), mobile });
    }
  };

  const confirmCode = async (code: string) => {
    if (!auth || phase.kind !== 'phone' || phase.step !== 'code' || phase.busy) return;
    const { mobile } = phase;
    setPhase({ ...phase, busy: true, error: null });
    if (!tokenRef.current) {
      const session = sessionRef.current;
      if (!session) {
        askForPhone(mobile, phoneCheckProblemText('code_expired'));
        return;
      }
      try {
        tokenRef.current = await session.confirm(code);
        sessionRef.current = null;
      } catch (error) {
        const problem = phoneCheckProblemOf(error);
        phCapture('free_day_phone_failed', { surface, reason: problem });
        if (problem === 'code_expired' || problem === 'too_many') {
          askForPhone(mobile, phoneCheckProblemText(problem));
        } else {
          setPhase({ kind: 'phone', step: 'code', busy: false, error: phoneCheckProblemText(problem), mobile });
        }
        return;
      }
    }
    await finish(await auth.startFreeDay(tokenRef.current), mobile);
  };

  const changeNumber = () => askForPhone(phase.kind === 'phone' ? phase.mobile : '');

  return { visible, phase, start, sendCode, confirmCode, changeNumber };
}

export type FreeDayControls = ReturnType<typeof useFreeDay>;

/* What the student reads after tapping the button, or null while nothing is known
   (the phone step shows its own messages). */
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

/* True while the "Start my free day" button makes sense. */
export function freeDayCanStart(phase: FreeDayPhase): boolean {
  if (phase.kind === 'phone' || phase.kind === 'started') return false;
  return !(phase.kind === 'blocked' && (phase.result.code === 'used' || phase.result.code === 'already_premium'));
}

/* The SMS check: mobile number, then the 6-digit code. Render it with key={phase.step}
   (see FreeDayPhase) so each step starts fresh: the number step pre-filled with the
   number that is still usable, the code step empty and focused. */
function PhoneStepFields({ controls }: { controls: FreeDayControls }) {
  const { phase } = controls;
  const id = useId();
  const [number, setNumber] = useState(phase.kind === 'phone' ? phase.mobile : '');
  const [code, setCode] = useState('');
  const codeRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    codeRef.current?.focus();
  }, []);

  if (phase.kind !== 'phone') return null;
  const { busy, error, mobile } = phase;

  if (phase.step === 'number') {
    return (
      <form className="fd-phone" onSubmit={(e) => { e.preventDefault(); void controls.sendCode(number); }}>
        <label className="fd-phone-label" htmlFor={`${id}-mobile`}>Check your mobile number to start</label>
        <div className="fd-phone-row">
          <span className="fd-cc" aria-hidden="true">+91</span>
          <input
            id={`${id}-mobile`}
            className="fd-input"
            type="tel"
            inputMode="numeric"
            autoComplete="tel-national"
            placeholder="10-digit mobile number"
            maxLength={14}
            value={number}
            onChange={(e) => setNumber(e.target.value.replace(/[^\d\s+-]/g, ''))}
            aria-describedby={`${id}-note`}
            aria-invalid={error ? true : undefined}
            disabled={busy}
            required
          />
        </div>
        <p className="fd-note" id={`${id}-note`}>
          <ShieldCheck size={14} aria-hidden="true" />
          <span>Google sends a one-time code by SMS. Each number gets one free day. We keep only a scrambled form of your number, not the number itself, and never message you.</span>
        </p>
        {error && <p className="fd-status" data-tone="warn" role="alert">{error}</p>}
        <button type="submit" className="fd-btn" disabled={busy}>
          {busy ? <><Spinner size={14} /> Sending code…</> : 'Send code'}
        </button>
      </form>
    );
  }

  return (
    <form className="fd-phone" onSubmit={(e) => { e.preventDefault(); void controls.confirmCode(code); }}>
      <label className="fd-phone-label" htmlFor={`${id}-code`}>Enter the 6-digit code sent to {maskIndianMobile(mobile)}</label>
      <input
        ref={codeRef}
        id={`${id}-code`}
        className="fd-input fd-code"
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]*"
        maxLength={6}
        value={code}
        onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
        aria-invalid={error ? true : undefined}
        disabled={busy}
        required
      />
      {error && <p className="fd-status" data-tone="warn" role="alert">{error}</p>}
      <div className="fd-phone-actions">
        <button type="submit" className="fd-btn" disabled={busy || code.length !== 6}>
          {busy ? <><Spinner size={14} /> Checking…</> : 'Verify and start'}
        </button>
        <button type="button" className="fd-link" onClick={controls.changeNumber} disabled={busy}>
          Change number or send again
        </button>
      </div>
    </form>
  );
}

export function FreeDayPhoneStep({ controls }: { controls: FreeDayControls }) {
  const { phase } = controls;
  if (phase.kind !== 'phone') return null;
  return <PhoneStepFields key={phase.step} controls={controls} />;
}

interface FreeDayOfferProps {
  surface: FreeDaySurface;
  /** Called with the end time once the free day has started. */
  onStarted?: (endsAt: string) => void;
}

export function FreeDayOffer({ surface, onStarted }: FreeDayOfferProps) {
  const controls = useFreeDay(surface, onStarted);
  const { visible, phase, start } = controls;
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

  return (
    <section className="fd" aria-labelledby={`fd-title-${surface}`}>
      <div className="fd-head">
        <span className="fd-icon" aria-hidden="true"><Gift size={18} /></span>
        <div>
          <b id={`fd-title-${surface}`}>Not sure yet? Try Premium free for 1 day</b>
          <p>
            Every paper, mock test and explanation for {FREE_DAY.hours} hours. No payment needed.
            {' '}Once per account and phone number, after your first {FREE_DAY.minAnswers} answers.
          </p>
        </div>
      </div>
      <FreeDayPhoneStep controls={controls} />
      {freeDayCanStart(phase) && (
        <button type="button" className="fd-btn" disabled={phase.kind === 'loading'} onClick={() => void start()}>
          {phase.kind === 'loading' ? <><Spinner size={14} /> Checking…</> : <><Gift size={16} aria-hidden="true" /> Start my free day</>}
        </button>
      )}
      {status && <p className="fd-status" data-tone="warn" role="status">{status}</p>}
    </section>
  );
}
