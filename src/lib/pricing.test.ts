import { describe, it, expect } from 'vitest';
import { PREMIUM_PLANS } from './pricing';

describe('PREMIUM_PLANS', () => {
  it('paise amount matches the displayed rupee price for every plan', () => {
    // A mismatch here means the displayed price and the amount actually
    // charged via Razorpay/Play Billing have drifted apart — a real-money bug.
    for (const [key, plan] of Object.entries(PREMIUM_PLANS)) {
      const displayedRupees = Number(plan.price.replace(/[^\d]/g, ''));
      expect(plan.paise, `plan ${key}: paise should equal displayed price * 100`).toBe(displayedRupees * 100);
    }
  });

  it('every plan has the fields the checkout UI depends on', () => {
    for (const [key, plan] of Object.entries(PREMIUM_PLANS)) {
      expect(plan.label, key).toBeTruthy();
      expect(plan.price, key).toBeTruthy();
      expect(plan.cta, key).toBeTruthy();
      expect(plan.paise, key).toBeGreaterThan(0);
    }
  });
});
