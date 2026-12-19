import { useEffect, useState } from 'react';
import { Bell, BellRing } from 'lucide-react';
import { enableReminders, getPushPrefs, getReminderState, notificationsOn, type ReminderState } from '../../lib/push';
import { phCapture } from '../../lib/posthog';

/* "Remind me": turns on this browser's notifications, which the server uses for the
   day-before and 30-minutes-before test reminders and for "results out". Hidden where
   notifications can't work (some phones and the Android app's web view). */

export function ReminderButton({ place, compact = false }: { place: string; compact?: boolean }) {
  const [state, setState] = useState<ReminderState | 'loading'>('loading');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        let next = await getReminderState();
        if (next === 'on' && !notificationsOn(await getPushPrefs())) next = 'off';
        if (!cancelled) setState(next);
      } catch {
        if (!cancelled) setState('unsupported');
      }
    })();
    return () => { cancelled = true; };
  }, []);

  if (state === 'loading' || state === 'unsupported') return null;

  if (state === 'on') {
    return (
      <p className="ts-remind-on" role="status">
        <BellRing size={16} aria-hidden="true" /> Reminders are on: a day before and 30 minutes before.
      </p>
    );
  }
  if (state === 'denied') {
    return (
      <p className="ts-note">
        Notifications are blocked for this site. Allow them in your browser settings to get test reminders.
      </p>
    );
  }

  const turnOn = async () => {
    setBusy(true);
    setError('');
    try {
      const next = await enableReminders(null);
      setState(next);
      phCapture('test_series_reminder_enabled', { place, result: next });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not turn on reminders.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button type="button" className={`ts-btn ts-btn-ghost${compact ? ' ts-btn-small' : ''}`} onClick={() => void turnOn()} disabled={busy}>
        <Bell size={16} aria-hidden="true" /> {busy ? 'Turning on…' : 'Remind me before the test'}
      </button>
      {error && <p className="ts-form-error" role="alert">{error}</p>}
    </>
  );
}
