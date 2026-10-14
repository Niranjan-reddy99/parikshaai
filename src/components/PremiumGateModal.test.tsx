import { act, fireEvent, render, screen, waitFor, cleanup } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { savePendingPayment, readPendingPayment } from '../lib/paymentConfirmation';
import { PremiumGateModal } from './PremiumGateModal';
import { PremiumGateModal as MobilePremiumGateModal } from './PremiumGateModal.android';

const auth = vi.hoisted(() => ({ user: { uid: 'owner', email: 'owner@example.com' }, getApiToken: vi.fn(), refreshSubscription: vi.fn(), handleLogin: vi.fn() }));
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('../lib/razorpay', () => ({ loadRazorpayScript: vi.fn().mockResolvedValue(undefined) }));
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => false } }));
vi.mock('@capacitor/browser', () => ({ Browser: { open: vi.fn() } }));
const receipt = { plan: 'yearly' as const, razorpay_order_id: 'order1', razorpay_payment_id: 'payment1', razorpay_signature: 'signature1' };

beforeEach(() => {
  localStorage.clear();
  auth.user = { uid: 'owner', email: 'owner@example.com' };
  auth.getApiToken.mockReset().mockResolvedValue('inert-token');
  auth.refreshSubscription.mockReset().mockResolvedValue(undefined);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe.each([['desktop', PremiumGateModal], ['mobile web', MobilePremiumGateModal]] as const)('%s payment recovery', (_, Component) => {
  it('confirms a saved payment without opening checkout or creating another order', async () => {
    savePendingPayment('owner', receipt);
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ status: 'success', plan: 'yearly', expires_at: '2099-01-01' })));
    vi.stubGlobal('fetch', fetchMock);
    render(<Component freePaperLabel="One free paper" onClose={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: /Retry payment confirmation/i }));
    await screen.findByRole('heading', { name: 'Premium is active' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/payment\/verify$/);
    expect(auth.getApiToken).toHaveBeenCalledWith('owner');
    expect(readPendingPayment('owner')).toBeNull();
  });
  it('keeps a successful checkout receipt when confirmation fails; retries the same payment', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ order_id: 'order1', amount: 59900, currency: 'INR', key_id: 'inert-key' })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ detail: 'offline' }), { status: 503 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ status: 'success', plan: 'yearly', expires_at: '2099-01-01' })));
    vi.stubGlobal('fetch', fetchMock);
    window.Razorpay = class {
      constructor(private options: { handler: (response: typeof receipt) => void }) {}
      open() { this.options.handler(receipt); }
    } as unknown as Window['Razorpay'];
    render(<Component freePaperLabel="One free paper" onClose={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: /Pay ₹599 with Razorpay/i }));
    await screen.findByText(/Retry confirmation below; do not pay again/);
    expect(readPendingPayment('owner')).toEqual(receipt);
    fireEvent.click(screen.getByRole('button', { name: /Retry payment confirmation/i }));
    await screen.findByRole('heading', { name: 'Premium is active' });
    expect(fetchMock.mock.calls.filter(([url]) => url.endsWith('/payment/create-order'))).toHaveLength(1);
    const confirms = fetchMock.mock.calls.filter(([url]) => url.endsWith('/payment/verify'));
    expect(confirms).toHaveLength(2);
    expect(confirms[0][1].body).toBe(confirms[1][1].body);
  });
  it('does not show an old account confirmation on a newly signed-in account', async () => {
    savePendingPayment('owner', receipt);
    let resolve!: (value: Response) => void;
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(done => { resolve = done; })));
    const { rerender } = render(<Component freePaperLabel="One free paper" onClose={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: /Retry payment confirmation/i }));
    await waitFor(() => expect(resolve).toBeDefined());
    auth.user = { uid: 'other', email: 'other@example.com' };
    rerender(<Component freePaperLabel="One free paper" onClose={() => {}} />);
    await act(async () => resolve(new Response(JSON.stringify({ status: 'success', plan: 'yearly', expires_at: '2099-01-01' }))));
    expect(screen.queryByRole('heading', { name: 'Premium is active' })).toBeNull();
    expect(auth.refreshSubscription).not.toHaveBeenCalled();
  });
  it('does not present an expired old receipt as active premium or block a genuine renewal', async () => {
    savePendingPayment('owner', receipt);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ status: 'success', already_verified: true, plan: 'yearly', expires_at: '2020-01-01' }))));
    render(<Component freePaperLabel="One free paper" onClose={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: /Retry payment confirmation/i }));
    await screen.findByText(/membership has expired. Choose a new plan to renew/);
    expect(readPendingPayment('owner')).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Premium is active' })).toBeNull();
    expect(screen.getByRole('button', { name: /Pay ₹599 with Razorpay/i })).toBeEnabled();
  });
});
