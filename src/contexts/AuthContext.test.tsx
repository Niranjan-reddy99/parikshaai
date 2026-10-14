import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AuthProvider, useAuth } from './AuthContext';

const mock = vi.hoisted(() => ({ session: null as any, changed: null as any }));
vi.mock('../supabase', () => ({ supabase: { auth: {
  getSession: async () => ({ data: { session: mock.session } }),
  onAuthStateChange: (callback: any) => { mock.changed = callback; return { data: { subscription: { unsubscribe() {} } } }; },
} } }));
vi.mock('../lib/posthog', () => ({ phIdentify: vi.fn(), phReset: vi.fn(), phCapture: vi.fn() }));
function Probe() {
  const { user, isPremium, refreshSubscription } = useAuth();
  return <><output>{user?.uid}:{isPremium ? 'premium' : 'free'}</output><button onClick={() => void refreshSubscription()}>Refresh</button></>;
}
const signIn = async (uid: string) => {
  mock.session = { user: { id: uid, email: 'test@example.com', user_metadata: {} }, access_token: `token-${uid}` };
  await act(async () => mock.changed('SIGNED_IN', mock.session));
};
beforeEach(() => { localStorage.clear(); mock.session = null; });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('ignores a delayed subscription response belonging to a signed-out account', async () => {
  const responses: ((response: Response) => void)[] = [];
  vi.stubGlobal('fetch', vi.fn((url: string) => url.endsWith('/user/subscription')
    ? new Promise<Response>(resolve => responses.push(resolve)) : Promise.resolve(new Response('{}'))));
  render(<AuthProvider><Probe /></AuthProvider>);
  await signIn('first');
  await waitFor(() => expect(responses).toHaveLength(1));
  await signIn('second');
  await waitFor(() => expect(responses).toHaveLength(2));
  await act(async () => responses[1](new Response(JSON.stringify({ is_premium: false }))));
  await act(async () => responses[0](new Response(JSON.stringify({ is_premium: true, plan_expires_at: '2099-01-01' }))));
  expect(screen.getByRole('status').textContent).toBe('second:free');
  expect(localStorage.getItem('pariksha_premium_hint_v1')).toBeNull();
});

it('does not let an older free response overwrite a newer confirmed premium refresh', async () => {
  const responses: ((response: Response) => void)[] = [];
  vi.stubGlobal('fetch', vi.fn((url: string) => url.endsWith('/user/subscription')
    ? new Promise<Response>(resolve => responses.push(resolve)) : Promise.resolve(new Response('{}'))));
  render(<AuthProvider><Probe /></AuthProvider>);
  await signIn('owner');
  await waitFor(() => expect(responses).toHaveLength(1));
  fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
  await waitFor(() => expect(responses).toHaveLength(2));
  await act(async () => responses[1](new Response(JSON.stringify({ is_premium: true, plan_expires_at: '2099-01-01' }))));
  await act(async () => responses[0](new Response(JSON.stringify({ is_premium: false }))));
  expect(screen.getByRole('status').textContent).toBe('owner:premium');
});

it('keeps the same account premium hint when the membership service is unavailable', async () => {
  localStorage.setItem('pariksha_premium_hint_v1', JSON.stringify({ uid: 'owner', expiresAt: Date.now() + 60000 }));
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 503 })));
  render(<AuthProvider><Probe /></AuthProvider>);
  await signIn('owner');
  await waitFor(() => expect(screen.getByRole('status').textContent).toBe('owner:premium'));
  expect(localStorage.getItem('pariksha_premium_hint_v1')).not.toBeNull();
});
