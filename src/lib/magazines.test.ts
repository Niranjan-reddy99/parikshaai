import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { captureMagazineInvite, clearMagazineInvite, MAGAZINE_RETURN_KEY, pendingMagazineInvite, readerHref, saveMagazineReturn, takeMagazineReturn } from './magazines';
vi.mock('../supabase', () => ({ supabase: { auth: { getSession: vi.fn() } } }));
const first = '12345678-1234-1234-1234-123456789abc';
const second = '22345678-1234-1234-1234-123456789abc';
beforeEach(() => { localStorage.clear(); sessionStorage.clear(); });
afterEach(() => vi.useRealTimers());
it('persists a valid first invitation across redirects without replacing attribution', () => {
  captureMagazineInvite(`?invite=${first}`); captureMagazineInvite(`?invite=${second}`);
  expect(pendingMagazineInvite()).toBe(first);
  clearMagazineInvite(); expect(pendingMagazineInvite()).toBeNull();
});
it('rejects malformed invitation codes', () => {
  captureMagazineInvite('?invite=javascript:alert(1)'); expect(pendingMagazineInvite()).toBeNull();
});
it('expires old invitations after seven days', () => {
  vi.useFakeTimers(); captureMagazineInvite(`?invite=${first}`);
  vi.advanceTimersByTime(8*86400_000); expect(pendingMagazineInvite()).toBeNull();
});
it('returns to the reader after OAuth once and rejects external redirects', () => {
  saveMagazineReturn('october-2026'); expect(takeMagazineReturn()).toBe(readerHref('october-2026'));
  expect(takeMagazineReturn()).toBeNull();
  sessionStorage.setItem(MAGAZINE_RETURN_KEY, '//evil.test'); expect(takeMagazineReturn()).toBeNull();
});
