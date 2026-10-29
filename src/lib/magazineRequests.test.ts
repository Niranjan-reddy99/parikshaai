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

it.each([502, 503, 504])('recovers once from a transient %s without waiting for auth', async status => {
  const fetchMock = vi.fn().mockResolvedValueOnce(new Response('Busy', { status }))
    .mockResolvedValueOnce(new Response('{"items":[]}'));
  vi.stubGlobal('fetch', fetchMock);
  const pending = magazineRequest('/magazines');
  await vi.advanceTimersByTimeAsync(600);
  await expect(pending).resolves.toEqual({ items: [] });
  expect(fetchMock).toHaveBeenCalledTimes(2);
  expect(getSession).not.toHaveBeenCalled();
});

it('recovers once from a network failure', async () => {
  const fetchMock = vi.fn().mockRejectedValueOnce(new TypeError('Failed to fetch'))
    .mockResolvedValueOnce(new Response('Page text'));
  vi.stubGlobal('fetch', fetchMock);
  const pending = magazineRequest('/magazines/october-2026/sample/1?text=true', {}, 'text');
  await vi.advanceTimersByTimeAsync(600);
  await expect(pending).resolves.toBe('Page text');
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

it.each([401, 403, 404, 429])('does not retry %s permission, missing-page or rate-limit responses', async status => {
  const fetchMock = vi.fn().mockResolvedValue(new Response('Unavailable', { status }));
  vi.stubGlobal('fetch', fetchMock);
  await expect(magazineRequest('/magazines')).rejects.toThrow(String(status));
  expect(fetchMock).toHaveBeenCalledOnce();
});

it('never retries a referral claim after an ambiguous service failure', async () => {
  getSession.mockResolvedValue({ data: { session: { access_token: 'reader-token' } } });
  const fetchMock = vi.fn().mockResolvedValue(new Response('Busy', { status: 503 }));
  vi.stubGlobal('fetch', fetchMock);
  await expect(magazineRequest('/magazines/referrals/claim', { method: 'POST' })).rejects.toThrow('503');
  expect(fetchMock).toHaveBeenCalledOnce();
});

it('stops retrying after a second failure', async () => {
  const fetchMock = vi.fn().mockImplementation(() => Promise.resolve(new Response('Busy', { status: 503 })));
  vi.stubGlobal('fetch', fetchMock);
  const pending = magazineRequest('/magazines').catch(error => error);
  await vi.advanceTimersByTimeAsync(600);
  expect(await pending).toMatchObject({ message: expect.stringContaining('503') });
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

it('cancels a pending retry when navigating away', async () => {
  const fetchMock = vi.fn().mockResolvedValue(new Response('Busy', { status: 503 }));
  vi.stubGlobal('fetch', fetchMock);
  const controller = new AbortController();
  const pending = magazineRequest('/magazines', { signal: controller.signal }).catch(error => error);
  await vi.advanceTimersByTimeAsync(100);
  controller.abort();
  await vi.advanceTimersByTimeAsync(600);
  expect(await pending).toMatchObject({ name: 'AbortError' });
  expect(fetchMock).toHaveBeenCalledOnce();
});

it('keeps the original deadline across a retry', async () => {
  const fetchMock = vi.fn().mockResolvedValueOnce(new Response('Busy', { status: 503 }))
    .mockImplementationOnce(() => new Promise(() => {}));
  vi.stubGlobal('fetch', fetchMock);
  const pending = magazineRequest('/magazines').catch(error => error);
  await vi.advanceTimersByTimeAsync(20000);
  expect(await pending).toMatchObject({ message: expect.stringMatching(/too long/) });
  expect(fetchMock).toHaveBeenCalledTimes(2);
});
