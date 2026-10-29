import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { MagazinesView } from './MagazinesView';
import type { AppUser } from '../types';
const request = vi.hoisted(() => vi.fn());
vi.mock('../lib/magazines', async importOriginal => ({ ...await importOriginal<typeof import('../lib/magazines')>(), magazineRequest: request }));
vi.mock('../supabase', () => ({ supabase: { auth: { getSession: vi.fn() } } }));
const issue = { slug: 'october-2026', title: 'October exam magazine', description: 'Original revision notes', issue_month: '2026-10-01', page_count: 10, sample_pages: 2 };
const user = { uid: 'reader', displayName: 'Learner' } as AppUser;
const signIn = vi.fn();
beforeEach(() => {
  localStorage.clear(); sessionStorage.clear(); signIn.mockClear(); request.mockReset();
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:personalised-page'), revokeObjectURL: vi.fn() }));
  request.mockImplementation((path: string) => {
    if (path === '/magazines') return Promise.resolve({ items: [issue] });
    if (path.endsWith('/access')) return Promise.resolve({ count: 1, required: 2, unlocked: false, code: '12345678-1234-1234-1234-123456789abc' });
    if (path.endsWith('?text=true')) return Promise.resolve('Accessible page text');
    return Promise.resolve(new Blob(['image'], { type: 'image/webp' }));
  });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); window.history.replaceState(null, '', '/'); });
it('lets guests preview only sample pages and has no PDF download', async () => {
  render(<MagazinesView user={null} onSignIn={signIn} />);
  await screen.findByRole('img');
  expect(screen.getByRole('region', { name: 'Sample reader' })).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: /download/i })).not.toBeInTheDocument();
  expect(screen.queryByRole('combobox', { name: 'Choose an issue' })).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Unlock full issue' })).toHaveAttribute('href', '#magazine-access');
  expect(screen.getByText(/Existing accounts do not count/)).not.toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
  expect(screen.getByRole('button', { name: 'Next page' })).toBeDisabled();
  expect(screen.getByRole('link', { name: /That’s the preview/ })).toHaveAttribute('href', '#magazine-access');
  expect(request.mock.calls.every(([path]) => !path.includes('/pages/'))).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: /Sign in to get/ }));
  expect(signIn).toHaveBeenCalledOnce();
  expect(sessionStorage.getItem('magazine-return-v1')).toContain('october-2026');
});
it('shows real server referral count without unlocking from a share click', async () => {
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: vi.fn().mockResolvedValue(undefined) } });
  render(<MagazinesView user={user} onSignIn={signIn} />);
  await screen.findByText('1 of 2 verified friends');
  fireEvent.click(screen.getByRole('button', { name: 'Copy invitation link' }));
  await screen.findByText(/Invitation link copied/);
  expect(screen.getByRole('region', { name: 'Sample reader' })).toBeInTheDocument();
  expect(request.mock.calls.some(([path, init]) => init?.method === 'POST')).toBe(false);
});
it('opens full pages only when server reports an unlock', async () => {
  const base = request.getMockImplementation()!;
  request.mockImplementation((path, init, kind) => path.endsWith('/access') ? Promise.resolve({ count: 2, required: 2, unlocked: true }) : base(path, init, kind));
  render(<MagazinesView user={user} onSignIn={signIn} />);
  await screen.findByRole('region', { name: 'Full magazine reader' });
  await waitFor(() => expect(request.mock.calls.some(([path]) => path.includes('/pages/1'))).toBe(true));
  expect(screen.getByRole('combobox', { name: 'Go to page' }).children).toHaveLength(10);
  expect(screen.queryByRole('button', { name: 'Copy invitation link' })).not.toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Unlock full issue' })).not.toBeInTheDocument();
});

it('shows issue selection only for multiple issues and resets preview navigation when switching', async () => {
  const base = request.getMockImplementation()!;
  const second = { ...issue, slug: 'september-2026', title: 'September exam magazine', sample_pages: 3 };
  request.mockImplementation((path, init, kind) => path === '/magazines' ? Promise.resolve({ items: [issue, second] }) : base(path, init, kind));
  render(<MagazinesView user={null} onSignIn={signIn} />);
  await screen.findByRole('img');
  fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
  fireEvent.change(screen.getByRole('combobox', { name: 'Choose an issue' }), { target: { value: second.slug } });
  await waitFor(() => expect(request).toHaveBeenCalledWith('/magazines/september-2026/sample/1', expect.anything(), 'blob'));
  expect(screen.getByRole('combobox', { name: 'Go to page' })).toHaveValue('1');
  expect(screen.getByRole('combobox', { name: 'Go to page' }).children).toHaveLength(3);
  expect(window.location.search).toBe('?issue=september-2026');
});
it('uses the same protected endpoint for accessible text and revokes page blobs', async () => {
  render(<MagazinesView user={null} onSignIn={signIn} />);
  await screen.findByRole('img');
  fireEvent.click(screen.getByRole('button', { name: 'Accessible text view' }));
  await screen.findByText('Accessible page text');
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:personalised-page');
  expect(request).toHaveBeenCalledWith('/magazines/october-2026/sample/1?text=true', expect.anything(), 'text');
});
it('shows a retryable service failure and never invents issues', async () => {
  request.mockRejectedValue(new Error('Magazine service unavailable'));
  render(<MagazinesView user={null} onSignIn={signIn} />);
  await screen.findByRole('alert');
  expect(screen.queryByRole('img')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Retry' })).toBeEnabled();
});
it('recovers from an image decode failure without losing page navigation', async () => {
  render(<MagazinesView user={null} onSignIn={signIn} />);
  fireEvent.error(await screen.findByRole('img'));
  expect(screen.getByRole('alert')).toHaveTextContent('This page image could not be displayed');
  fireEvent.click(screen.getByRole('button', { name: 'Retry page' }));
  await screen.findByRole('img');
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(request.mock.calls.filter(([path]) => path === '/magazines/october-2026/sample/1')).toHaveLength(2);
});
it('keeps preview reading independent of failed access checks and preserves the current page on retry', async () => {
  const base = request.getMockImplementation()!;
  let accessCalls = 0;
  request.mockImplementation((path, init, kind) => {
    if (path.endsWith('/access') && ++accessCalls === 1) return Promise.reject(new Error('Account check timed out'));
    return base(path, init, kind);
  });
  render(<MagazinesView user={user} onSignIn={signIn} />);
  await screen.findByRole('img');
  await screen.findByText(/Your free preview is still available/);
  fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
  await screen.findByRole('img');
  fireEvent.click(screen.getByRole('button', { name: 'Check unlock' }));
  await screen.findByText('1 of 2 verified friends');
  expect(screen.getByRole('combobox', { name: 'Go to page' })).toHaveValue('2');
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(request.mock.calls.filter(([path]) => path === '/magazines')).toHaveLength(1);
  expect(request.mock.calls.filter(([path]) => path === '/magazines/october-2026/sample/2')).toHaveLength(1);
});
it('resets to samples when another account opens the reader', async () => {
  const base = request.getMockImplementation()!;
  request.mockImplementation((path, init, kind) => path.endsWith('/access') ? Promise.resolve({ count: 2, required: 2, unlocked: true }) : base(path, init, kind));
  const view = render(<MagazinesView key="reader" user={user} onSignIn={signIn} />);
  await screen.findByRole('region', { name: 'Full magazine reader' });
  request.mockImplementation(base);
  view.rerender(<MagazinesView key="other" user={{ ...user, uid: 'other' }} onSignIn={signIn} />);
  await screen.findByText('1 of 2 verified friends');
  expect(screen.queryByRole('region', { name: 'Full magazine reader' })).not.toBeInTheDocument();
});

vi.mock('../lib/magazinePurchases', async importOriginal => ({ ...await importOriginal<typeof import('../lib/magazinePurchases')>(), MAGAZINE_SALES_ENABLED: false }));
