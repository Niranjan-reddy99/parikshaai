import { useEffect, useState } from 'react';
import { Bell, X } from 'lucide-react';
import { API_BASE, apiFetch } from '../lib/api';
import { isPushConfigured, requestPushToken } from '../lib/firebaseMessaging';

// Shows once per calendar day for a signed-in user who hasn't decided yet
// (Notification.permission === 'default') — same cooldown pattern as the
// other once/day prompts in this app (PWAInstallBanner, LaunchOfferPopup).
// Once a user grants or blocks the OS permission, the browser itself
// remembers that forever and this component simply won't render again
// (permission is no longer 'default'), so there's no separate "denied"
// state to track here.
const LAST_SHOWN_KEY = 'push_permission_prompt_last_shown_date';
const SHOW_DELAY_MS = 2500;

function localDateStr(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function NotificationPermissionPrompt() {
  const [visible, setVisible] = useState(false);
  const [requesting, setRequesting] = useState(false);

  useEffect(() => {
    if (!isPushConfigured) return;
    if (typeof Notification === 'undefined') return;
    if (Notification.permission !== 'default') return;

    const today = localDateStr();
    if (localStorage.getItem(LAST_SHOWN_KEY) === today) return;

    const timer = setTimeout(() => {
      setVisible(true);
      localStorage.setItem(LAST_SHOWN_KEY, today);
    }, SHOW_DELAY_MS);
    return () => clearTimeout(timer);
  }, []);

  if (!visible) return null;

  const handleEnable = async () => {
    setRequesting(true);
    try {
      const token = await requestPushToken();
      if (token) {
        await apiFetch(`${API_BASE}/notifications/register-token`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token, platform: 'web' }),
        });
      }
    } catch (err) {
      console.error('Push registration failed:', err);
    } finally {
      setRequesting(false);
      setVisible(false);
    }
  };

  return (
    <div className="push-permission-prompt" role="dialog" aria-label="Enable notifications">
      <button type="button" className="push-permission-close" onClick={() => setVisible(false)} aria-label="Dismiss">
        <X size={14} />
      </button>
      <div className="push-permission-icon">
        <Bell size={18} />
      </div>
      <div className="push-permission-text">
        <strong>Turn on notifications</strong>
        <span>Get notified about new papers and your practice streak</span>
      </div>
      <button type="button" className="push-permission-btn" onClick={() => void handleEnable()} disabled={requesting}>
        {requesting ? 'Enabling…' : 'Enable'}
      </button>
    </div>
  );
}
