import posthog from 'posthog-js';

const POSTHOG_KEY = import.meta.env.VITE_POSTHOG_KEY as string | undefined;
const POSTHOG_HOST = import.meta.env.VITE_POSTHOG_HOST as string | undefined;

export function initPostHog() {
  if (!POSTHOG_KEY || import.meta.env.DEV) return;
  posthog.init(POSTHOG_KEY, {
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
}

export function phIdentify(uid: string, props: { email?: string | null; name?: string | null; isPremium?: boolean }) {
  if (!POSTHOG_KEY) return;
  posthog.identify(uid, {
    email: props.email ?? undefined,
    name: props.name ?? undefined,
    is_premium: props.isPremium ?? false,
  });
}

export function phReset() {
  if (!POSTHOG_KEY) return;
  posthog.reset();
}

export function phCapture(event: string, props?: Record<string, unknown>) {
  if (!POSTHOG_KEY) return;
  posthog.capture(event, props);
}
