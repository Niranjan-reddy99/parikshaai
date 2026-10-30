import { magazineRequest } from './magazines';
import type { RazorpaySuccessResponse } from './razorpay';

export const MAGAZINE_SALES_ENABLED = import.meta.env.VITE_MAGAZINE_SALES_ENABLED === 'true';
export interface BookletPurchase { id: string; magazine_slug: string; buyer_name: string; buyer_phone: string | null; delivery_kind?: 'r2' | 'personalised'; status: string; download_state: string }
export interface PurchaseStatus { price_paise: number; currency: string; sale_ready: boolean; delivery_mode?: 'r2' | 'personalised'; purchase: BookletPurchase | null }
export type BookletReceipt = RazorpaySuccessResponse;
const key = (uid: string, slug: string) => `booklet-payment-v1:${uid}:${slug}`;
export function savedBookletReceipt(uid: string, slug: string): BookletReceipt | null {
  const raw = localStorage.getItem(key(uid, slug));
  if (!raw) return null;
  const receipt = JSON.parse(raw) as BookletReceipt;
  if (!receipt?.razorpay_order_id || !receipt.razorpay_payment_id || !receipt.razorpay_signature) throw new Error('Saved payment needs confirmation. Use Check payment; do not pay again.');
  return receipt;
}
export function saveBookletReceipt(uid: string, slug: string, receipt: BookletReceipt) {
  localStorage.setItem(key(uid, slug), JSON.stringify(receipt));
}
export function clearBookletReceipt(uid: string, slug: string) { localStorage.removeItem(key(uid, slug)); }
export async function confirmBookletReceipt(slug: string, receipt: BookletReceipt, signal?: AbortSignal) {
  const result = await magazineRequest<{ status: string }>(`/magazines/${slug}/purchase/confirm`, {
    method: 'POST', signal, headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ order_id: receipt.razorpay_order_id, payment_id: receipt.razorpay_payment_id, signature: receipt.razorpay_signature }),
  });
  if (result.status !== 'success') throw new Error('Payment confirmation is pending. Check payment; do not pay again.');
}
