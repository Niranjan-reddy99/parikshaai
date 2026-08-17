import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { initPostHog } from './lib/posthog';
import App from './App.tsx';
import { installSecureConsole } from './lib/secureConsole';
import './index.css';
import { checkIsMobileUI, isMobileUI, checkIsInstalledApp, isInstalledApp, checkIsNativeRuntime, isNativeRuntime } from './lib/platform';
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

// Kick off every android stylesheet fetch in parallel (not one-after-another —
// the old `.then()` chain only *started* the next import once the previous one
// resolved, serializing 10 network round-trips end to end). The `.then()` chain
// below is only there to preserve DOM-insertion order (base file's rules must
// land before the per-feature overrides that build on them); the network
// requests themselves all fire immediately.
function loadAndroidStylesheets(): Promise<unknown> {
  const base = import('./index.android.css');
  const auth = import('./styles/android/auth.css');
  const navigation = import('./styles/android/navigation.css');
  const onboarding = import('./styles/android/onboarding.css');
  const home = import('./styles/android/home.css');
  const practiceMode = import('./styles/android/practice-mode.css');
  const examMode = import('./styles/android/exam-mode.css');
  const feed = import('./styles/android/feed.css');
  const profile = import('./styles/android/profile.css');
  const nativeControls = import('./styles/android/native-controls.css');

  return base
    .then(() => auth)
    .then(() => navigation)
    .then(() => onboarding)
    .then(() => home)
    .then(() => practiceMode)
    .then(() => examMode)
    .then(() => feed)
    .then(() => profile)
    .then(() => nativeControls);
}

// Mounting React before these stylesheets land means every android-specific
// class (`.progress-clean-shell` etc.) briefly has zero rules — a flash of
// unstyled content. `index.html` already shows a static, inline-styled boot
// placeholder ahead of any JS, so it's safe to hold the real mount until the
// android CSS is in, and just let that placeholder keep showing a bit longer
// instead. A short timeout caps the wait in case a stylesheet fails to load.
const androidCssReady = isMobileUI
  ? (() => {
      document.documentElement.classList.add('capacitor-native');
      // Real installed app (native or standalone/home-screen PWA) only — NOT
      // the same thing as isMobileUI (any narrow browser window). A handful of
      // CSS rules under html.capacitor-native exist purely to pad content
      // below an edge-to-edge WebView's notch/status-bar; applying those in a
      // normal mobile browser tab (which handles its own chrome and scrolling)
      // pushed the fixed header down, exposed the page's raw background above
      // it, and locked page scroll.
      if (isInstalledApp) {
        document.documentElement.classList.add('native-shell');
      }
      // True Capacitor native only — NOT standalone PWA. Capacitor's plugin
      // briefly reports a stale/zero safe-area inset before its corrected
      // value lands after startup, which is what the 24px floor below exists
      // for. A standalone PWA has no such bridge or race condition — env()
      // is accurate immediately, and is usually genuinely 0 on Android — so
      // forcing the same floor there just adds a permanent, unnecessary gap.
      if (isNativeRuntime) {
        document.documentElement.classList.add('native-runtime');
      }
      return Promise.race([
        loadAndroidStylesheets(),
        new Promise((resolve) => window.setTimeout(resolve, 2000)),
      ]);
    })()
  : Promise.resolve();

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

// `isMobileUI`, `isNativeRuntime`, and `isInstalledApp` are each read once,
// synchronously, before this module finishes evaluating. `isMobileUI` picks
// the whole desktop-vs-android component/CSS split; `isNativeRuntime`/
// `isInstalledApp` decide (in App.tsx) whether a logged-out visitor sees the
// compact installed-app sign-in screen or the full marketing landing page,
// and whether the PWA install banner is allowed to render at all.
//
// On a cold launch, several of the signals these depend on can still be
// settling at that exact instant:
//   - `display-mode: standalone` / `window.innerWidth` (PWA chrome-to-
//     standalone transition, viewport not yet applied)
//   - `window.Capacitor` (the native Android/iOS bridge attaches
//     asynchronously relative to this module's own evaluation)
// so the very first read of any of them can be wrong, and since nothing
// rechecks them afterward, the wrong UI sticks for the whole session — e.g.
// the PWA install banner rendering inside the actual installed native app,
// because `isNativeRuntime` was captured as `false` a few milliseconds
// before the bridge finished attaching. Recheck shortly after paint and
// whenever the app becomes visible again, and self-correct with a single
// guarded reload if any of them disagree with what was actually used to
// render the first frame.
const PLATFORM_RELOAD_KEY = 'pariksha_mobile_ui_reload_guard';

function reloadOnceForPlatformMismatch() {
  try {
    const guard = sessionStorage.getItem(PLATFORM_RELOAD_KEY);
    const currentTarget = window.location.href;
    if (guard === currentTarget) return;
    sessionStorage.setItem(PLATFORM_RELOAD_KEY, currentTarget);
    window.location.reload();
  } catch {
    window.location.reload();
  }
}

function verifyPlatformDetection() {
  if (
    checkIsMobileUI() !== isMobileUI ||
    checkIsNativeRuntime() !== isNativeRuntime ||
    checkIsInstalledApp() !== isInstalledApp
  ) {
    reloadOnceForPlatformMismatch();
  }
}

[0, 250, 1000].forEach((delay) => window.setTimeout(verifyPlatformDetection, delay));
window.addEventListener('pageshow', verifyPlatformDetection);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') verifyPlatformDetection();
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

void androidCssReady.catch(() => { /* fall through to render regardless */ }).then(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );

  window.setTimeout(() => {
    try {
      sessionStorage.removeItem(CHUNK_RELOAD_KEY);
      sessionStorage.removeItem(PLATFORM_RELOAD_KEY);
    } catch {
      // ignore sessionStorage failures
    }
  }, 10000);
});
