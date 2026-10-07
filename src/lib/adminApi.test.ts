import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const onAuthStateChangeMock = vi.fn();
const getSessionMock = vi.fn();

vi.mock('../supabase', () => ({
  supabase: {
    auth: {
      onAuthStateChange: onAuthStateChangeMock,
      getSession: getSessionMock,
    },
  },
}));

beforeEach(() => {
  vi.resetModules();
  onAuthStateChangeMock.mockReset();
  getSessionMock.mockReset();
  getSessionMock.mockResolvedValue({ data: { session: null } });
});

afterEach(() => vi.unstubAllEnvs());

async function loadModule() {
  const mod = await import('./adminApi');
  // Let the getSession().then(...) microtask from module import settle.
  await Promise.resolve();
  await Promise.resolve();
  return mod;
}

describe('adminApi auth token management', () => {
  it('has no admin auth by default', async () => {
    const { hasAdminAuth, adminHeaders } = await loadModule();
    expect(hasAdminAuth()).toBe(false);
    expect(() => adminHeaders()).toThrow('Admin sign-in is required for admin requests.');
  });

  it('setAdminAuthToken makes hasAdminAuth true and adminHeaders return a Bearer header', async () => {
    const { setAdminAuthToken, hasAdminAuth, adminHeaders } = await loadModule();
    setAdminAuthToken('  my-token  ');
    expect(hasAdminAuth()).toBe(true);
    expect(adminHeaders()).toEqual({ Authorization: 'Bearer my-token' });
  });

  it('setAdminAuthToken(null) clears the token', async () => {
    const { setAdminAuthToken, hasAdminAuth } = await loadModule();
    setAdminAuthToken('my-token');
    setAdminAuthToken(null);
    expect(hasAdminAuth()).toBe(false);
  });

  it('uses a real session token for admin requests', async () => {
    const { setAdminAuthToken, adminHeaders } = await loadModule();
    setAdminAuthToken('session-token');
    expect(adminHeaders()).toEqual({ Authorization: 'Bearer session-token' });
  });

  it('updates the token from the initial getSession() resolution at import time', async () => {
    getSessionMock.mockResolvedValue({ data: { session: { access_token: 'initial-session-token' } } });
    const { adminHeaders } = await loadModule();
    expect(adminHeaders()).toEqual({ Authorization: 'Bearer initial-session-token' });
  });

  it('updates the token when the auth state change listener fires', async () => {
    const { adminHeaders } = await loadModule();
    const onAuthStateChangeCallback = onAuthStateChangeMock.mock.calls[0][0];
    onAuthStateChangeCallback('SIGNED_IN', { access_token: 'from-listener' });
    expect(adminHeaders()).toEqual({ Authorization: 'Bearer from-listener' });
  });

  it('clears the token when the auth state change listener reports no session', async () => {
    const { setAdminAuthToken, hasAdminAuth } = await loadModule();
    setAdminAuthToken('some-token');
    const onAuthStateChangeCallback = onAuthStateChangeMock.mock.calls[0][0];
    onAuthStateChangeCallback('SIGNED_OUT', null);
    expect(hasAdminAuth()).toBe(false);
  });
});
