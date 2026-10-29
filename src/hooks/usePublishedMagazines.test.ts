import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { usePublishedMagazines } from './usePublishedMagazines';
const state = vi.hoisted(() => ({ enabled: true, request: vi.fn() }));
vi.mock('../lib/magazines', () => ({ get MAGAZINES_ENABLED() { return state.enabled; }, magazineRequest: state.request }));
const issue = { slug: 'jan-sept-2026', title: 'Published magazine', page_count: 44, sample_pages: 5 };
beforeEach(() => { state.enabled = true; state.request.mockReset().mockResolvedValue({ items: [issue] }); });
afterEach(cleanup);
it('loads published metadata when the shelf becomes visible', async () => {
  const { result, rerender } = renderHook(({ visible }) => usePublishedMagazines(visible), { initialProps: { visible: false } });
  expect(state.request).not.toHaveBeenCalled();
  rerender({ visible: true });
  await waitFor(() => expect(result.current.magazines).toEqual([issue]));
  expect(state.request).toHaveBeenCalledWith('/magazines', expect.objectContaining({ signal: expect.any(AbortSignal) }));
});
it('does not request or show magazines when the feature flag is disabled', () => {
  state.enabled = false;
  const { result } = renderHook(() => usePublishedMagazines());
  expect(state.request).not.toHaveBeenCalled();
  expect(result.current.magazines).toEqual([]);
});
it('provides a retry without blocking existing notes or inventing an issue', async () => {
  state.request.mockRejectedValueOnce(new Error('Unavailable'));
  const { result } = renderHook(() => usePublishedMagazines());
  await waitFor(() => expect(result.current.error).toContain('other study notes are still available'));
  expect(result.current.magazines).toEqual([]);
  act(() => result.current.retry());
  await waitFor(() => expect(result.current.magazines).toEqual([issue]));
  expect(result.current.error).toBe('');
});
it('cancels metadata loading when the view closes', () => {
  state.request.mockImplementation(() => new Promise(() => {}));
  const { unmount } = renderHook(() => usePublishedMagazines());
  const signal = state.request.mock.calls[0][1].signal;
  unmount();
  expect(signal.aborted).toBe(true);
});
it('keeps a malformed catalogue from breaking the study library', async () => {
  state.request.mockResolvedValue({ unexpected: [] });
  const { result } = renderHook(() => usePublishedMagazines());
  await waitFor(() => expect(result.current.error).not.toBe(''));
  expect(result.current.magazines).toEqual([]);
});
