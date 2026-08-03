import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const queryProductsMock = vi.fn();
const buyProductMock = vi.fn();
const finishPurchaseMock = vi.fn();
const getPlatformMock = vi.fn();

vi.mock('@capacitor/core', () => ({
  Capacitor: { getPlatform: getPlatformMock },
  registerPlugin: () => ({
    queryProducts: queryProductsMock,
    buyProduct: buyProductMock,
    queryPurchases: vi.fn(),
    finishPurchase: finishPurchaseMock,
  }),
}));

beforeEach(() => {
  vi.resetModules();
  queryProductsMock.mockReset();
  buyProductMock.mockReset();
  finishPurchaseMock.mockReset();
  getPlatformMock.mockReset().mockReturnValue('android');
});

afterEach(() => {
  vi.unstubAllGlobals();
});

async function loadModule() {
  return import('./playBilling');
}

describe('isPlayBillingAvailable', () => {
  it('is true only on the android platform', async () => {
    getPlatformMock.mockReturnValue('android');
    const { isPlayBillingAvailable } = await loadModule();
    expect(isPlayBillingAvailable()).toBe(true);
  });

  it('is false on web or ios', async () => {
    getPlatformMock.mockReturnValue('web');
    const { isPlayBillingAvailable } = await loadModule();
    expect(isPlayBillingAvailable()).toBe(false);
  });
});

describe('getPlayBillingProducts', () => {
  it('returns an empty list off-android without querying', async () => {
    getPlatformMock.mockReturnValue('web');
    const { getPlayBillingProducts } = await loadModule();
    expect(await getPlayBillingProducts()).toEqual([]);
    expect(queryProductsMock).not.toHaveBeenCalled();
  });

  it('queries all known product ids on android', async () => {
    queryProductsMock.mockResolvedValue({ products: [{ productId: 'premium_6_months' }] });
    const { getPlayBillingProducts, PLAY_BILLING_PRODUCT_IDS } = await loadModule();
    const products = await getPlayBillingProducts();
    expect(queryProductsMock).toHaveBeenCalledWith({ productIds: Object.values(PLAY_BILLING_PRODUCT_IDS) });
    expect(products).toEqual([{ productId: 'premium_6_months' }]);
  });
});

describe('purchasePlayPremium', () => {
  const getApiToken = vi.fn().mockResolvedValue('user-token');

  beforeEach(() => {
    getApiToken.mockReset().mockResolvedValue('user-token');
  });

  it('throws off-android', async () => {
    getPlatformMock.mockReturnValue('web');
    const { purchasePlayPremium } = await loadModule();
    await expect(purchasePlayPremium('yearly', getApiToken)).rejects.toThrow('available only in the Android app');
  });

  it('throws when Play does not return the requested product', async () => {
    queryProductsMock.mockResolvedValue({ products: [] });
    const { purchasePlayPremium } = await loadModule();
    await expect(purchasePlayPremium('yearly', getApiToken)).rejects.toThrow('did not return product premium_12_months');
  });

  it('returns null when the user cancels the purchase', async () => {
    queryProductsMock.mockResolvedValue({ products: [{ productId: 'premium_12_months' }] });
    buyProductMock.mockResolvedValue({ cancelled: true });
    const { purchasePlayPremium } = await loadModule();
    expect(await purchasePlayPremium('yearly', getApiToken)).toBeNull();
  });

  it('throws for a pending purchase', async () => {
    queryProductsMock.mockResolvedValue({ products: [{ productId: 'premium_12_months' }] });
    buyProductMock.mockResolvedValue({ purchase: { pending: true } });
    const { purchasePlayPremium } = await loadModule();
    await expect(purchasePlayPremium('yearly', getApiToken)).rejects.toThrow('payment is pending');
  });

  it('throws when the purchase has no token', async () => {
    queryProductsMock.mockResolvedValue({ products: [{ productId: 'premium_12_months' }] });
    buyProductMock.mockResolvedValue({ purchase: {} });
    const { purchasePlayPremium } = await loadModule();
    await expect(purchasePlayPremium('yearly', getApiToken)).rejects.toThrow('did not return a purchase token');
  });

  it('throws when the caller has no API token (not signed in)', async () => {
    queryProductsMock.mockResolvedValue({ products: [{ productId: 'premium_12_months' }] });
    buyProductMock.mockResolvedValue({ purchase: { purchaseToken: 'tok', packageName: 'in.parikshagpt.app' } });
    getApiToken.mockResolvedValue(null);
    const { purchasePlayPremium } = await loadModule();
    await expect(purchasePlayPremium('yearly', getApiToken)).rejects.toThrow('Please sign in');
  });

  it('throws with the server error when verification fails', async () => {
    queryProductsMock.mockResolvedValue({ products: [{ productId: 'premium_12_months' }] });
    buyProductMock.mockResolvedValue({ purchase: { purchaseToken: 'tok', packageName: 'in.parikshagpt.app' } });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ detail: 'bad token' }), { status: 400 })));
    const { purchasePlayPremium } = await loadModule();
    await expect(purchasePlayPremium('yearly', getApiToken)).rejects.toThrow('bad token');
  });

  it('returns a confirmation on success and finishes the purchase', async () => {
    queryProductsMock.mockResolvedValue({ products: [{ productId: 'premium_12_months' }] });
    buyProductMock.mockResolvedValue({
      purchase: { purchaseToken: 'tok', packageName: 'in.parikshagpt.app', orderId: 'order1' },
    });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
      plan: 'yearly', expires_at: '2025-01-01', payment_id: 'pay_1',
    }), { status: 200 })));
    finishPurchaseMock.mockResolvedValue(undefined);

    const { purchasePlayPremium } = await loadModule();
    const result = await purchasePlayPremium('yearly', getApiToken);

    expect(result).toEqual({ plan: 'yearly', expiresAt: '2025-01-01', paymentId: 'pay_1' });
    expect(finishPurchaseMock).toHaveBeenCalledWith({ purchaseToken: 'tok', consume: true });
  });

  it('still returns a confirmation even if finishing the purchase fails', async () => {
    queryProductsMock.mockResolvedValue({ products: [{ productId: 'premium_12_months' }] });
    buyProductMock.mockResolvedValue({
      purchase: { purchaseToken: 'tok', packageName: 'in.parikshagpt.app', orderId: 'order1' },
    });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
      plan: 'yearly', expires_at: '2025-01-01', payment_id: 'pay_1',
    }), { status: 200 })));
    finishPurchaseMock.mockRejectedValue(new Error('finish failed'));
    vi.spyOn(console, 'warn').mockImplementation(() => {});

    const { purchasePlayPremium } = await loadModule();
    const result = await purchasePlayPremium('yearly', getApiToken);
    expect(result?.paymentId).toBe('pay_1');
  });
});
