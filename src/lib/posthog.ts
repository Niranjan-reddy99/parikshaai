import type { PostHog } from 'posthog-js';

const POSTHOG_KEY = import.meta.env.VITE_POSTHOG_KEY as string | undefined;
const POSTHOG_HOST = import.meta.env.VITE_POSTHOG_HOST as string | undefined;

// PostHog is about 75 KB (gzip) of JavaScript. Loading it up front delayed the
// first screen on slow phones, so it is downloaded after the page has loaded
// and the browser is idle. Calls made before then wait in a queue and run, in
// order, once PostHog is ready.
let client: PostHog | null = null;
let loading: Promise<void> | null = null;
let initScheduled = false;
const queue: Array<(ph: PostHog) => void> = [];

function load(): Promise<void> {
  if (!loading) {
    loading = import('posthog-js')
      .then(({ default: ph }) => {
        client = ph;
        queue.splice(0).forEach((fn) => {
          try { fn(ph); } catch { /* analytics must never break the app */ }
        });
      })
      .catch(() => {
        // Blocked by an ad blocker or offline: drop analytics quietly.
        queue.length = 0;
      });
  }
  return loading;
}

function run(fn: (ph: PostHog) => void) {
  if (!POSTHOG_KEY) return;
  if (client) {
    try { fn(client); } catch { /* analytics must never break the app */ }
    return;
  }
  queue.push(fn);
  // In production initPostHog decides when to download; elsewhere load now.
  if (!initScheduled) void load();
}

function whenIdle(cb: () => void) {
  const start = () => {
    const ric = (window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
    if (ric) ric(cb, { timeout: 4000 });
    else window.setTimeout(cb, 1500);
  };
  if (document.readyState === 'complete') start();
  else window.addEventListener('load', start, { once: true });
}

export function initPostHog() {
  if (!POSTHOG_KEY || import.meta.env.DEV) return;
  initScheduled = true;
  // init must run before any queued identify/capture call.
  queue.unshift((ph) => {
    ph.init(POSTHOG_KEY, {
      api_host: POSTHOG_HOST || 'https://us.i.posthog.com',
      autocapture: true,
      capture_pageview: true,
      capture_pageleave: true,
      capture_exceptions: true,
      session_recording: {
        maskAllInputs: true,
        sampleRate: 0.15,
      },
      person_profiles: 'identified_only',
    });
  });
  whenIdle(() => { void load(); });
}

export function phIdentify(uid: string, props: { email?: string | null; name?: string | null; isPremium?: boolean }) {
  run((ph) => ph.identify(uid, {
    email: props.email ?? undefined,
    name: props.name ?? undefined,
    is_premium: props.isPremium ?? false,
  }));
}

export function phReset() {
  run((ph) => ph.reset());
}

export function phCapture(event: string, props?: Record<string, unknown>) {
  run((ph) => ph.capture(event, props));
}

export function phCaptureException(error: unknown, props?: Record<string, unknown>) {
  run((ph) => ph.captureException(error, props));
}

/** Test helper: resolves once PostHog has loaded and the queue has run. */
export function phReady(): Promise<void> {
  return loading ?? Promise.resolve();
}
