import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { AppUser } from '../../types';
import type { RazorpayOptions } from '../../lib/razorpay';
import { BookletPurchaseCard } from './BookletPurchaseCard';
import { savedBookletReceipt, saveBookletReceipt } from '../../lib/magazinePurchases';
const request = vi.hoisted(() => vi.fn());
const script = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
vi.mock('../../lib/magazines', () => ({ magazineRequest: request, saveMagazineReturn: vi.fn() }));
vi.mock('../../lib/razorpay', () => ({ loadRazorpayScript: script }));
const user = { uid: 'reader', displayName: 'Test Reader', email: 'reader@example.test' } as AppUser;
const issue = { slug: 'october-2026', title: 'October booklet', description: '', issue_month: '2026-10-01', page_count: 44, sample_pages: 4 };
const purchase = { id: 'purchase1', magazine_slug: issue.slug, buyer_name: 'Test Reader', buyer_phone: '+919876543210', status: 'paid', download_state: 'pending' };
const receipt = { razorpay_order_id: 'order1', razorpay_payment_id: 'payment1', razorpay_signature: 'signature1' };
let options: RazorpayOptions | undefined;
let paid: boolean;
let failConfirmation: boolean;
beforeEach(() => {
  localStorage.clear(); request.mockReset(); script.mockClear(); options = undefined; paid = false; failConfirmation = false;
  vi.stubGlobal('Razorpay', vi.fn().mockImplementation(function (this: { open: () => void }, value: RazorpayOptions) { options = value; this.open = vi.fn(); }));
  request.mockImplementation(async (path: string, init?: RequestInit) => {
    if (path.endsWith('/purchase/confirm')) { if (failConfirmation) throw new Error('Database unavailable'); paid = true; return { status: 'success' }; }
    if (path.endsWith('/purchase/recover')) { paid = true; return { status: 'success' }; }
    if (path.includes('/download')) return { state: 'ready', url: 'https://storage.example.test/private-copy.pdf?token=fixture' };
    if (init?.method === 'POST') return { paid: false, purchase: { ...purchase, status: 'created' }, order_id: 'order1', amount: 4900, currency: 'INR', key_id: 'rzp_test_fixture' };
    return { price_paise: 4900, currency: 'INR', sale_ready: true, purchase: paid ? purchase : null };
  });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
async function checkout() {
  render(<BookletPurchaseCard issue={issue} user={user} onSignIn={vi.fn()} />);
  const buy = screen.getByRole('button', { name: /Checking purchase/ });
  await waitFor(() => expect(buy).toBeEnabled());
  fireEvent.change(screen.getByLabelText('Mobile number (optional)'), { target: { value: '9876543210' } });
  fireEvent.submit(buy.closest('form')!);
  await waitFor(() => expect(options).toBeDefined());
}
it('shows guest price and sign in without sending a purchase or auth request', () => {
  const signIn = vi.fn(); render(<BookletPurchaseCard issue={issue} user={null} onSignIn={signIn} />);
  fireEvent.click(screen.getByRole('button', { name: 'Sign in to buy for ₹49' }));
  expect(signIn).toHaveBeenCalledOnce(); expect(request).not.toHaveBeenCalled();
  expect(screen.queryByText(/invite two friends/i)).not.toBeInTheDocument();
});
it('uses the server price and booklet checkout, then confirms before showing a download', async () => {
  await checkout();
  expect(options).toMatchObject({ amount: 4900, notes: { product_type: 'magazine' }, prefill: { contact: purchase.buyer_phone } });
  expect(screen.queryByRole('button', { name: 'Get download link' })).not.toBeInTheDocument();
  await act(async () => { options!.handler(receipt); });
  await screen.findByRole('button', { name: 'Get download link' });
  expect(savedBookletReceipt(user.uid, issue.slug)).toBeNull();
  expect(request.mock.calls.some(([path]) => path === '/payment/verify' || path === '/payment/create-order')).toBe(false);
});
it('keeps a receipt and blocks another checkout when confirmation fails', async () => {
  failConfirmation = true; await checkout();
  await act(async () => { options!.handler(receipt); });
  await screen.findByRole('alert');
  expect(savedBookletReceipt(user.uid, issue.slug)).toEqual(receipt);
  expect(screen.getByRole('button', { name: 'Payment needs confirmation' })).toBeDisabled();
  failConfirmation = false;
  fireEvent.click(screen.getByRole('button', { name: 'Already paid? Check payment' }));
  await screen.findByRole('button', { name: 'Get download link' });
  expect(request.mock.calls.filter(([path, init]) => path.endsWith('/purchase') && init?.method === 'POST')).toHaveLength(1);
});
it('recovers a captured purchase after losing the browser receipt', async () => {
  render(<BookletPurchaseCard issue={issue} user={user} onSignIn={vi.fn()} />);
  const check = screen.getByRole('button', { name: 'Already paid? Check payment' });
  await waitFor(() => expect(check).toBeEnabled()); fireEvent.click(check);
  await screen.findByRole('button', { name: 'Get download link' });
  expect(request).toHaveBeenCalledWith('/magazines/october-2026/purchase/recover', expect.objectContaining({ method: 'POST' }));
});
it('delivers a signed original PDF only after a paid purchase', async () => {
  paid = true; render(<BookletPurchaseCard issue={issue} user={user} onSignIn={vi.fn()} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Get download link' }));
  const link = await screen.findByRole('link', { name: 'Download my PDF' });
  expect(link).toHaveAttribute('href', expect.stringContaining('https://storage.example.test/private-copy.pdf'));
  expect(link).toHaveAttribute('referrerpolicy', 'no-referrer');
});
it('restores pending booklet receipts independently of Premium receipts', async () => {
  localStorage.setItem('pariksha_pending_payment_v1:reader', 'premium-fixture');
  saveBookletReceipt('reader', issue.slug, receipt);
  render(<BookletPurchaseCard issue={issue} user={user} onSignIn={vi.fn()} />);
  await screen.findByRole('button', { name: 'Payment needs confirmation' });
  expect(localStorage.getItem('pariksha_pending_payment_v1:reader')).toBe('premium-fixture');
});

it('allows checkout without collecting a phone and shows the login email', async () => {
  render(<BookletPurchaseCard issue={issue} user={user} onSignIn={vi.fn()} />);
  const buy = screen.getByRole('button', { name: /Checking purchase/ });
  await waitFor(() => expect(buy).toBeEnabled());
  expect(screen.getByLabelText('Account email')).toHaveValue(user.email);
  expect(screen.getByLabelText('Mobile number (optional)')).not.toBeRequired();
  fireEvent.submit(buy.closest('form')!);
  await waitFor(() => expect(options).toBeDefined());
  const creation = request.mock.calls.find(([path, init]) => path.endsWith('/purchase') && init?.method === 'POST');
  expect(JSON.parse(creation![1].body)).toEqual({ name: user.displayName, phone: '' });
  expect(screen.queryByText(/printed on every page/)).not.toBeInTheDocument();
});
it('does not offer another payment after a paid download temporarily fails', async () => {
  paid = true;
  const regular = request.getMockImplementation()!;
  request.mockImplementation((path: string, init?: RequestInit) => path.includes('/download') ? Promise.reject(new Error('Temporarily unavailable; purchase saved')) : regular(path, init));
  render(<BookletPurchaseCard issue={issue} user={user} onSignIn={vi.fn()} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Get download link' }));
  await screen.findByRole('alert');
  expect(screen.queryByRole('button', { name: 'Buy PDF · ₹49' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Get download link' })).toBeEnabled();
});
