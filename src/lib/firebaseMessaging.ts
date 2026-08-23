// Web push notifications via Firebase Cloud Messaging. Auth itself is all
// Supabase now (see firebase.ts) — this is a separate, narrower use of the
// same Firebase project purely for FCM's push delivery, which has no
// Supabase equivalent.
import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import { getMessaging, getToken, onMessage, isSupported, type Messaging } from 'firebase/messaging';

// Firebase web config is not secret (it's shipped in every client bundle by
// design) but these values don't exist yet — see README "Push notifications
// setup" for where to get them from the Firebase console. Until they're
// filled in, every function below no-ops instead of throwing, so the app
// keeps working normally with push notifications simply unavailable.
const FIREBASE_CONFIG = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY as string | undefined,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET as string | undefined,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID as string | undefined,
  appId: import.meta.env.VITE_FIREBASE_APP_ID as string | undefined,
};

const VAPID_KEY = import.meta.env.VITE_FIREBASE_VAPID_KEY as string | undefined;

export const isPushConfigured = Boolean(
  FIREBASE_CONFIG.apiKey && FIREBASE_CONFIG.projectId && FIREBASE_CONFIG.messagingSenderId && FIREBASE_CONFIG.appId && VAPID_KEY,
);

let app: FirebaseApp | null = null;
let messagingInstance: Messaging | null = null;

function getMessagingApp(): FirebaseApp | null {
  if (!isPushConfigured) return null;
  if (app) return app;
  app = getApps().find((a) => a.name === 'messaging') ?? initializeApp(FIREBASE_CONFIG, 'messaging');
  return app;
}

/** Requests OS-level notification permission, registers the FCM service
 * worker, and returns a registration token — or null if push isn't
 * configured, isn't supported in this browser, or the user declines. */
export async function requestPushToken(): Promise<string | null> {
  const firebaseApp = getMessagingApp();
  if (!firebaseApp) return null;
  if (!(await isSupported())) return null;

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return null;

  try {
    const registration = await navigator.serviceWorker.register('/firebase-messaging-sw.js');
    if (!messagingInstance) messagingInstance = getMessaging(firebaseApp);
    const token = await getToken(messagingInstance, {
      vapidKey: VAPID_KEY,
      serviceWorkerRegistration: registration,
    });
    return token || null;
  } catch (err) {
    console.error('Push token request failed:', err);
    return null;
  }
}

/** Foreground messages (tab open and focused) don't trigger the service
 * worker's background handler — FCM delivers those to this callback
 * instead, so the caller can show its own in-app toast/UI for them. */
export async function listenForForegroundMessages(onNotification: (title: string, body: string, url?: string) => void) {
  const firebaseApp = getMessagingApp();
  if (!firebaseApp || !(await isSupported())) return () => {};
  if (!messagingInstance) messagingInstance = getMessaging(firebaseApp);
  return onMessage(messagingInstance, (payload) => {
    onNotification(
      payload.notification?.title || 'ParikshaGPT',
      payload.notification?.body || '',
      payload.fcmOptions?.link || payload.data?.url,
    );
  });
}
