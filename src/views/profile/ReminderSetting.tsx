import { useEffect, useState } from 'react';
import { BellRing } from 'lucide-react';
import { phCapture } from '../../lib/posthog';
import { disableReminders, enableReminders, getReminderState, type ReminderState } from '../../lib/push';

function isIos(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

/** Why the switch cannot be used, in plain words. */
function blockedNote(state: ReminderState): string | null {
  if (state === 'denied') {
    return 'Notifications are blocked for parikshagpt.in. Allow them in your browser\'s site settings, then come back here.';
  }
  if (state === 'unsupported') {
    return isIos()
      ? 'On iPhone, add ParikshaGPT to your Home Screen (Share → Add to Home Screen), open it from there, then turn this on.'
      : 'This app or browser cannot show notifications. Open parikshagpt.in in Chrome to turn reminders on.';
  }
  return null;
}

/** "Daily reminder" on/off switch on the Profile page. */
export function ReminderSetting({ commission }: { commission: string | null }) {
  const [state, setState] = useState<ReminderState | 'loading'>('loading');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    void getReminderState()
      .then((s) => { if (!cancelled) setState(s); })
      .catch(() => { if (!cancelled) setState('unsupported'); });
    return () => { cancelled = true; };
  }, []);

  const on = state === 'on';
  const usable = state === 'on' || state === 'off';

  const toggle = async () => {
    if (!usable || busy) return;
    setBusy(true);
    setError('');
    try {
      if (on) {
        setState(await disableReminders());
        phCapture('reminder_disabled', { commission, from: 'profile' });
      } else {
        phCapture('reminder_enable_clicked', { commission, from: 'profile' });
        const result = await enableReminders(commission);
        setState(result);
        if (result === 'on') phCapture('reminder_enabled', { commission, from: 'profile' });
        else if (result === 'denied') phCapture('reminder_permission_denied', { commission, from: 'profile' });
        else setError('Allow notifications when your browser asks, so we can remind you.');
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const note = state === 'loading' ? null : blockedNote(state);
  const status = state === 'loading' ? 'Checking…' : on ? 'On · 7 PM' : 'Off';

  return (
    <div className="pf-reminder">
      <div className="pf-row" data-static>
        <span className="pf-row-icon"><BellRing size={17} /></span>
        <span className="pf-row-copy">
          <b id="pf-reminder-label">Daily reminder</b>
          <small>One notification at 7 PM on days you haven't finished Today's 10.</small>
        </span>
        <button
          type="button"
          role="switch"
          className="pf-switch"
          aria-checked={on}
          aria-labelledby="pf-reminder-label"
          disabled={!usable || busy}
          onClick={toggle}
        >
          <span className="pf-switch-knob" aria-hidden="true" />
        </button>
      </div>
      <p className="pf-reminder-status" data-on={on || undefined}>{busy ? (on ? 'Turning off…' : 'Turning on…') : status}</p>
      {note && <p className="pf-reminder-note">{note}</p>}
      {error && <p className="pf-reminder-note" data-error role="alert">{error}</p>}
    </div>
  );
}
