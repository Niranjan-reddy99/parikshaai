// Firebase Cloud Messaging background handler. This file is fetched directly
// by the browser (not processed by Vite), so it can't read import.meta.env —
// the config below must be kept in sync with VITE_FIREBASE_* in .env.local
// by hand. None of these values are secret (they're shipped in every client
// bundle regardless), so hardcoding them here is the standard Firebase
// pattern, not a security issue.
importScripts('https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging-compat.js');

firebase.initializeApp({
  apiKey: 'PLACEHOLDER_API_KEY',
  authDomain: 'PLACEHOLDER_PROJECT_ID.firebaseapp.com',
  projectId: 'PLACEHOLDER_PROJECT_ID',
  storageBucket: 'PLACEHOLDER_PROJECT_ID.appspot.com',
  messagingSenderId: 'PLACEHOLDER_SENDER_ID',
  appId: 'PLACEHOLDER_APP_ID',
});

const messaging = firebase.messaging();

messaging.onBackgroundMessage((payload) => {
  const title = payload.notification?.title || 'ParikshaGPT';
  const body = payload.notification?.body || '';
  const url = payload.fcmOptions?.link || payload.data?.url || '/';

  self.registration.showNotification(title, {
    body,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    data: { url },
  });
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = event.notification.data?.url || '/';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if (client.url.includes(self.location.origin) && 'focus' in client) {
          client.navigate(url);
          return client.focus();
        }
      }
      return self.clients.openWindow(url);
    })
  );
});
