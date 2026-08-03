import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// firebaseConfig is computed once at module import time from
// window.__APP_CONFIG__ > import.meta.env.VITE_FIREBASE_* > the bundled
// firebase-applet-config.json fallback (in that precedence order) — so
// each scenario needs vi.resetModules() + a fresh dynamic import to
// observe a different combination of inputs.

beforeEach(() => {
  vi.resetModules();
  delete (window as any).__APP_CONFIG__;
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  delete (window as any).__APP_CONFIG__;
});

describe('firebaseConfig', () => {
  it('uses the VITE_FIREBASE_* env values when no runtime config is present', async () => {
    const { firebaseConfig } = await import('./firebaseConfig');
    expect(firebaseConfig.projectId).toBe('ci-placeholder-project');
    expect(firebaseConfig.apiKey).toBe('ci-placeholder-firebase-key');
  });

  it('prefers window.__APP_CONFIG__ over env values when both are present', async () => {
    (window as any).__APP_CONFIG__ = { VITE_FIREBASE_PROJECT_ID: 'runtime-project' };
    const { firebaseConfig } = await import('./firebaseConfig');
    expect(firebaseConfig.projectId).toBe('runtime-project');
  });

  it('falls back to the bundled firebase-applet-config.json when neither runtime nor env values are set', async () => {
    vi.stubEnv('VITE_FIREBASE_PROJECT_ID', '');
    const { firebaseConfig } = await import('./firebaseConfig');
    expect(firebaseConfig.projectId).toBe('gen-lang-client-0575996387');
  });

  it('forces authDomain to parikshagpt.in on the production hostname regardless of configured value', async () => {
    vi.stubEnv('VITE_FIREBASE_AUTH_DOMAIN', 'should-be-ignored.firebaseapp.com');
    vi.stubGlobal('location', { ...window.location, hostname: 'parikshagpt.in' });
    const { firebaseConfig } = await import('./firebaseConfig');
    expect(firebaseConfig.authDomain).toBe('parikshagpt.in');
  });

  it('uses the configured authDomain on a non-production hostname', async () => {
    const { firebaseConfig } = await import('./firebaseConfig');
    expect(firebaseConfig.authDomain).toBe('ci-placeholder.firebaseapp.com');
  });
});

describe('firestoreDatabaseId', () => {
  it('resolves from env by default', async () => {
    const { firestoreDatabaseId } = await import('./firebaseConfig');
    expect(firestoreDatabaseId).toBe('(default)');
  });
});
