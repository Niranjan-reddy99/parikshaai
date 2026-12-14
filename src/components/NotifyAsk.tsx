import { useEffect, useRef, useState } from 'react';
import { BellRing } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from './ui/dialog';
import { phCapture } from '../lib/posthog';
import { enableReminders, getReminderState } from '../lib/push';
import '../styles/play/notify-ask.css';

/** How often the popup may ask on one browser: at most ASK_MAX times, ASK_GAP_DAYS apart. */
const ASK_KEY = 'pg_notify_ask';
const ASK_MAX = 3;
const ASK_GAP_DAYS = 5;
/** Lets the home page show before the popup appears. */
const SHOW_DELAY_MS = 1200;

interface AskRecord {
  n: number;
  at: number;
}

function readAsks(): AskRecord {
  try {
    const raw = JSON.parse(localStorage.getItem(ASK_KEY) || '{}') as Partial<AskRecord>;
    return { n: Number(raw.n) || 0, at: Number(raw.at) || 0 };
  } catch {
    return { n: 0, at: 0 };
  }
}

/** True when this browser may be asked again (no storage means no asking, so it can't repeat). */
export function mayAsk(now = Date.now()): boolean {
  try {
    localStorage.getItem(ASK_KEY);
  } catch {
    return false;
  }
  const { n, at } = readAsks();
  return n < ASK_MAX && now - at >= ASK_GAP_DAYS * 24 * 3600 * 1000;
}

function recordAsk(now = Date.now()): void {
  try {
    localStorage.setItem(ASK_KEY, JSON.stringify({ n: readAsks().n + 1, at: now }));
  } catch { /* storage blocked */ }
}

/**
 * The home page popup that asks students to turn on notifications (one a day:
 * today's current affairs at 6 PM). Few students open the Profile page, so this
 * is where most of them can say yes. It appears only on browsers that can show
 * notifications and have not turned them on or blocked them, at most three times
 * a few days apart, and never over another popup.
 */
export function NotifyAsk({
  enabled,
  commission,
  onShow,
  onOpenChange,
}: {
  enabled: boolean;
  commission: string | null;
  /** Called once when the popup appears, so other popups can wait for another visit. */
  onShow?: () => void;
  onOpenChange?: (open: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const shown = useRef(false);
  const onShowRef = useRef(onShow);
  onShowRef.current = onShow;
  const onOpenChangeRef = useRef(onOpenChange);
  onOpenChangeRef.current = onOpenChange;

  useEffect(() => {
    if (!enabled || shown.current || !mayAsk()) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void getReminderState().then((state) => {
        if (cancelled || state !== 'off' || shown.current || !mayAsk()) return;
        // Never on top of another popup (onboarding, the plans, a review request).
        if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
        shown.current = true;
        recordAsk();
        setOpen(true);
        onShowRef.current?.();
        onOpenChangeRef.current?.(true);
        phCapture('reminder_prompt_shown', { commission, from: 'home_popup' });
      }).catch(() => { /* no notifications here */ });
    }, SHOW_DELAY_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [enabled, commission]);

  const close = (reason: 'not_now' | 'done') => {
    setOpen(false);
    onOpenChangeRef.current?.(false);
    if (reason === 'not_now') phCapture('reminder_prompt_dismissed', { commission, from: 'home_popup' });
  };

  const turnOn = async () => {
    setBusy(true);
    setError('');
    phCapture('reminder_enable_clicked', { commission, from: 'home_popup' });
    try {
      const result = await enableReminders(commission);
      if (result === 'on') {
        phCapture('reminder_enabled', { commission, from: 'home_popup' });
        close('done');
      } else if (result === 'denied') {
        phCapture('reminder_permission_denied', { commission, from: 'home_popup' });
        close('done');
      } else {
        setError('Tap "Allow" when your browser asks, so we can send it.');
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not turn on notifications. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o && !busy) close('not_now'); }}>
      <DialogContent
        className="na-modal block"
        showCloseButton={false}
        onOpenAutoFocus={(event) => {
          // Focus the popup itself: no ring on a button before the student does anything.
          event.preventDefault();
          (event.currentTarget as HTMLElement | null)?.focus();
        }}
      >
        <span className="na-icon" aria-hidden="true"><BellRing size={26} /></span>
        <DialogTitle asChild><h2>Get today's current affairs every evening</h2></DialogTitle>
        <DialogDescription asChild>
          <p>One notification a day at 6 PM: the day's 10 exam-focused stories for APPSC, TGPSC and UPSC, with a quick quiz.</p>
        </DialogDescription>
        <ul className="na-points">
          <li>Free, on this phone or laptop</li>
          <li>Turn it off any time in Profile</li>
        </ul>
        {error ? <p className="na-error" role="alert">{error}</p> : null}
        <div className="na-actions">
          <button type="button" className="na-btn" onClick={turnOn} disabled={busy}>
            {busy ? 'Turning on…' : 'Turn on notifications'}
          </button>
          <button type="button" className="na-btn na-btn-ghost" onClick={() => close('not_now')} disabled={busy}>
            Not now
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
