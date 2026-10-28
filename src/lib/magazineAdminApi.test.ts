import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { magazineAdminRequest, supportsLocalPdf } from '../../frontend/src/lib/magazineApi';
const headers = vi.hoisted(() => vi.fn().mockResolvedValue({ Authorization: 'Bearer inert-fixture' }));
vi.mock('../../frontend/src/lib/adminApi', () => ({ API_BASE: 'http://127.0.0.1:8000', adminHeaders: headers }));
beforeEach(() => { headers.mockResolvedValue({ Authorization: 'Bearer inert-fixture' }); });
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });
it('enables PDF preparation only for loopback HTTP backends', () => {
  for (const value of ['http://127.0.0.1:8000', 'http://localhost:8000', 'http://[::1]:8000']) expect(supportsLocalPdf(value)).toBe(true);
  for (const value of ['https://hosted.example.test', 'https://127.0.0.1.example.test', 'file:///tmp/file', 'invalid']) expect(supportsLocalPdf(value)).toBe(false);
});
it('explains how to recover from a failed backend connection', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
  await expect(magazineAdminRequest('/admin/magazines')).rejects.toThrow('Start the staging admin backend');
});
it('bounds token lookup and does not send a late authenticated upload', async () => {
  vi.useFakeTimers(); const fetchMock = vi.fn(); vi.stubGlobal('fetch', fetchMock);
  let resolve!: (value: { Authorization: string }) => void;
  headers.mockReturnValueOnce(new Promise(r => { resolve = r; }));
  const pending = magazineAdminRequest('/admin/magazines/import-pdf', { method: 'POST' }, 50);
  const result = expect(pending).rejects.toThrow('Refresh issues');
  await vi.advanceTimersByTimeAsync(51); await result;
  resolve({ Authorization: 'Bearer inert-late-fixture' }); await Promise.resolve();
  expect(fetchMock).not.toHaveBeenCalled();
});
