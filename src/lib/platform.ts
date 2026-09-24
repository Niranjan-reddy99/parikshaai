import { Capacitor } from '@capacitor/core';

export const isNativeRuntime =
  Capacitor.isNativePlatform() ||
  Capacitor.getPlatform() === 'android' ||
  Capacitor.getPlatform() === 'ios';

function checkIsStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia('(display-mode: standalone)').matches;
}

export const isStandalone = checkIsStandalone();

// True only for the "installed app" experience — the Capacitor-wrapped native
// app, or a PWA added to the home screen and running standalone. Deliberately
// excludes a narrow browser tab (e.g. Chrome on a phone) — that's still a
// first-time visitor who should see the full marketing landing page, not the
// compact installed-app sign-in screen. Use this (not isMobileUI) for any
// pre-login decision about which screen a logged-out visitor sees.
export const isInstalledApp = isNativeRuntime || isStandalone;

export function checkIsMobileUI(): boolean {
  if (isNativeRuntime) return true;
  if (typeof window === 'undefined') return false;

  const isMobileWidth = window.innerWidth < 768;

  return checkIsStandalone() || isMobileWidth;
}

export const isMobileUI = checkIsMobileUI();
