import { beforeEach, describe, expect, it, vi } from 'vitest';
import { clearPendingPayment, confirmPayment, readPendingPayment, savePendingPayment } from './paymentConfirmation';

const receipt = { plan: 'yearly' as const, razorpay_order_id: 'order1', razorpay_payment_id: 'payment1', razorpay_signature: 'signature1' };
beforeEach(() => { localStorage.clear(); vi.unstubAllGlobals(); });

describe('payment confirmation recovery', () => {
  it('keeps each account receipt separate and removes only an acknowledged payment', () => {
    savePendingPayment('first', receipt);
    savePendingPayment('second', { ...receipt, razorpay_payment_id: 'payment2' });
    clearPendingPayment('first', { ...receipt, razorpay_payment_id: 'old-payment' });
    expect(readPendingPayment('first')).toEqual(receipt);
    clearPendingPayment('first', receipt);
    expect(readPendingPayment('first')).toBeNull();
    expect(readPendingPayment('second')?.razorpay_payment_id).toBe('payment2');
  });
  it('does not silently discard an unreadable saved receipt', () => {
    localStorage.setItem('pariksha_pending_payment_v1:first', 'broken');
    expect(() => readPendingPayment('first')).toThrow();
    expect(localStorage.getItem('pariksha_pending_payment_v1:first')).toBe('broken');
  });
  it('retries verification with the original receipt and never creates an order', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ status: 'success', plan: 'yearly', expires_at: '2099-01-01' })));
    vi.stubGlobal('fetch', fetchMock);
    await confirmPayment('https://test.invalid', 'inert-token', receipt);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe('https://test.invalid/payment/verify');
    expect(JSON.parse(options.body)).toMatchObject({ order_id: 'order1', payment_id: 'payment1' });
  });
  it('keeps receipt after a retryable backend failure and explains not to pay again', async () => {
    savePendingPayment('first', receipt);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ detail: 'temporarily unavailable' }), { status: 503 })));
    await expect(confirmPayment('https://test.invalid', 'inert-token', receipt)).rejects.toThrow('do not pay again');
    expect(readPendingPayment('first')).toEqual(receipt);
  });
  it('rejects a false success without an activation result', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ status: 'success' }))));
    await expect(confirmPayment('https://test.invalid', 'inert-token', receipt)).rejects.toThrow();
  });
});
