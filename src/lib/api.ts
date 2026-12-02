/**
 * api.ts — public API configuration shared by both frontends.
 *
 * This file intentionally contains no admin secrets so the student bundle can
 * import it safely without pulling `VITE_ADMIN_KEY` into the build.
 */

declare global {
  interface Window {
    __APP_CONFIG__?: {
      VITE_API_URL?: string;
      VITE_FIREBASE_API_KEY?: string;
      VITE_FIREBASE_AUTH_DOMAIN?: string;
      VITE_FIREBASE_PROJECT_ID?: string;
      VITE_FIREBASE_APP_ID?: string;
      VITE_FIREBASE_STORAGE_BUCKET?: string;
      VITE_FIREBASE_MESSAGING_SENDER_ID?: string;
      VITE_FIREBASE_MEASUREMENT_ID?: string;
      VITE_FIREBASE_FIRESTORE_DATABASE_ID?: string;
    };
  }
}

const runtimeApiUrl =
  typeof window !== 'undefined'
    ? window.__APP_CONFIG__?.VITE_API_URL
    : undefined;

// Auto-detect the correct API URL from the current hostname.
// This ensures the correct backend is used even when the service worker
// serves a cached JS bundle that predates the VITE_API_URL env var being set.
const PRODUCTION_HOSTS = ['parikshagpt.in', 'www.parikshagpt.in', 'parikshaai.vercel.app'];
// True only for Capacitor native runtime (Android/iOS WebView), not browser dev on localhost.
const isNativeApp =
  typeof window !== 'undefined' &&
  (Boolean((window as any).Capacitor) ||
    window.location.protocol === 'capacitor:');

const hostnameApiUrl =
  typeof window !== 'undefined' &&
  (PRODUCTION_HOSTS.includes(window.location.hostname) || isNativeApp)
    ? 'https://api.parikshagpt.in'
    : undefined;

// In browser dev (localhost, not Capacitor), default to local backend so
// localProxyUrl() rewrites calls to /api/... and Vite proxy handles them
// — no direct hit to production, no CORS error.
const isLocalBrowserDev =
  typeof window !== 'undefined' &&
  ['localhost', '127.0.0.1'].includes(window.location.hostname) &&
  !isNativeApp;

export const API_BASE =
  runtimeApiUrl?.replace(/\/$/, '') ||
  (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') ||
  hostnameApiUrl ||
  (isLocalBrowserDev ? 'http://localhost:8000' : 'https://api.parikshagpt.in');

function localProxyUrl(input: string) {
  if (typeof window === 'undefined') return null;
  const localFrontend = ['localhost', '127.0.0.1'].includes(window.location.hostname);
  if (!localFrontend || window.location.port === '8000') return null;
  try {
    const url = new URL(input);
    if (!['localhost', '127.0.0.1'].includes(url.hostname) || url.port !== '8000') return null;
    return `/api${url.pathname}${url.search}`;
  } catch {
    return null;
  }
}

import { supabase } from '../supabase';

export async function apiFetch(input: string, init: RequestInit = {}) {
  const reqHeaders = new Headers(init.headers || {});
  if (!reqHeaders.has('Authorization')) {
    try {
      const { data } = await supabase.auth.getSession();
      if (data.session?.access_token) {
        reqHeaders.set('Authorization', `Bearer ${data.session.access_token}`);
      }
    } catch {}
  }
  const updatedInit = { ...init, headers: reqHeaders };
  const proxyUrl = localProxyUrl(input);
  try {
    return await fetch(proxyUrl || input, updatedInit);
  } catch (error) {
    if (proxyUrl) {
      try {
        return await fetch(input, updatedInit);
      } catch {
        // Fall through to the localhost retry below.
      }
    }
    if (input.startsWith('http://localhost:8000')) {
      return fetch(input.replace('http://localhost:8000', 'http://127.0.0.1:8000'), updatedInit);
    }
    throw error;
  }
}

/**
 * Plain-language message for a failed request on a student-facing screen.
 * Students should never see raw HTTP codes such as "(401)"; the status is still
 * appended in brackets at the end of the server-error case only, so support can
 * ask for it, but phrased as a reference rather than as the message itself.
 */
export function studentErrorMessage(status: number, what: string): string {
  if (status === 401 || status === 403) {
    return `Couldn't load ${what} because your sign-in has expired. Please sign out and sign in again.`;
  }
  if (status === 404) {
    return `We couldn't find ${what}. Please go back and choose another paper or topic.`;
  }
  if (status === 429) {
    return `Too many requests right now. Please wait a few seconds and try again.`;
  }
  if (status >= 500) {
    return `Our server is busy, so ${what} didn't load. Please try again in a moment. (Ref ${status})`;
  }
  return `Couldn't load ${what}. Please check your internet connection and try again.`;
}

export async function readApiError(res: Response, fallback: string) {
  // Read the body exactly once as text, then attempt to JSON.parse the
  // string in memory. Calling res.json() first and falling back to
  // res.text() on a parse failure doesn't work — Response bodies can only
  // be read once, and .json() consumes the stream even when parsing fails,
  // so the .text() fallback always throws "Body has already been read" and
  // silently discards whatever diagnostic text the server actually sent
  // (e.g. a plain-text or HTML error page instead of JSON).
  let text = '';
  try {
    text = await res.text();
  } catch {
    return `${fallback} (${res.status})`;
  }
  try {
    const data = JSON.parse(text);
    const detail = data?.detail || data?.message || data?.error;
    if (detail) return `${fallback} (${res.status}: ${detail})`;
  } catch {
    if (text) return `${fallback} (${res.status}: ${text})`;
  }
  return `${fallback} (${res.status})`;
}
