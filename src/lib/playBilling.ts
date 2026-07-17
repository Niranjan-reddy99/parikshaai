import { Capacitor, registerPlugin } from '@capacitor/core';
import { API_BASE, readApiError } from './api';
import type { PremiumPlanKey } from './pricing';

export const PLAY_BILLING_PRODUCT_IDS: Record<PremiumPlanKey, string> = {
  half_yearly: 'premium_6_months',
  yearly: 'premium_12_months',
};

interface PlayBillingProduct {
  productId: string;
  title?: string;
  description?: string;
  formattedPrice?: string;
  priceAmountMicros?: number;
  priceCurrencyCode?: string;
}

interface PlayBillingPurchase {
  orderId?: string;
  packageName: string;
  purchaseToken: string;
  purchaseTime?: number;
  purchaseState?: number;
  acknowledged?: boolean;
  products: string[];
}

interface PlayBillingPlugin {
  queryProducts(options: { productIds: string[] }): Promise<{ products: PlayBillingProduct[] }>;
  buyProduct(options: { productId: string }): Promise<{
    cancelled?: boolean;
    purchase?: PlayBillingPurchase & { pending?: boolean };
  }>;
  queryPurchases(): Promise<{ purchases: PlayBillingPurchase[] }>;
  finishPurchase(options: { purchaseToken: string; consume?: boolean }): Promise<void>;
}

export interface PlayBillingConfirmation {
  plan: PremiumPlanKey;
  expiresAt: string;
  paymentId: string;
}

const PlayBilling = registerPlugin<PlayBillingPlugin>('PlayBilling');

export function isPlayBillingAvailable() {
  return Capacitor.getPlatform() === 'android';
}

export async function getPlayBillingProducts() {
  if (!isPlayBillingAvailable()) return [];
  const { products } = await PlayBilling.queryProducts({
    productIds: Object.values(PLAY_BILLING_PRODUCT_IDS),
  });
  return products;
}

export async function purchasePlayPremium(
  plan: PremiumPlanKey,
  getApiToken: () => Promise<string | null>,
): Promise<PlayBillingConfirmation | null> {
  if (!isPlayBillingAvailable()) {
    throw new Error('Google Play Billing is available only in the Android app.');
  }

  const productId = PLAY_BILLING_PRODUCT_IDS[plan];
  const { products } = await PlayBilling.queryProducts({ productIds: [productId] });
  if (!products.some((product) => product.productId === productId)) {
    throw new Error(
      `Google Play did not return product ${productId}. Check that this in-app product is active in Play Console and that this build is installed through an internal/closed testing track.`,
    );
  }
  const result = await PlayBilling.buyProduct({ productId });
  if (result.cancelled) return null;
  if (result.purchase?.pending) {
    throw new Error('Your Google Play payment is pending. Premium will unlock after payment completes.');
  }
  const purchase = result.purchase;
  if (!purchase?.purchaseToken) {
    throw new Error('Google Play did not return a purchase token.');
  }

  const token = await getApiToken();
  if (!token) throw new Error('Please sign in before buying Premium.');

  const verifyRes = await fetch(`${API_BASE}/payment/google-play/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      plan,
      product_id: productId,
      purchase_token: purchase.purchaseToken,
      order_id: purchase.orderId || '',
      package_name: purchase.packageName,
    }),
  });

  if (!verifyRes.ok) {
    throw new Error(await readApiError(verifyRes, 'Google Play purchase verification failed'));
  }

  const verified = (await verifyRes.json()) as {
    plan?: PremiumPlanKey;
    expires_at?: string;
    payment_id?: string;
  };

  try {
    await PlayBilling.finishPurchase({
      purchaseToken: purchase.purchaseToken,
      consume: true,
    });
  } catch (error) {
    console.warn('Google Play purchase was verified, but finishing it failed.', error);
  }

  return {
    plan: verified.plan || plan,
    expiresAt: verified.expires_at || '',
    paymentId: verified.payment_id || purchase.orderId || purchase.purchaseToken.slice(0, 12),
  };
}
