import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const apiFetch = vi.fn();
vi.mock('./api', () => ({ API_BASE: 'https://api.test', apiFetch: (...args: unknown[]) => apiFetch(...args) }));
vi.mock('../views/CurrentAffairsView', () => ({ CurrentAffairsView: () => null }));

const edition = { date: '2026-12-13', items: [{ id: 1 }], mcqs: [], dates: ['2026-12-13'], next_at: '' };

function ok(body: unknown) {
  return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(body) });
}

describe('current affairs cache', () => {
  beforeEach(async () => {
    vi.resetModules();
    apiFetch.mockReset();
    localStorage.clear();
  });
  afterEach(() => { vi.useRealTimers(); });

  it('shares one request and serves the edition from memory afterwards', async () => {
    const { fetchCaEdition, peekCaEdition } = await import('./caCache');
    apiFetch.mockImplementation(() => ok(edition));
    expect(peekCaEdition(null, true)).toBeNull();
    await Promise.all([fetchCaEdition(null, true), fetchCaEdition(null, true)]);
    expect(apiFetch).toHaveBeenCalledTimes(1);
    expect(apiFetch.mock.calls[0][0]).toBe('https://api.test/ca/edition?preview=1');
    expect(peekCaEdition(null, true)).toEqual({ data: edition, fresh: true });
  });

  it('keeps the latest edition for the next visit, marked as needing a refresh', async () => {
    apiFetch.mockImplementation(() => ok(edition));
    const first = await import('./caCache');
    await first.fetchCaEdition(null, false);
    vi.resetModules();
    const second = await import('./caCache');   // a new page load: memory is empty
    expect(second.peekCaEdition(null, false)).toEqual({ data: edition, fresh: true });
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + second.CA_FRESH_MS + 1000);   // the student comes back later
    expect(second.peekCaEdition(null, false)).toEqual({ data: edition, fresh: false });
    expect(second.peekCaEdition('2026-12-12', false)).toBeNull();
    expect(second.peekCaEdition(null, true)).toBeNull();    // another account type's copy is not reused
  });

  it('treats a missing edition as empty and a server error as a failure', async () => {
    const { fetchCaEdition } = await import('./caCache');
    apiFetch.mockImplementationOnce(() => Promise.resolve({ ok: false, status: 404, json: () => Promise.resolve({}) }));
    await expect(fetchCaEdition(null, false)).resolves.toMatchObject({ date: null, items: [] });
    apiFetch.mockImplementationOnce(() => Promise.resolve({ ok: false, status: 500, json: () => Promise.resolve({}) }));
    await expect(fetchCaEdition('2026-12-12', false)).rejects.toThrow('500');
  });

  it('remembers the home card status per account and never calls an old edition "Today"', async () => {
    const { readCachedCaStatus, writeCachedCaStatus } = await import('./caCache');
    writeCachedCaStatus('u1', { live: true, latest: '2026-12-12', today: '2026-12-12', count: 10 });
    expect(readCachedCaStatus('u2')).toBeNull();
    const status = readCachedCaStatus<{ latest: string; today: string }>('u1');
    const realToday = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
    expect(status?.latest).toBe('2026-12-12');
    expect(status?.today).toBe(realToday);
    writeCachedCaStatus('u1', null);
    expect(readCachedCaStatus('u1')).toBeNull();
  });

  it('shows the Current Affairs link until the server says there is no edition', async () => {
    const { showCaLink } = await import('./caCache');
    expect(showCaLink(undefined)).toBe(true);                       // not known yet
    expect(showCaLink({ latest: '2026-12-17' })).toBe(true);
    expect(showCaLink({ latest: null })).toBe(false);               // live but no edition
    expect(showCaLink({} as { latest?: string })).toBe(false);      // switched off ({ live: false })
    expect(showCaLink(null)).toBe(false);                           // signed out
  });
});
