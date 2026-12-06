import { useEffect, useState, type ReactNode } from 'react';
import { BellRing, Megaphone } from 'lucide-react';
import { phCapture } from '../../lib/posthog';
import {
  enableReminders,
  getPushPrefs,
  getReminderState,
  setPushPrefs,
  type PushPrefs,
  type ReminderState,
} from '../../lib/push';

type Switch = keyof PushPrefs;

const OFF: PushPrefs = { daily_reminder: false, updates: false };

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
      ? 'On iPhone, add ParikshaGPT to your Home Screen (Share → Add to Home Screen), open it from there, then turn these on.'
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

/** Profile "Notifications" card: Daily reminder and Updates switches for this browser. */
export function ReminderSetting({ commission }: { commission: string | null }) {
  const [state, setState] = useState<ReminderState | 'loading'>('loading');
  const [prefs, setPrefs] = useState<PushPrefs>(OFF);
  const [busy, setBusy] = useState<Switch | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const s = await getReminderState();
        const p = s === 'on' ? await getPushPrefs().catch(() => null) : null;
        if (cancelled) return;
        setPrefs(p ?? OFF);
        setState(s === 'on' && !p ? 'off' : s);
      } catch {
        if (!cancelled) setState('unsupported');
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const usable = state === 'on' || state === 'off';
  const event = (which: Switch) => (which === 'daily_reminder' ? 'reminder' : 'updates');

  const toggle = async (which: Switch) => {
    if (!usable || busy) return;
    const turningOn = !prefs[which];
    const next: PushPrefs = { ...prefs, [which]: turningOn };
    setBusy(which);
    setError('');
    try {
      if (state === 'off') {
        // First switch on this browser: ask for permission and subscribe with only this one on.
        phCapture(`${event(which)}_enable_clicked`, { commission, from: 'profile' });
        const result = await enableReminders(commission, next);
        setState(result);
        if (result === 'on') {
          setPrefs(next);
          phCapture(`${event(which)}_enabled`, { commission, from: 'profile' });
        } else if (result === 'denied') {
          phCapture('reminder_permission_denied', { commission, from: 'profile' });
        } else {
          setError('Allow notifications when your browser asks, so we can send them.');
        }
        return;
      }
      const saved = await setPushPrefs(next);
      if (saved) {
        setPrefs(saved);
      } else {
        setPrefs(OFF);
        setState('off');
      }
      phCapture(`${event(which)}_${turningOn ? 'enabled' : 'disabled'}`, { commission, from: 'profile' });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong. Please try again.');
    } finally {
      setBusy(null);
    }
  };

  const note = state === 'loading' ? null : blockedNote(state);
  const board = commission ? `${commission} ` : '';

  return (
    <div className="pf-reminder">
      <SwitchRow
        id="pf-reminder-daily"
        icon={<BellRing size={17} />}
        label="Daily reminder"
        hint="One notification at 7 PM on days you haven't finished Today's 10."
        on={prefs.daily_reminder}
        disabled={!usable || busy !== null}
        busy={busy === 'daily_reminder'}
        onToggle={() => void toggle('daily_reminder')}
      />
      <SwitchRow
        id="pf-reminder-updates"
        icon={<Megaphone size={17} />}
        label="Updates"
        hint={`When new ${board}papers are added, and important news from ParikshaGPT. Daytime only.`}
        on={prefs.updates}
        disabled={!usable || busy !== null}
        busy={busy === 'updates'}
        onToggle={() => void toggle('updates')}
      />
      {state === 'loading' && <p className="pf-reminder-status">Checking…</p>}
      {busy && <p className="pf-reminder-status">Saving…</p>}
      {note && <p className="pf-reminder-note">{note}</p>}
      {error && <p className="pf-reminder-note" data-error role="alert">{error}</p>}
    </div>
  );
}
