import { useEffect, useState, type ReactNode } from 'react';
import { BellRing } from 'lucide-react';
import { phCapture } from '../../lib/posthog';
import {
  enableReminders,
  getPushPrefs,
  getReminderState,
  notificationsOn,
  NOTIFY_OFF,
  NOTIFY_ON,
  setPushPrefs,
  type ReminderState,
} from '../../lib/push';

function isIos(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

/** Why the switches cannot be used, in plain words. */
function blockedNote(state: ReminderState): string | null {
  if (state === 'denied') {
    return 'Notifications are blocked for parikshagpt.in. Allow them in your browser\'s site settings, then come back here.';
  }
  if (state === 'unsupported') {
    return isIos()
      ? 'On iPhone, add ParikshaGPT to your Home Screen (Share → Add to Home Screen), open it from there, then turn this on.'
      : 'This app or browser cannot show notifications. Open parikshagpt.in in Chrome to turn them on.';
  }
  return null;
}

function SwitchRow({
  id, icon, label, hint, on, disabled, busy, onToggle,
}: {
  id: string;
  icon: ReactNode;
  label: string;
  hint: string;
  on: boolean;
  disabled: boolean;
  busy: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="pf-row" data-static>
      <span className="pf-row-icon">{icon}</span>
      <span className="pf-row-copy">
        <b id={id}>{label}</b>
        <small>{hint}</small>
      </span>
      <button
        type="button"
        role="switch"
        className="pf-switch"
        aria-checked={on}
        aria-labelledby={id}
        aria-busy={busy || undefined}
        disabled={disabled}
        onClick={onToggle}
      >
        <span className="pf-switch-knob" aria-hidden="true" />
      </button>
    </div>
  );
}

/** Profile "Notifications" card: one switch for this browser. When it is on, the
 * student gets one notification a day (today's current affairs at 6 PM) and a
 * note when new papers for their exam are added. */
export function ReminderSetting({ commission }: { commission: string | null }) {
  const [state, setState] = useState<ReminderState | 'loading'>('loading');
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const s = await getReminderState();
        const p = s === 'on' ? await getPushPrefs().catch(() => null) : null;
        if (cancelled) return;
        setOn(notificationsOn(p));
        setState(s === 'on' && !notificationsOn(p) ? 'off' : s);
      } catch {
        if (!cancelled) setState('unsupported');
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const usable = state === 'on' || state === 'off';

  const toggle = async () => {
    if (!usable || busy) return;
    const turningOn = !on;
    setBusy(true);
    setError('');
    try {
      if (state === 'off') {
        // First time on this browser: ask for permission and subscribe.
        phCapture('reminder_enable_clicked', { commission, from: 'profile' });
        const result = await enableReminders(commission, NOTIFY_ON);
        setState(result);
        if (result === 'on') {
          setOn(true);
          phCapture('reminder_enabled', { commission, from: 'profile' });
        } else if (result === 'denied') {
          phCapture('reminder_permission_denied', { commission, from: 'profile' });
        } else {
          setError('Allow notifications when your browser asks, so we can send them.');
        }
        return;
      }
      const saved = await setPushPrefs(turningOn ? NOTIFY_ON : NOTIFY_OFF);
      if (notificationsOn(saved)) {
        setOn(true);
      } else {
        setOn(false);
        setState('off');
      }
      phCapture(turningOn ? 'reminder_enabled' : 'reminder_disabled', { commission, from: 'profile' });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const note = state === 'loading' ? null : blockedNote(state);
  const board = commission ? `${commission} ` : '';

  return (
    <div className="pf-reminder">
      <SwitchRow
        id="pf-reminder-notify"
        icon={<BellRing size={17} />}
        label="Notifications"
        hint={`Today's current affairs every evening at 6 PM, one notification a day. Also a note when new ${board}papers are added.`}
        on={on}
        disabled={!usable || busy}
        busy={busy}
        onToggle={() => void toggle()}
      />
      {state === 'loading' && <p className="pf-reminder-status">Checking…</p>}
      {busy && <p className="pf-reminder-status">Saving…</p>}
      {note && <p className="pf-reminder-note">{note}</p>}
      {error && <p className="pf-reminder-note" data-error role="alert">{error}</p>}
    </div>
  );
}
