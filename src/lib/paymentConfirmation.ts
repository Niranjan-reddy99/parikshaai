import type { PremiumPlanKey } from './pricing';
import type { RazorpaySuccessResponse } from './razorpay';

export type PendingPayment = RazorpaySuccessResponse & { plan: PremiumPlanKey };
const key = (uid: string) => `pariksha_pending_payment_v1:${uid}`;

export function readPendingPayment(uid: string): PendingPayment | null {
  const raw = localStorage.getItem(key(uid));
  if (!raw) return null;
  const value = JSON.parse(raw) as PendingPayment;
  if (!value || !value.razorpay_order_id || !value.razorpay_payment_id || !value.razorpay_signature ||
      !['yearly', 'half_yearly'].includes(value.plan)) {
    throw new Error('Saved payment needs support review. Do not pay again.');
  }
  return value;
}

export function savePendingPayment(uid: string, payment: PendingPayment) {
  // No login token or card details. This is a receipt used only with authenticated verification.
  localStorage.setItem(key(uid), JSON.stringify(payment));
}

export function clearPendingPayment(uid: string, payment: PendingPayment) {
  const saved = readPendingPayment(uid);
  if (saved?.razorpay_payment_id === payment.razorpay_payment_id) localStorage.removeItem(key(uid));
}

export async function confirmPayment(
  apiBase: string, token: string, payment: PendingPayment,
): Promise<{ plan: PremiumPlanKey; expires_at: string }> {
  const response = await fetch(`${apiBase}/payment/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(15000),
    body: JSON.stringify({ order_id: payment.razorpay_order_id,
      payment_id: payment.razorpay_payment_id, signature: payment.razorpay_signature, plan: payment.plan }),
  });
  const result = await response.json();
  if (!response.ok || result.status !== 'success' ||
      !['yearly', 'half_yearly'].includes(result.plan) || !Number.isFinite(Date.parse(result.expires_at))) {
    throw new Error('Payment confirmation is pending. Retry confirmation below; do not pay again.');
  }
  return result;
}
