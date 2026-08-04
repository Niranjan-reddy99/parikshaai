import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { initPostHog } from './lib/posthog';
import App from './App.tsx';
import { installSecureConsole } from './lib/secureConsole';
import './index.css';
import { checkIsMobileUI, isMobileUI } from './lib/platform';
import { Capacitor } from '@capacitor/core';
import { supabase } from './supabase';

// Handle Supabase OAuth deep link callback on Android.
// After the system browser redirects to in.parikshagpt.app://login?code=...,
// Capacitor fires appUrlOpen which completes the PKCE exchange.
if (Capacitor.isNativePlatform()) {
  import('@capacitor/app').then(({ App: NativeApp }) => {
    NativeApp.addListener('appUrlOpen', async ({ url }) => {
      if (url.startsWith('in.parikshagpt.app://')) {
        await supabase.auth.exchangeCodeForSession(url);
      }
    });
  });
}

initPostHog();

if (isMobileUI) {
  document.documentElement.classList.add('capacitor-native');
  void import('./index.android.css')
    .then(() => import('./styles/android/auth.css'))
    .then(() => import('./styles/android/navigation.css'))
    .then(() => import('./styles/android/onboarding.css'))
    .then(() => import('./styles/android/home.css'))
    .then(() => import('./styles/android/practice-mode.css'))
    .then(() => import('./styles/android/exam-mode.css'))
    .then(() => import('./styles/android/feed.css'))
    .then(() => import('./styles/android/profile.css'))
    .then(() => import('./styles/android/native-controls.css'));
}

const CHUNK_RELOAD_KEY = 'pariksha_chunk_reload_guard';

function isDynamicImportFetchError(reason: unknown): boolean {
  const message =
    typeof reason === 'string'
      ? reason
      : reason && typeof reason === 'object' && 'message' in reason
        ? String((reason as { message?: unknown }).message || '')
        : '';

  return (
    message.includes('Failed to fetch dynamically imported module') ||
    message.includes('Importing a module script failed') ||
    message.includes('error loading dynamically imported module')
  );
}

function reloadOnceForChunkMismatch() {
  try {
    const guard = sessionStorage.getItem(CHUNK_RELOAD_KEY);
    const currentTarget = window.location.href;
    if (guard === currentTarget) {
      return;
    }
    sessionStorage.setItem(CHUNK_RELOAD_KEY, currentTarget);
    window.location.reload();
  } catch {
    window.location.reload();
  }
}

window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault();
  reloadOnceForChunkMismatch();
});

// `isMobileUI` is read once, synchronously, before this module finishes
// evaluating — it decides the whole desktop-vs-android component/CSS split.
// On a PWA cold launch, `display-mode: standalone` and `window.innerWidth`
// can still be settling at that exact instant (browser-chrome-to-standalone
// transition, viewport not yet applied), so the very first read can be wrong
// and, since nothing rechecks it afterward, the wrong UI sticks for the
// whole session. Recheck shortly after paint and whenever the app becomes
// visible again, and self-correct with a single guarded reload if it
// disagrees with what was actually used to pick the bundle.
const MOBILE_UI_RELOAD_KEY = 'pariksha_mobile_ui_reload_guard';

function reloadOnceForMobileUiMismatch() {
  try {
    const guard = sessionStorage.getItem(MOBILE_UI_RELOAD_KEY);
    const currentTarget = window.location.href;
    if (guard === currentTarget) return;
    sessionStorage.setItem(MOBILE_UI_RELOAD_KEY, currentTarget);
    window.location.reload();
  } catch {
    window.location.reload();
  }
}

function verifyMobileUiDetection() {
  if (checkIsMobileUI() !== isMobileUI) {
    reloadOnceForMobileUiMismatch();
  }
}

[0, 250, 1000].forEach((delay) => window.setTimeout(verifyMobileUiDetection, delay));
window.addEventListener('pageshow', verifyMobileUiDetection);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') verifyMobileUiDetection();
});

window.addEventListener('unhandledrejection', (event) => {
  if (!isDynamicImportFetchError(event.reason)) return;
  event.preventDefault();
  reloadOnceForChunkMismatch();
});

if (import.meta.env.VITE_ENABLE_PWA !== 'true' && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.getRegistrations().then((registrations) => {
    registrations.forEach((registration) => {
      void registration.unregister();
    });
  });
  if ('caches' in window) {
    void caches.keys().then((keys) => {
      keys.forEach((key) => {
        void caches.delete(key);
      });
    });
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

window.setTimeout(() => {
  try {
    sessionStorage.removeItem(CHUNK_RELOAD_KEY);
    sessionStorage.removeItem(MOBILE_UI_RELOAD_KEY);
  } catch {
    // ignore sessionStorage failures
  }
}, 10000);
