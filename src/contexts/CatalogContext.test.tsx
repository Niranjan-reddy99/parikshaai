import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CatalogProvider, useCatalog } from './CatalogContext';
import { apiFetch } from '../lib/api';
const { tokenLookup } = vi.hoisted(() => ({ tokenLookup: vi.fn(async () => 'catalog-token') }));
vi.mock('./AuthContext', () => ({ useAuth: () => ({ user: { uid: 'catalog-learner', getIdToken: tokenLookup } }) }));
vi.mock('../lib/api', () => ({ API_BASE: 'https://api.example.test', apiFetch: vi.fn() }));
const reply = () => new Response(JSON.stringify({ total_questions: 17, commissions: [{ commission: 'UPSC', questions: 17, papers: 1, years: 1, full_name: 'UPSC' }] }));
function Probe() {
  const { fetchData, fetchFeedData, feedLoading, catalogSummary, globalError } = useCatalog();
  return <><button onClick={() => void fetchData()}>Refresh</button><button onClick={() => void fetchFeedData()}>Load feed</button><output aria-label="Feed loading">{String(feedLoading)}</output><output aria-label="Catalog count">{catalogSummary?.total_questions}</output><output aria-label="Catalog error">{globalError}</output></>;
}
beforeEach(() => { localStorage.clear(); vi.useFakeTimers(); vi.mocked(apiFetch).mockReset(); tokenLookup.mockReset().mockResolvedValue('catalog-token'); });
afterEach(() => { cleanup(); vi.useRealTimers(); });
describe('catalog cold-start recovery', () => {
  it('keeps the visible catalog and recovers automatically after the first request fails', async () => {
    vi.mocked(apiFetch).mockRejectedValueOnce(new Error('network unavailable')).mockResolvedValueOnce(reply());
    render(<CatalogProvider><Probe/></CatalogProvider>);
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    await act(async () => { await Promise.resolve(); });
    expect(screen.getByRole('status', { name: 'Catalog count' })).not.toHaveTextContent('17');
    await act(async () => { await vi.advanceTimersByTimeAsync(8000); });
    expect(screen.getByRole('status', { name: 'Catalog count' })).toHaveTextContent('17');
    expect(screen.getByRole('status', { name: 'Catalog error' })).toBeEmptyDOMElement();
    await act(async () => { await vi.advanceTimersByTimeAsync(60000); });
    expect(apiFetch).toHaveBeenCalledTimes(2);
  });
  it('recovers when headers arrive but the metadata response body stalls', async () => {
    vi.mocked(apiFetch).mockResolvedValueOnce({ ok: true, status: 200, json: () => new Promise(() => {}) } as Response).mockResolvedValueOnce(reply());
    render(<CatalogProvider><Probe/></CatalogProvider>);
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    await act(async () => { await Promise.resolve(); });
    await act(async () => { await vi.advanceTimersByTimeAsync(12000); });
    await act(async () => { await vi.advanceTimersByTimeAsync(8000); });
    expect(apiFetch).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('status', { name: 'Catalog count' })).toHaveTextContent('17');
  });
  it('stops after two background retries and allows a manual retry to recover', async () => {
    vi.mocked(apiFetch).mockRejectedValue(new Error('offline'));
    render(<CatalogProvider><Probe/></CatalogProvider>);
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    await act(async () => { await Promise.resolve(); });
    await act(async () => { await vi.advanceTimersByTimeAsync(8000); });
    await act(async () => { await vi.advanceTimersByTimeAsync(8000); });
    expect(apiFetch).toHaveBeenCalledTimes(3);
    expect(screen.getByRole('status', { name: 'Catalog error' })).toHaveTextContent("Couldn't refresh the catalog");
    await act(async () => { await vi.advanceTimersByTimeAsync(60000); });
    expect(apiFetch).toHaveBeenCalledTimes(3);
    vi.mocked(apiFetch).mockResolvedValue(reply());
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    await act(async () => { await Promise.resolve(); });
    expect(screen.getByRole('status', { name: 'Catalog count' })).toHaveTextContent('17');
  });
  it('cancels a scheduled retry when the provider unmounts', async () => {
    vi.mocked(apiFetch).mockRejectedValue(new Error('offline'));
    const { unmount } = render(<CatalogProvider><Probe/></CatalogProvider>);
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    await act(async () => { await Promise.resolve(); });
    unmount();
    await act(async () => { await vi.advanceTimersByTimeAsync(60000); });
    expect(apiFetch).toHaveBeenCalledTimes(1);
  });
  it('ends feed loading if its token lookup stalls, without sending a late request', async () => {
    tokenLookup.mockImplementation(() => new Promise(() => {}));
    render(<CatalogProvider><Probe/></CatalogProvider>);
    fireEvent.click(screen.getByRole('button', { name: 'Load feed' }));
    expect(screen.getByRole('status', { name: 'Feed loading' })).toHaveTextContent('true');
    await act(async () => { await vi.advanceTimersByTimeAsync(12000); });
    expect(screen.getByRole('status', { name: 'Feed loading' })).toHaveTextContent('false');
    expect(apiFetch).not.toHaveBeenCalled();
  });
  it('reloads the catalog on reconnect without refreshing the page', async () => {
    vi.mocked(apiFetch).mockResolvedValue(reply());
    render(<CatalogProvider><Probe/></CatalogProvider>);
    await act(async () => { window.dispatchEvent(new Event('online')); });
    expect(apiFetch).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('status', { name: 'Catalog count' })).toHaveTextContent('17');
  });
});
