import { useEffect, useRef, useState } from 'react';
import { BellRing, X } from 'lucide-react';
import { phCapture } from '../../lib/posthog';
import {
  caNotifyDismissed,
  dismissCaNotify,
  enableReminders,
  getReminderState,
  type ReminderState,
} from '../../lib/push';
import '../../styles/play/ca-notify.css';

/** Tells the other copy of the card (page and reader) that notifications are on. */
const ON_EVENT = 'pg:notify-on';

type Lang = 'en' | 'te';

const TEXT = {
  en: {
    title: "Get today's current affairs at 6 PM",
    sub: 'One notification a day on this phone or laptop.',
    turnOn: 'Turn on',
    turningOn: 'Turning on…',
    done: "Done. Today's current affairs will reach you at 6 PM.",
    blocked: 'Notifications are blocked for parikshagpt.in. Allow them in your browser settings to get them.',
    askAgain: 'Allow notifications when your browser asks, so we can send them.',
    failed: 'Could not turn on notifications. Please try again.',
    notNow: 'Not now',
  },
  te: {
    title: 'రోజూ సాయంత్రం 6 గంటలకు కరెంట్ అఫైర్స్ పొందండి',
    sub: 'ఈ ఫోన్ లేదా ల్యాప్‌టాప్‌కు రోజుకు ఒకే నోటిఫికేషన్.',
    turnOn: 'ఆన్ చేయండి',
    turningOn: 'ఆన్ అవుతోంది…',
    done: 'సరే! రోజూ సాయంత్రం 6 గంటలకు కరెంట్ అఫైర్స్ మీకు వస్తాయి.',
    blocked: 'parikshagpt.in కు నోటిఫికేషన్లు ఆపివేయబడ్డాయి. బ్రౌజర్ సెట్టింగ్స్‌లో అనుమతించండి.',
    askAgain: 'బ్రౌజర్ అడిగినప్పుడు నోటిఫికేషన్లను అనుమతించండి.',
    failed: 'నోటిఫికేషన్లు ఆన్ కాలేదు. మళ్లీ ప్రయత్నించండి.',
    notNow: 'ఇప్పుడు కాదు',
  },
} as const;

/**
 * "Get today's current affairs at 6 PM" card for signed-in students on the
 * current affairs page and at the end of the phone swipe reader. Shown only where
 * the browser can show notifications, they are not on yet, not blocked, and the
 * card was not closed in the last two weeks.
 */
export function CaNotify({
  commission,
  lang,
  place,
}: {
  commission: string | null;
  lang: Lang;
  /** Where it sits: the story list ('page') or the reader's last slide ('reader'). */
  place: 'page' | 'reader';
}) {
  const t = TEXT[lang];
  const [state, setState] = useState<ReminderState | 'loading'>('loading');
  const [hidden, setHidden] = useState(caNotifyDismissed);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [justOn, setJustOn] = useState(false);
  const shownLogged = useRef(false);

  useEffect(() => {
    let cancelled = false;
    void getReminderState()
      .then((s) => {
        if (cancelled) return;
        setState(s);
        if (s === 'off' && !caNotifyDismissed() && !shownLogged.current) {
          shownLogged.current = true;
          phCapture('reminder_prompt_shown', { commission, from: `current_affairs_${place}` });
        }
      })
      .catch(() => { if (!cancelled) setState('unsupported'); });
    const onElsewhere = () => setState('on');
    window.addEventListener(ON_EVENT, onElsewhere);
    return () => {
      cancelled = true;
      window.removeEventListener(ON_EVENT, onElsewhere);
    };
  }, [commission, place]);

  if (justOn) {
    return (
      <div className={`ca-notify is-on ca-notify-${place}`} data-lang={lang} role="status">
        <span className="ca-notify-ico" aria-hidden><BellRing size={18} /></span>
        <p className="ca-notify-copy"><strong>{t.done}</strong></p>
      </div>
    );
  }
  if (hidden || (state !== 'off' && !(state === 'denied' && error))) return null;

  const turnOn = async () => {
    setBusy(true);
    setError('');
    phCapture('reminder_enable_clicked', { commission, from: `current_affairs_${place}` });
    try {
      const result = await enableReminders(commission);
      if (result === 'on') {
        setJustOn(true);
        window.dispatchEvent(new Event(ON_EVENT));
        phCapture('reminder_enabled', { commission, from: `current_affairs_${place}` });
      } else if (result === 'denied') {
        setError(t.blocked);
        setState('denied');
        phCapture('reminder_permission_denied', { commission, from: `current_affairs_${place}` });
      } else {
        setError(t.askAgain);
      }
    } catch (e) {
      setError(lang === 'en' && e instanceof Error ? e.message : t.failed);
    } finally {
      setBusy(false);
    }
  };

  const close = () => {
    dismissCaNotify();
    setHidden(true);
    phCapture('reminder_prompt_dismissed', { commission, from: `current_affairs_${place}` });
  };

  return (
    <div className={`ca-notify ca-notify-${place}`} data-lang={lang}>
      <span className="ca-notify-ico" aria-hidden><BellRing size={18} /></span>
      <div className="ca-notify-copy">
        <strong>{t.title}</strong>
        <small>{t.sub}</small>
        {error ? <small className="ca-notify-error" role="alert">{error}</small> : null}
      </div>
      {state === 'off' ? (
        <button type="button" className="ca-notify-btn" onClick={turnOn} disabled={busy}>
          {busy ? t.turningOn : t.turnOn}
        </button>
      ) : null}
      <button type="button" className="ca-notify-close" onClick={close} aria-label={t.notNow}>
        <X size={16} aria-hidden />
      </button>
    </div>
  );
}
