import { API_BASE, apiFetch } from './api';

/**
 * Daily reminder notifications (Web Push). The service worker in
 * public/push-sw.js only shows notifications; it is registered with the narrow
 * scope /reminders/ so it never controls or caches app pages. The backend
 * (backend/routers/reminders.py) sends one reminder at 7 PM IST to students who
 * have not finished Today's 10.
 */
const SW_URL = '/push-sw.js';
const SW_SCOPE = '/reminders/';
const DISMISS_KEY = 'pyq_reminder_prompt_dismissed';

export type ReminderState = 'unsupported' | 'denied' | 'on' | 'off';

export function pushSupported(): boolean {
  return typeof window !== 'undefined'
    && 'serviceWorker' in navigator
    && 'PushManager' in window
    && 'Notification' in window
    && window.isSecureContext;
}

async function existingRegistration(): Promise<ServiceWorkerRegistration | undefined> {
  try {
    return await navigator.serviceWorker.getRegistration(SW_SCOPE);
  } catch {
    return undefined;
  }
}

export async function getReminderState(): Promise<ReminderState> {
  if (!pushSupported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  if (Notification.permission !== 'granted') return 'off';
  const registration = await existingRegistration();
  const subscription = await registration?.pushManager.getSubscription().catch(() => null);
  return subscription ? 'on' : 'off';
}

function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padded = (base64 + '='.repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(padded);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

/**
 * Asks for notification permission and saves this browser's subscription.
 * Must be called from a tap (browsers only show the permission prompt then).
 */
export async function enableReminders(commission: string | null): Promise<ReminderState> {
  if (!pushSupported()) return 'unsupported';
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return permission === 'denied' ? 'denied' : 'off';

  const keyRes = await fetch(`${API_BASE}/reminders/push/key`);
  if (!keyRes.ok) throw new Error('Reminders are not available right now. Please try again later.');
  const { public_key: publicKey } = (await keyRes.json()) as { public_key: string };

  const registration = await navigator.serviceWorker.register(SW_URL, { scope: SW_SCOPE });
  const active = registration.active ?? (await waitForActive(registration));
  if (!active) throw new Error('Could not turn on reminders. Please try again.');

  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    try {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey) as BufferSource,
      });
    } catch {
      throw new Error('Your browser did not allow notifications. Allow them for parikshagpt.in in browser settings, then try again.');
    }
  }
  const res = await apiFetch(`${API_BASE}/reminders/push/subscribe`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...subscription.toJSON(), commission }),
  });
  if (!res.ok) throw new Error('Could not turn on reminders. Please try again.');

  try {
    await registration.showNotification('Reminders are on', {
      body: "We'll remind you at 7 PM if Today's 10 isn't done yet.",
      icon: '/pwa-192x192.png',
      tag: 'reminders-on',
    });
  } catch { /* the confirmation is a nicety */ }
  return 'on';
}

/** Stops reminders on this browser: removes the saved subscription and unsubscribes. */
export async function disableReminders(): Promise<ReminderState> {
  if (!pushSupported()) return 'unsupported';
  const registration = await existingRegistration();
  const subscription = await registration?.pushManager.getSubscription().catch(() => null);
  if (subscription) {
    const res = await apiFetch(`${API_BASE}/reminders/push/unsubscribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ endpoint: subscription.endpoint }),
    });
    if (!res.ok) throw new Error('Could not turn off reminders. Please try again.');
    await subscription.unsubscribe().catch(() => false);
  }
  return 'off';
}

function waitForActive(registration: ServiceWorkerRegistration): Promise<ServiceWorker | null> {
  const worker = registration.installing ?? registration.waiting;
  if (!worker) return Promise.resolve(registration.active);
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => resolve(registration.active), 8000);
    worker.addEventListener('statechange', () => {
      if (worker.state === 'activated') {
        window.clearTimeout(timer);
        resolve(worker);
      }
    });
  });
}

export function reminderPromptDismissed(): boolean {
  try {
    const at = Number(localStorage.getItem(DISMISS_KEY) || 0);
    return at > 0 && Date.now() - at < 14 * 24 * 3600 * 1000;
  } catch {
    return false;
  }
}

export function dismissReminderPrompt(): void {
  try {
    localStorage.setItem(DISMISS_KEY, String(Date.now()));
  } catch { /* ignore */ }
}

/** True for the push service worker, which must survive the app's SW cleanup. */
export function isReminderWorker(registration: ServiceWorkerRegistration): boolean {
  const url = registration.active?.scriptURL || registration.installing?.scriptURL || registration.waiting?.scriptURL || '';
  return url.endsWith(SW_URL) || registration.scope.endsWith(SW_SCOPE);
}
