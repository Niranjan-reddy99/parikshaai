import { API_BASE, apiFetch } from './api';

/**
 * Notifications (Web Push). The service worker in public/push-sw.js only shows
 * notifications; it is registered with the narrow scope /reminders/ so it never
 * controls or caches app pages. The backend (backend/routers/reminders.py) sends
 * one notification a day: today's current affairs at 6 PM IST (or, on a day
 * without them, a 7 PM Today's 10 reminder), plus a note when new papers for the
 * student's exam are added. Students see one switch per browser; it sets both
 * stored switches (daily_reminder, updates) together.
 */
const SW_URL = '/push-sw.js';
const SW_SCOPE = '/reminders/';
const DISMISS_KEY = 'pyq_reminder_prompt_dismissed';
const CA_DISMISS_KEY = 'pg_ca_notify_dismissed';
const DISMISS_MS = 14 * 24 * 3600 * 1000;

export type ReminderState = 'unsupported' | 'denied' | 'on' | 'off';

export interface PushPrefs {
  daily_reminder: boolean;
  updates: boolean;
}

/** The one switch students see, turned on or off. */
export const NOTIFY_ON: PushPrefs = { daily_reminder: true, updates: true };
export const NOTIFY_OFF: PushPrefs = { daily_reminder: false, updates: false };

/** On unless both stored switches are off (the server reads them the same way). */
export function notificationsOn(prefs: PushPrefs | null): boolean {
  return Boolean(prefs && (prefs.daily_reminder || prefs.updates));
}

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
export async function enableReminders(
  commission: string | null,
  prefs: PushPrefs = NOTIFY_ON,
): Promise<ReminderState> {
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
    body: JSON.stringify({ ...subscription.toJSON(), commission, ...prefs }),
  });
  if (!res.ok) throw new Error('Could not turn on reminders. Please try again.');

  try {
    await registration.showNotification('Notifications are on', {
      body: "Today's current affairs will reach you at 6 PM, one notification a day.",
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

async function currentSubscription(): Promise<PushSubscription | null> {
  const registration = await existingRegistration();
  return (await registration?.pushManager.getSubscription().catch(() => null)) ?? null;
}

/** This browser's switches, or null when notifications are not on here. */
export async function getPushPrefs(): Promise<PushPrefs | null> {
  if (!pushSupported()) return null;
  const subscription = await currentSubscription();
  if (!subscription) return null;
  const res = await apiFetch(
    `${API_BASE}/reminders/push/preferences?endpoint=${encodeURIComponent(subscription.endpoint)}`,
  );
  if (!res.ok) return { daily_reminder: true, updates: true };
  const body = (await res.json()) as PushPrefs & { subscribed: boolean };
  return body.subscribed ? { daily_reminder: body.daily_reminder, updates: body.updates } : null;
}

/** Changes this browser's switches; turning both off stops notifications here. */
export async function setPushPrefs(prefs: PushPrefs): Promise<PushPrefs | null> {
  if (!prefs.daily_reminder && !prefs.updates) {
    await disableReminders();
    return null;
  }
  const subscription = await currentSubscription();
  if (!subscription) return null;
  const res = await apiFetch(`${API_BASE}/reminders/push/preferences`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ endpoint: subscription.endpoint, ...prefs }),
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error('Could not save that change. Please try again.');
  const body = (await res.json()) as PushPrefs;
  return { daily_reminder: body.daily_reminder, updates: body.updates };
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

function dismissedRecently(key: string): boolean {
  try {
    const at = Number(localStorage.getItem(key) || 0);
    return at > 0 && Date.now() - at < DISMISS_MS;
  } catch {
    return false;
  }
}

function rememberDismissed(key: string): void {
  try {
    localStorage.setItem(key, String(Date.now()));
  } catch { /* ignore */ }
}

/** The "turn on notifications" card on the Today's 10 results, closed in the last two weeks. */
export function reminderPromptDismissed(): boolean {
  return dismissedRecently(DISMISS_KEY);
}

export function dismissReminderPrompt(): void {
  rememberDismissed(DISMISS_KEY);
}

/** The "get current affairs at 6 PM" card on the current affairs page, closed in the last two weeks. */
export function caNotifyDismissed(): boolean {
  return dismissedRecently(CA_DISMISS_KEY);
}

export function dismissCaNotify(): void {
  rememberDismissed(CA_DISMISS_KEY);
}

/** True for the push service worker, which must survive the app's SW cleanup. */
export function isReminderWorker(registration: ServiceWorkerRegistration): boolean {
  const url = registration.active?.scriptURL || registration.installing?.scriptURL || registration.waiting?.scriptURL || '';
  return url.endsWith(SW_URL) || registration.scope.endsWith(SW_SCOPE);
}
