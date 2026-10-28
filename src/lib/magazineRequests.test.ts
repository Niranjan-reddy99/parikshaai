import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { magazineRequest } from './magazines';

const getSession = vi.hoisted(() => vi.fn());
vi.mock('../supabase', () => ({ supabase: { auth: { getSession } } }));

beforeEach(() => {
  vi.useFakeTimers();
  getSession.mockReset().mockImplementation(() => new Promise(() => {}));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it.each([
  ['/magazines', 'json', { items: [] }],
  ['/magazines/october-2026/sample/1', 'blob', new Blob(['page'])],
  ['/magazines/october-2026/sample/2?text=true', 'text', 'Sample text'],
] as const)('loads public %s while session restoration is stalled', async (path, kind, expected) => {
  const body = kind === 'json' ? JSON.stringify(expected) : expected as string | Blob;
  const fetchMock = vi.fn().mockResolvedValue(new Response(body));
  vi.stubGlobal('fetch', fetchMock);
  const pending = magazineRequest(path, {}, kind).then(value => ({ value }), error => ({ error }));
  await vi.advanceTimersByTimeAsync(20000);
  const result = await pending;
  expect(result).toHaveProperty('value');
  expect(getSession).not.toHaveBeenCalled();
  expect(fetchMock).toHaveBeenCalledOnce();
  expect(new Headers(fetchMock.mock.calls[0][1].headers).has('Authorization')).toBe(false);
});

it.each([
  ['/magazines/october-2026/pages/6', 'GET'],
  ['/magazines/october-2026/access', 'GET'],
  ['/magazines/referrals/claim', 'POST'],
  ['/magazines/october-2026/sample/1', 'POST'],
])('keeps authentication for %s %s', async (path, method) => {
  getSession.mockResolvedValue({ data: { session: { access_token: 'reader-token' } } });
  const fetchMock = vi.fn().mockResolvedValue(new Response('{}'));
  vi.stubGlobal('fetch', fetchMock);
  await magazineRequest(path, { method });
  expect(getSession).toHaveBeenCalledOnce();
  expect(new Headers(fetchMock.mock.calls[0][1].headers).get('Authorization')).toBe('Bearer reader-token');
});

it('times out a stalled protected session without sending an anonymous or late request', async () => {
  let resolveSession!: (value: unknown) => void;
  getSession.mockImplementation(() => new Promise(resolve => { resolveSession = resolve; }));
  const fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  const pending = magazineRequest('/magazines/october-2026/pages/6').catch(error => error);
  await vi.advanceTimersByTimeAsync(20000);
  expect(await pending).toMatchObject({ message: expect.stringMatching(/too long/) });
  resolveSession({ data: { session: { access_token: 'late-token' } } });
  await vi.advanceTimersByTimeAsync(0);
  expect(fetchMock).not.toHaveBeenCalled();
});

it('cancels public loading without starting a request after navigation', async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  const controller = new AbortController(); controller.abort();
  await expect(magazineRequest('/magazines', { signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' });
  expect(fetchMock).not.toHaveBeenCalled();
});
