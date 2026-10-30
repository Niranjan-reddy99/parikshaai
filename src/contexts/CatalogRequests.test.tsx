import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { CatalogProvider, useCatalog } from './CatalogContext';

const { sessionLookup, tokenLookup } = vi.hoisted(() => ({
  sessionLookup: vi.fn(), tokenLookup: vi.fn(async () => 'protected-feed-token'),
}));
vi.mock('./AuthContext', () => ({ useAuth: () => ({ user: { uid: 'catalog-reader', getIdToken: tokenLookup } }) }));
vi.mock('../supabase', () => ({ supabase: { auth: { getSession: sessionLookup } } }));

function Probe() {
  const { fetchData, loadCommissionCatalog, fetchFeedData, catalogSummary, commissionCatalogs, globalError } = useCatalog();
  return <>
    <button onClick={() => void fetchData()}>Refresh catalogue</button>
    <button onClick={() => void loadCommissionCatalog('TSPSC')}>Load exams</button>
    <button onClick={() => void fetchFeedData()}>Load protected feed</button>
    <output aria-label="Question count">{catalogSummary?.total_questions}</output>
    <output aria-label="Exams">{Object.keys(commissionCatalogs.TSPSC || {}).join(',')}</output>
    <output aria-label="Error">{globalError}</output>
  </>;
}

beforeEach(() => {
  localStorage.clear();
  sessionLookup.mockReset().mockImplementation(() => new Promise(() => {}));
  tokenLookup.mockReset().mockResolvedValue('protected-feed-token');
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('loads the public catalogue while login session refresh never resolves', async () => {
  const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({
    total_questions: 10334, commissions: [{ commission: 'TSPSC', questions: 3500, papers: 22 }],
  })));
  vi.stubGlobal('fetch', fetcher);
  render(<CatalogProvider><Probe /></CatalogProvider>);
  fireEvent.click(screen.getByRole('button', { name: 'Refresh catalogue' }));
  expect(await screen.findByText('10334')).toBeInTheDocument();
  expect(sessionLookup).not.toHaveBeenCalled();
  expect(fetcher).toHaveBeenCalledOnce();
  const [url, init] = fetcher.mock.calls[0];
  expect(url).toMatch(/\/meta\/catalog$/);
  expect(new Headers(init.headers).has('Authorization')).toBe(false);
});

it('loads commission exams without waiting on a stalled login session', async () => {
  const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ commission: 'TSPSC', exam_map: { 'GROUP 1 PRELIMS': { years: [2025] } } })));
  vi.stubGlobal('fetch', fetcher);
  render(<CatalogProvider><Probe /></CatalogProvider>);
  fireEvent.click(screen.getByRole('button', { name: 'Load exams' }));
  expect(await screen.findByText('GROUP 1 PRELIMS')).toBeInTheDocument();
  expect(sessionLookup).not.toHaveBeenCalled();
  expect(fetcher.mock.calls[0][0]).toMatch(/\/meta\/catalog\/commission\/TSPSC$/);
});

it('keeps the feed authenticated and preserves Premium denial', async () => {
  const fetcher = vi.fn().mockResolvedValue(new Response('{}', { status: 403 }));
  vi.stubGlobal('fetch', fetcher);
  render(<CatalogProvider><Probe /></CatalogProvider>);
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Load protected feed' })); });
  expect(screen.getByLabelText('Error')).toHaveTextContent('Premium');
  expect(tokenLookup).toHaveBeenCalled();
  const [url, init] = fetcher.mock.calls[0];
  expect(url).toMatch(/\/meta\/feed$/);
  expect(new Headers(init.headers).get('Authorization')).toBe('Bearer protected-feed-token');
});
