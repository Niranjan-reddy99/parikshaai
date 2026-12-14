import { useEffect, useRef, useState } from 'react';
import { Bell, BellRing, X } from 'lucide-react';
import { phCapture } from '../../lib/posthog';
import {
  dismissReminderPrompt,
  enableReminders,
  getReminderState,
  reminderPromptDismissed,
  type ReminderState,
} from '../../lib/push';

/**
 * "Turn on notifications" card on the Today's 10 results screen (one a day:
 * today's current affairs at 6 PM). Shown only where the browser supports push,
 * the student has not turned notifications on, has not blocked them and has not
 * closed the card in the last two weeks.
 */
export function ReminderPrompt({ commission }: { commission: string | null }) {
  const [state, setState] = useState<ReminderState | 'loading'>('loading');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [justEnabled, setJustEnabled] = useState(false);
  const [hidden, setHidden] = useState(reminderPromptDismissed());
  const shownLogged = useRef(false);

  useEffect(() => {
    let cancelled = false;
    void getReminderState().then((s) => {
      if (cancelled) return;
      setState(s);
      if (s === 'off' && !reminderPromptDismissed() && !shownLogged.current) {
        shownLogged.current = true;
        phCapture('reminder_prompt_shown', { commission });
      }
    });
    return () => { cancelled = true; };
  }, [commission]);

  if (justEnabled) {
    return (
      <div className="practice-summary-reminder is-on" role="status">
        <BellRing size={18} aria-hidden="true" />
        <p><strong>Notifications are on.</strong> Today's current affairs will reach you at 6 PM, one notification a day.</p>
      </div>
    );
  }
  if (hidden || state !== 'off') return null;

  const turnOn = async () => {
    setBusy(true);
    setError('');
    phCapture('reminder_enable_clicked', { commission });
    try {
      const result = await enableReminders(commission);
      if (result === 'on') {
        setJustEnabled(true);
        phCapture('reminder_enabled', { commission });
      } else if (result === 'denied') {
        setState('denied');
        phCapture('reminder_permission_denied', { commission });
      } else {
        setError('Allow notifications when your browser asks, so we can send them.');
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not turn on notifications. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const close = () => {
    dismissReminderPrompt();
    setHidden(true);
    phCapture('reminder_prompt_dismissed', { commission });
  };

  return (
    <div className="practice-summary-reminder">
      <Bell size={18} aria-hidden="true" />
      <div className="practice-summary-reminder-body">
        <p><strong>Stay on top every day.</strong> Get one notification a day with today's current affairs at 6 PM, and a heads-up when new papers are added.</p>
        {error && <p className="practice-summary-reminder-error" role="alert">{error}</p>}
        <button type="button" className="practice-summary-reminder-btn" onClick={turnOn} disabled={busy}>
          {busy ? 'Turning on…' : 'Turn on notifications'}
        </button>
      </div>
      <button type="button" className="practice-summary-reminder-close" onClick={close} aria-label="Not now">
        <X size={16} aria-hidden="true" />
      </button>
    </div>
  );
}
