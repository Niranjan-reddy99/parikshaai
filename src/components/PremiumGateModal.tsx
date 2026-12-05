import { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Browser } from '@capacitor/browser';
import { Check, CreditCard, ExternalLink, RefreshCw, ShieldCheck, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { loadRazorpayScript, type RazorpaySuccessResponse } from '../lib/razorpay';
import { API_BASE } from '../lib/api';
import { PREMIUM_FEATURES, PREMIUM_OFFER, PREMIUM_PLANS, type PremiumPlanKey } from '../lib/pricing';
import { Chiluka } from './mascot/Chiluka';
import { Spinner } from './ui/Spinner';
import '../styles/play/bank.css';
import '../styles/play/premium.css';
import '../styles/play/premium-gate.css';

/* The "Choose your plan" popup shown when a free student opens a locked paper or a
   Premium feature. A bottom sheet on phone, a centred card on laptop. On the web,
   payment runs through Razorpay inline. In the native Android app (Play policy:
   reader-app model) the button opens parikshagpt.in/premium in the system browser,
   and "Check my subscription" refreshes the plan afterwards. Class prefix: pg-. */

const PREMIUM_WEBSITE_URL = 'https://parikshagpt.in/premium';

interface PremiumGateModalProps {
  freePaperLabel: string;
  initialPlan?: PremiumPlanKey;
  onClose: () => void;
}

interface PaymentConfirmation {
  plan: PremiumPlanKey;
  expiresAt: string;
  paymentId: string;
}

const PLAN_KEYS: PremiumPlanKey[] = ['yearly', 'half_yearly'];

function formatExpiry(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function PremiumGateModal({ freePaperLabel, initialPlan, onClose }: PremiumGateModalProps) {
  const isNativeApp = Capacitor.isNativePlatform();
  const { user, getApiToken, refreshSubscription, handleLogin } = useAuth();
  const [selectedPlan, setSelectedPlan] = useState<PremiumPlanKey>(initialPlan ?? 'yearly');
  const [checkingPayment, setCheckingPayment] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [successDetails, setSuccessDetails] = useState<PaymentConfirmation | null>(null);
  const plan = PREMIUM_PLANS[selectedPlan];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !loading) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [loading, onClose]);

  const handleUpgrade = async () => {
    if (!user) { handleLogin(); return; }
    setError('');
    if (isNativeApp) {
      const url = `${PREMIUM_WEBSITE_URL}?plan=${selectedPlan}&ref=android-app`;
      try {
        await Browser.open({ url, presentationStyle: 'popover' });
      } catch {
        window.open(url, '_blank');
      }
      return;
    }
    setLoading(true);
    try {
      await loadRazorpayScript();
      const token = await getApiToken();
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
          theme: { color: '#0f9f8c' },
          handler: async (response: RazorpaySuccessResponse) => {
            try {
              const verifyRes = await fetch(`${API_BASE}/payment/verify`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                body: JSON.stringify({
                  order_id: response.razorpay_order_id,
                  payment_id: response.razorpay_payment_id,
                  signature: response.razorpay_signature,
                  plan: selectedPlan,
                }),
              });
              if (!verifyRes.ok) throw new Error('Verification failed');
              const verified = (await verifyRes.json()) as { plan?: string; expires_at?: string };
              await refreshSubscription();
              setSuccessDetails({
                plan: selectedPlan,
                expiresAt: verified.expires_at || '',
                paymentId: response.razorpay_payment_id,
              });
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
      setError(e instanceof Error ? e.message : 'Payment failed. Please try again.');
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
    <div className="pg-backdrop" onClick={() => { if (!loading) onClose(); }}>
      <div
        className="pg-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="pg-title"
        onClick={(e) => e.stopPropagation()}
      >
        <button type="button" className="pg-close" onClick={onClose} aria-label="Close" disabled={loading}>
          <X size={18} />
        </button>

        {successDetails ? (
          <div className="pg-body pg-success">
            <Chiluka mood="cheer" size={104} />
            <h2 id="pg-title">Premium is active</h2>
            <p>Payment successful. Every paper and every Premium feature is now unlocked on this account.</p>
            <dl className="pg-receipt">
              <div><dt>Plan</dt><dd>{PREMIUM_PLANS[successDetails.plan].label}</dd></div>
              <div><dt>Valid till</dt><dd>{successDetails.expiresAt ? formatExpiry(successDetails.expiresAt) : 'Updated'}</dd></div>
              <div className="pg-receipt-wide"><dt>Payment ID</dt><dd className="pg-mono">{successDetails.paymentId}</dd></div>
            </dl>
            <button type="button" className="qb-btn pg-cta" onClick={onClose}>Start practising</button>
          </div>
        ) : (
          <>
            <div className="pg-scroll">
              <header className="pg-hero">
                <div className="pg-hero-copy">
                  <span className="pg-offer"><b>{PREMIUM_OFFER.discount}</b> {PREMIUM_OFFER.label}</span>
                  <h2 id="pg-title">Unlock every paper</h2>
                  <p>Your free plan includes {freePaperLabel}. Premium opens all of them, with an explanation for every question.</p>
                </div>
                <Chiluka mood="wave" size={86} className="pg-mascot" />
              </header>

              <div className="pg-body">
                <div className="pr-plans" role="radiogroup" aria-label="Plan">
                  {PLAN_KEYS.map((key) => {
                    const p = PREMIUM_PLANS[key];
                    const on = selectedPlan === key;
                    const months = key === 'yearly' ? 12 : 6;
                    return (
                      <button
                        key={key}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        className="pr-plan"
                        data-on={on || undefined}
                        onClick={() => setSelectedPlan(key)}
                      >
                        {key === 'yearly' && <span className="pr-ribbon">Best value</span>}
                        <span className="pr-radio" aria-hidden="true">{on && <Check size={13} />}</span>
                        <span className="pr-plan-copy">
                          <b>{p.label}</b>
                          <small>{months} months of full access · {p.savings}</small>
                        </span>
                        <span className="pr-plan-price">
                          <del>{p.originalPrice}</del>
                          <b>{p.price}</b>
                        </span>
                      </button>
                    );
                  })}
                </div>

                <ul className="pg-features">
                  {PREMIUM_FEATURES.map((text) => (
                    <li key={text}><span aria-hidden="true"><Check size={13} strokeWidth={3} /></span>{text}</li>
                  ))}
                </ul>

                {error && <p className="pg-error" role="alert">{error}</p>}
              </div>
            </div>

            <footer className="pg-foot">
              <button type="button" className="qb-btn pg-cta" disabled={loading} onClick={() => void handleUpgrade()}>
                {loading ? <><Spinner size={16} /> Opening payment…</>
                  : isNativeApp ? <><ExternalLink size={18} /> Pay {plan.price} on parikshagpt.in</>
                  : <><CreditCard size={18} /> Pay {plan.price} for {plan.label.toLowerCase()}</>}
              </button>
              {isNativeApp && (
                <button type="button" className="pg-check" disabled={checkingPayment} onClick={() => void handleCheckPayment()}>
                  {checkingPayment ? <><Spinner size={14} /> Checking…</> : <><RefreshCw size={14} /> Paid already? Check my subscription</>}
                </button>
              )}
              <div className="pg-foot-row">
                <span className="pg-trust"><ShieldCheck size={14} /> {isNativeApp ? 'Razorpay on parikshagpt.in' : 'Secure Razorpay payment'} · no auto-renewal</span>
                <button type="button" className="pg-free" onClick={onClose} disabled={loading}>Continue with free plan</button>
              </div>
            </footer>
          </>
        )}
      </div>
    </div>
  );
}
