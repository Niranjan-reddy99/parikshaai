import { Capacitor } from '@capacitor/core';

// Capacitor's native bridge (window.Capacitor) is injected by the Android/iOS
// shell asynchronously relative to this module's own evaluation — on a cold
// start it can still be attaching at the exact instant this runs, so this
// synchronous read is a best-effort first guess, not a guarantee. Exported as
// a function (not just a frozen const) so main.tsx can re-check it after
// mount and self-correct — see verifyPlatformDetection() there, which mirrors
// the same fix already in place for checkIsMobileUI()/isMobileUI below.
export function checkIsNativeRuntime(): boolean {
  return (
    Capacitor.isNativePlatform() ||
    Capacitor.getPlatform() === 'android' ||
    Capacitor.getPlatform() === 'ios'
  );
}

export const isNativeRuntime = checkIsNativeRuntime();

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
export function checkIsInstalledApp(): boolean {
  return checkIsNativeRuntime() || checkIsStandalone();
}

export const isInstalledApp = isNativeRuntime || isStandalone;

export function checkIsMobileUI(): boolean {
  // A live re-check, not the frozen isNativeRuntime const — this function is
  // also called later by main.tsx to verify the initial guess was correct,
  // and reading the const here would just agree with itself even when both
  // are stale.
  if (checkIsNativeRuntime()) return true;
  if (typeof window === 'undefined') return false;

  const isMobileWidth = window.innerWidth < 768;

  return isStandalone || isMobileWidth;
}

export const isMobileUI = checkIsMobileUI();
