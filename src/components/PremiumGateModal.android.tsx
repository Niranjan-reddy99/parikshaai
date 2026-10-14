import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { loadRazorpayScript, type RazorpaySuccessResponse } from '../lib/razorpay';
import { readPendingPayment, savePendingPayment, clearPendingPayment, confirmPayment, type PendingPayment } from '../lib/paymentConfirmation';
import { API_BASE } from '../lib/api';
import { Capacitor } from '@capacitor/core';
import { Browser } from '@capacitor/browser';
import { PREMIUM_FEATURES, PREMIUM_OFFER, PREMIUM_PLANS, type PremiumPlanKey } from '../lib/pricing';
import { Spinner } from './ui/Spinner';

const PREMIUM_WEBSITE_URL = 'https://parikshagpt.in/premium';

async function openInExternalBrowser(url: string) {
  if (Capacitor.isNativePlatform()) {
    await Browser.open({ url, presentationStyle: 'popover' });
  } else {
    window.open(url, '_blank');
  }
}

interface PremiumGateModalProps {
  freePaperLabel: string;
  initialPlan?: PremiumPlanKey;
  onClose: () => void;
}

function CheckIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polyline points="20 6 9 17 4 12" />
    </svg>
  );
}

interface PaymentConfirmation {
  plan: PremiumPlanKey;
  expiresAt: string;
  paymentId: string;
}

function formatExpiry(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function PremiumGateModal({ freePaperLabel, initialPlan, onClose }: PremiumGateModalProps) {
  const isNativeAndroid = Capacitor.isNativePlatform();
  const { user, getApiToken, refreshSubscription, handleLogin } = useAuth();
  const [selectedPlan, setSelectedPlan] = useState<PremiumPlanKey>(initialPlan ?? 'yearly');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [successDetails, setSuccessDetails] = useState<PaymentConfirmation | null>(null);
  const [hoverClose, setHoverClose] = useState(false);
  const [checkingPayment, setCheckingPayment] = useState(false);

  const pending = useRef<PendingPayment | null>(null);
  const activeUid = useRef(user?.uid);
  activeUid.current = user?.uid;
  const [hasPendingPayment, setHasPendingPayment] = useState(false);
  const [receiptUnavailable, setReceiptUnavailable] = useState(false);
  useEffect(() => {
    pending.current = null;
    setSuccessDetails(null);
    setError('');
    setReceiptUnavailable(false);
    try {
      pending.current = user ? readPendingPayment(user.uid) : null;
      setHasPendingPayment(!!pending.current);
    } catch {
      setReceiptUnavailable(true);
      setError('Saved payment could not be read. Contact support before making another purchase.');
    }
  }, [user?.uid]);

  const verifyPending = async (uid: string, payment: PendingPayment) => {
    const token = await getApiToken(uid);
    if (!token || activeUid.current !== uid) throw new Error('Sign in to the account used for this payment to confirm it.');
    const verified = await confirmPayment(API_BASE, token, payment);
    // Remove only this account's acknowledged receipt. Never apply its result to another account.
    try { clearPendingPayment(uid, payment); } catch { /* A retained receipt is safe to replay. */ }
    if (activeUid.current !== uid) return;
    pending.current = null;
    setHasPendingPayment(false);
    await refreshSubscription();
    if (activeUid.current !== uid) return;
    if (Date.parse(verified.expires_at) <= Date.now()) {
      setError('This payment was already confirmed and its membership has expired. Choose a new plan to renew.');
      return;
    }
    setSuccessDetails({ plan: verified.plan, expiresAt: verified.expires_at, paymentId: payment.razorpay_payment_id });
  };

  const handleUpgrade = async () => {
    if (!user) { handleLogin(); return; }
    if (isNativeAndroid) {
      await openInExternalBrowser(`${PREMIUM_WEBSITE_URL}?plan=${selectedPlan}&ref=android-app`);
      return;
    }
    if (receiptUnavailable) return;
    const owner = user.uid;
    setError('');
    setLoading(true);
    try {
      const receipt = pending.current || readPendingPayment(owner);
      if (receipt) {
        await verifyPending(owner, receipt);
        return;
      }
      await loadRazorpayScript();
      const token = await getApiToken(owner);
      if (!token) throw new Error('Not authenticated');

      const orderRes = await fetch(`${API_BASE}/payment/create-order`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ plan: selectedPlan }),
      });
      if (!orderRes.ok) {
        const msg = await orderRes.text().catch(() => 'Order creation failed');
        throw new Error(msg);
      }
      const { order_id, amount, currency, key_id } = (await orderRes.json()) as {
        order_id: string; amount: number; currency: string; key_id: string;
      };

      if (activeUid.current !== owner) throw new Error('Account changed. Sign in again before starting checkout.');
      await new Promise<void>((resolve, reject) => {
        const rzp = new window.Razorpay({
          key: key_id,
          amount,
          currency,
          name: 'ParikshaGPT',
          description: `${PREMIUM_PLANS[selectedPlan].label} Premium`,
          order_id,
          prefill: {
            name: user.displayName ?? undefined,
            email: user.email ?? undefined,
          },
          theme: { color: '#2563eb' },
          handler: async (response: RazorpaySuccessResponse) => {
            try {
              const payment: PendingPayment = { ...response, plan: selectedPlan };
              if (activeUid.current === owner) {
                pending.current = payment;
                setHasPendingPayment(true);
              }
              try { savePendingPayment(owner, payment); } catch { /* Keep in memory and still confirm with the server. */ }
              await verifyPending(owner, payment);
              resolve();
            } catch (e) {
              reject(e instanceof Error ? e : new Error(String(e)));
            }
          },
          modal: {
            ondismiss: () => {
              setLoading(false);
              resolve();
            },
          },
        });
        rzp.open();
      });
    } catch (e) {
      setError(pending.current ? 'Payment confirmation is pending. Retry confirmation below; do not pay again.' : e instanceof Error ? e.message : 'Payment could not be started. Please try again.');
    } finally {
      setLoading(false);
    }
  };


  const handleCheckPayment = async () => {
    setCheckingPayment(true);
    try {
      await refreshSubscription();
      onClose();
    } finally {
      setCheckingPayment(false);
    }
  };

  return (
    <div
      className="premium-modal-backdrop"
      onClick={onClose}
      style={{
        position: 'fixed', inset: 0, zIndex: 1000,
        background: 'rgba(0,0,0,0.52)',
        backdropFilter: 'blur(6px)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}
    >
      <div
        className="premium-modal-panel"
        onClick={e => e.stopPropagation()}
        style={{
          background: 'var(--bg)',
          borderRadius: 20,
          maxWidth: 460,
          width: '100%',
          boxShadow: '0 24px 64px rgba(0,0,0,0.24)',
          border: '1px solid var(--border)',
          position: 'relative',
        }}
      >
        {/* Close */}
        <button
          className="app-button app-icon-button"
          onClick={onClose}
          onMouseEnter={() => setHoverClose(true)}
          onMouseLeave={() => setHoverClose(false)}
          aria-label="Close"
          style={{
            position: 'absolute', top: 14, right: 14,
            width: 36, height: 36, minWidth: 36, borderRadius: '50%',
            background: hoverClose ? 'var(--bg-alt)' : 'transparent',
            border: '1px solid var(--border)',
            cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
            color: 'var(--text-tert)', transition: 'all 0.12s',
          }}
        >
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M18 6 6 18M6 6l12 12" />
          </svg>
        </button>

        <div className="premium-modal-scroll">
          {/* Header */}
          <div className="premium-modal-header" style={{ textAlign: 'center', marginBottom: 22 }}>
            <div className="premium-modal-hero-icon" style={{
              width: 56, height: 56, borderRadius: '50%',
              background: 'linear-gradient(135deg, #2563eb, #0f9f8c)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              margin: '0 auto 14px',
              boxShadow: '0 8px 24px rgba(37,99,235,0.24)',
            }}>
              <svg width="24" height="24" viewBox="0 0 24 24" fill="white" stroke="none" aria-hidden="true">
                <path d="M12 2L15.09 8.26L22 9.27L17 14.14L18.18 21.02L12 17.77L5.82 21.02L7 14.14L2 9.27L8.91 8.26L12 2Z" />
              </svg>
            </div>
            <h2 style={{ fontSize: 20, fontWeight: 800, color: 'var(--text)', margin: '0 0 8px', letterSpacing: '-0.3px' }}>
              {successDetails ? 'Premium is active' : hasPendingPayment ? 'Confirm your payment' : 'Choose your Premium plan'}
            </h2>
            <p style={{ fontSize: 13, color: 'var(--text-sec)', margin: 0, lineHeight: 1.6 }}>
              {successDetails ? (
                <>Thank you for upgrading. Your ParikshaGPT Premium access is ready on this account.</>
              ) : (
                <>
                  Free plan includes <strong style={{ color: 'var(--text)' }}>{freePaperLabel}</strong> only.
                  Upgrade for <strong style={{ color: 'var(--text)' }}>all locked papers</strong>, unlimited bookmarks,
                  and saved attempt history across every exam.
                </>
              )}
            </p>
          </div>

          {!successDetails && !hasPendingPayment && (
            <>
              <div className="premium-modal-offer" style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                marginBottom: 12,
                padding: '10px 12px',
                border: '1px solid rgba(20, 184, 166, 0.24)',
                borderRadius: 12,
                background: 'linear-gradient(135deg, rgba(20, 184, 166, 0.12), rgba(37, 99, 235, 0.08))',
              }}>
                <span style={{ fontSize: 12, fontWeight: 800, color: 'var(--text)' }}>{PREMIUM_OFFER.label}</span>
                <strong style={{
                  flexShrink: 0,
                  fontSize: 11,
                  color: '#0f766e',
                  background: 'rgba(20, 184, 166, 0.16)',
                  borderRadius: 999,
                  padding: '4px 8px',
                }}>{PREMIUM_OFFER.discount}</strong>
              </div>
              {/* Plan picker */}
              <div className="premium-modal-plan-picker" style={{ display: 'flex', gap: 10, marginBottom: 18 }}>
                {(Object.entries(PREMIUM_PLANS) as [PremiumPlanKey, typeof PREMIUM_PLANS[PremiumPlanKey]][]).map(([key, p]) => (
                  <button
                    className="premium-plan-option app-card-interactive"
                    key={key}
                    onClick={() => setSelectedPlan(key)}
                    style={{
                      flex: 1, padding: '12px 10px', borderRadius: 12, cursor: 'pointer',
                      border: selectedPlan === key
                        ? '2px solid var(--blue)'
                        : '2px solid var(--border)',
                      background: selectedPlan === key ? 'var(--blue-soft)' : 'var(--bg-alt)',
                      textAlign: 'center', transition: 'all 0.15s', fontFamily: 'inherit',
                    }}
                  >
                    <div className="premium-plan-label" style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-sec)', marginBottom: 3, textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                      {p.label}
                    </div>
                    <div className="premium-plan-original" style={{ fontSize: 12, color: 'var(--text-tert)', textDecoration: 'line-through', marginBottom: 2 }}>
                      {p.originalPrice}
                    </div>
                    <div className="premium-plan-price" style={{ fontSize: 20, fontWeight: 800, color: selectedPlan === key ? 'var(--blue)' : 'var(--text)' }}>
                      {p.price}
                    </div>
                    <div className="premium-plan-subtext" style={{ fontSize: 11, color: 'var(--text-tert)', marginTop: 2 }}>
                      {p.subtext} · {p.savings}
                    </div>
                    <div className="premium-plan-badge" style={{
                      marginTop: 5, fontSize: 10, fontWeight: 800, color: '#16a34a',
                      background: 'var(--green-soft)', borderRadius: 999, padding: '3px 7px', display: 'inline-block',
                    }}>
                      {(p.badge || p.discountLabel).toUpperCase()} · {p.discountLabel.toUpperCase()}
                    </div>
                  </button>
                ))}
              </div>

              {/* Feature list */}
              <div className="premium-modal-features" style={{ marginBottom: 18 }}>
                {PREMIUM_FEATURES.map((text) => (
                  <div className="premium-modal-feature" key={text} style={{ display: 'flex', alignItems: 'flex-start', gap: 10, marginBottom: 8 }}>
                    <span style={{ flexShrink: 0, marginTop: 1, color: '#16a34a', display: 'flex' }}>
                      <CheckIcon />
                    </span>
                    <span style={{ fontSize: 13, color: 'var(--text-sec)', lineHeight: 1.5 }}>{text}</span>
                  </div>
                ))}
                <div className="premium-modal-more-features">Plus all Premium benefits</div>
              </div>
            </>
          )}

          {/* Error */}
          {error && (
            <div style={{
              marginBottom: 12, padding: '10px 14px', borderRadius: 8,
              background: 'rgba(220,38,38,0.1)', border: '1px solid rgba(220,38,38,0.25)',
              fontSize: 13, color: '#b91c1c',
            }}>
              {error}
            </div>
          )}
        </div>

        {/* CTA */}
        <div className="premium-modal-actions">
        {successDetails ? (
          <>
            <div style={{
              padding: 16, borderRadius: 12,
              background: 'var(--green-soft)', border: '1px solid rgba(16,185,129,0.25)',
              marginBottom: 12,
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                <span style={{ color: '#16a34a', display: 'flex' }}><CheckIcon /></span>
                <span style={{ fontSize: 14, fontWeight: 800, color: '#15803d' }}>
                  Payment successful. All premium papers are unlocked.
                </span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div>
                  <div style={{ fontSize: 10.5, fontWeight: 800, color: 'var(--text-tert)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Plan</div>
                  <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--text)' }}>{PREMIUM_PLANS[successDetails.plan].label}</div>
                </div>
                <div>
                  <div style={{ fontSize: 10.5, fontWeight: 800, color: 'var(--text-tert)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Valid till</div>
                  <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--text)' }}>{successDetails.expiresAt ? formatExpiry(successDetails.expiresAt) : 'Updated'}</div>
                </div>
                <div style={{ gridColumn: '1 / -1' }}>
                  <div style={{ fontSize: 10.5, fontWeight: 800, color: 'var(--text-tert)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Payment ID</div>
                  <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-sec)', fontFamily: 'var(--font-mono)', wordBreak: 'break-all' }}>
                    {successDetails.paymentId}
                  </div>
                </div>
              </div>
            </div>
            <button
              className="app-button app-button-primary"
              onClick={onClose}
              style={{
                width: '100%', minHeight: 48,
                background: 'linear-gradient(135deg, #2563eb, #0f9f8c)',
                border: 'none', borderRadius: 10,
                fontSize: 15, fontWeight: 800,
                color: 'white', cursor: 'pointer', fontFamily: 'inherit',
                boxShadow: '0 4px 16px rgba(37,99,235,0.28)',
                marginBottom: 10,
              }}
            >
              Continue to ParikshaGPT
            </button>
          </>
        ) : (
          <>
            <button
              className="app-button app-button-primary"
              disabled={loading || receiptUnavailable}
              style={{
                width: '100%', padding: '0 16px', minHeight: 48,
                background: loading ? 'var(--bg-alt)' : 'linear-gradient(135deg, #2563eb, #0f9f8c)',
                border: 'none', borderRadius: 10,
                fontSize: 15, fontWeight: 700,
                color: loading ? 'var(--text-sec)' : 'white',
                cursor: loading ? 'not-allowed' : 'pointer', fontFamily: 'inherit',
                boxShadow: loading ? 'none' : '0 4px 16px rgba(37,99,235,0.28)',
                marginBottom: 10,
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                transition: 'all 0.15s',
              }}
              onClick={() => void handleUpgrade()}
            >
              {loading ? (
                <>
                  <Spinner size={16} />
                  Processing…
                </>
              ) : isNativeAndroid ? (
                <>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" x2="21" y1="14" y2="3"/>
                  </svg>
                  Pay {PREMIUM_PLANS[selectedPlan].price} on Website (Razorpay)
                </>
              ) : (
                <>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <rect width="20" height="14" x="2" y="5" rx="2"/><path d="M2 10h20"/>
                  </svg>
                  {hasPendingPayment ? 'Retry payment confirmation' : `Pay ${PREMIUM_PLANS[selectedPlan].price} with Razorpay`}
                </>
              )}
            </button>

            {isNativeAndroid && (
              <button
                className="app-button"
                disabled={checkingPayment}
                onClick={() => void handleCheckPayment()}
                style={{
                  width: '100%', padding: '10px 16px', minHeight: 44,
                  background: 'var(--bg-alt)', border: '1px solid var(--border)', borderRadius: 10,
                  fontSize: 13, fontWeight: 600, color: 'var(--text-sec)',
                  cursor: checkingPayment ? 'wait' : 'pointer', fontFamily: 'inherit',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                  marginBottom: 8,
                  opacity: checkingPayment ? 0.7 : 1,
                }}
              >
                {checkingPayment ? (
                  <>
                    <Spinner size={13} />
                    Checking…
                  </>
                ) : (
                  <>
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="20 6 9 17 4 12"/>
                    </svg>
                    Done — Check my subscription
                  </>
                )}
              </button>
            )}
          </>
        )}

        {!successDetails && (
          <button
            className="app-button"
            onClick={onClose}
            style={{
              width: '100%', padding: '0 16px',
              background: 'none', border: 'none',
              fontSize: 13, color: 'var(--text-tert)',
              cursor: 'pointer', fontFamily: 'inherit',
            }}
          >
            Continue with free plan
          </button>
        )}

        <p style={{ textAlign: 'center', fontSize: 11, color: 'var(--text-tert)', margin: '8px 0 0' }}>
          {isNativeAndroid
            ? 'Payment via Razorpay on parikshagpt.in · No auto-renewal'
            : 'Secured by Razorpay · No auto-renewal · Fixed-duration access'}
        </p>
        </div>
      </div>
    </div>
  );
}
