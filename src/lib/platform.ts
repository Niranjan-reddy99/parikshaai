import { Capacitor } from '@capacitor/core';

export const isNativeRuntime =
  Capacitor.isNativePlatform() ||
  Capacitor.getPlatform() === 'android' ||
  Capacitor.getPlatform() === 'ios';

export function checkIsMobileUI(): boolean {
  if (isNativeRuntime) return true;
  if (typeof window === 'undefined') return false;

  const isStandalone = window.matchMedia('(display-mode: standalone)').matches;
  const isMobileWidth = window.innerWidth < 768;

  return isStandalone || isMobileWidth;
}

export const isMobileUI = checkIsMobileUI();
