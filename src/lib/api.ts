/**
 * api.ts — public API configuration shared by both frontends.
 *
 * This file intentionally contains no admin secrets so the student bundle can
 * import it safely without pulling authentication state into the build.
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
  ((window as any).Capacitor?.isNativePlatform?.() === true ||
    window.location.protocol === 'capacitor:');

// Staging and its preview channels must never default to the production API.
const stagingHostnameApiUrl =
  typeof window !== 'undefined' &&
  /^parikshagpt-staging(?:--[a-z0-9-]+)?\.(?:web\.app|firebaseapp\.com)$/i.test(window.location.hostname)
    ? 'https://parikshagpt-backend-staging.onrender.com'
    : undefined;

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
  stagingHostnameApiUrl ||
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
import { runWithAbort } from './requestAbort';

export async function apiFetch(input: string, init: RequestInit = {}, options: { auth?: 'session' | 'none' } = {}) {
  const reqHeaders = new Headers(init.headers || {});
  if (options.auth !== 'none' && !reqHeaders.has('Authorization')) {
    try {
      const { data } = await runWithAbort(() => supabase.auth.getSession(), init.signal);
      if (data.session?.access_token) {
        reqHeaders.set('Authorization', `Bearer ${data.session.access_token}`);
      }
    } catch (error) {
      if (init.signal?.aborted) throw error;
    }
  }
  const updatedInit = { ...init, headers: reqHeaders };
  const proxyUrl = localProxyUrl(input);
  try {
    return await runWithAbort(() => fetch(proxyUrl || input, updatedInit), init.signal);
  } catch (error) {
    if (init.signal?.aborted) throw error;
    if (proxyUrl) {
      try {
        return await runWithAbort(() => fetch(input, updatedInit), init.signal);
      } catch (retryError) {
        if (init.signal?.aborted) throw retryError;
        // Fall through to the localhost retry below.
      }
    }
    if (input.startsWith('http://localhost:8000')) {
      return runWithAbort(() => fetch(input.replace('http://localhost:8000', 'http://127.0.0.1:8000'), updatedInit), init.signal);
    }
    throw error;
  }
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
