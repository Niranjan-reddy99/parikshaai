import { useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Browser } from '@capacitor/browser';
import { Check, CreditCard, ExternalLink, Mail, RefreshCw, ShieldCheck, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { loadRazorpayScript, type RazorpayFailure, type RazorpaySuccessResponse } from '../lib/razorpay';
import { API_BASE } from '../lib/api';
import { phCapture } from '../lib/posthog';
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
   and "Check my subscription" refreshes the plan afterwards. Class prefix: pg-.

   Analytics (PostHog, no personal data): paywall_viewed, checkout_opened,
   checkout_dismissed, checkout_failed, payment_success, checkout_exit_reason. */

const PREMIUM_WEBSITE_URL = 'https://parikshagpt.in/premium';
const SUPPORT_EMAIL = 'support@parikshagpt.in';

interface PremiumGateModalProps {
  freePaperLabel: string;
  initialPlan?: PremiumPlanKey;
  /** Where the popup was opened from (the current view), for analytics only. */
  source?: string;
  /** Live question count from the catalog; hidden when unknown. */
  totalQuestions?: number;
  /**
   * Set when a free student arrives from a public topic page (/questions/...), where they
   * already had that topic's free questions: the popup then speaks about that topic.
   */
  topicOffer?: TopicOffer;
  /** With topicOffer: takes the student back to the topic page's free questions. */
  onBackToFree?: () => void;
  onClose: () => void;
}

export interface TopicOffer {
  topic: string;
  /** Questions in the topic; null when unknown. */
  total: number | null;
  /** Questions the topic page showed for free; null when unknown. */
  free: number | null;
}

/** Heading and line of the popup for a student who came from a topic page. */
export function topicOfferCopy({ topic, total, free }: TopicOffer): { title: string; line: string } {
  const all = total ? `all ${total.toLocaleString('en-IN')} ${topic} questions` : `every ${topic} question`;
  const title = total ? `Unlock all ${total.toLocaleString('en-IN')} ${topic} questions` : `Unlock every ${topic} question`;
  const sample = free ? `The ${free} questions on the topic page were the free sample. ` : '';
  return {
    title,
    line: `${sample}Premium opens ${all}, plus every other topic and every paper, each with an explanation.`,
  };
}

interface PaymentConfirmation {
  plan: PremiumPlanKey;
  expiresAt: string;
  paymentId: string;
}

type ExitReason = 'price' | 'payment' | 'try_free' | 'looking';

const EXIT_REASONS: Array<{ key: ExitReason; label: string }> = [
  { key: 'price', label: 'Price feels high' },
  { key: 'payment', label: 'Payment did not work' },
  { key: 'try_free', label: 'I want to try the free paper first' },
  { key: 'looking', label: 'Just checking' },
];

const TOPIC_EXIT_REASONS: Array<{ key: ExitReason; label: string }> = EXIT_REASONS.map((r) =>
  r.key === 'try_free' ? { ...r, label: 'I want to try more free questions first' } : r,
);

const PLAN_KEYS: PremiumPlanKey[] = ['yearly', 'half_yearly'];

/* An error whose message is already written for the student. */
class FriendlyError extends Error {
  constructor(message: string, readonly stage: string) {
    super(message);
  }
}

function formatExpiry(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function PremiumGateModal({ freePaperLabel, initialPlan, source, totalQuestions, topicOffer, onBackToFree, onClose }: PremiumGateModalProps) {
  const isNativeApp = Capacitor.isNativePlatform();
  const { user, getApiToken, refreshSubscription, handleLogin } = useAuth();
  const [selectedPlan, setSelectedPlan] = useState<PremiumPlanKey>(initialPlan ?? 'yearly');
  const [checkingPayment, setCheckingPayment] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [successDetails, setSuccessDetails] = useState<PaymentConfirmation | null>(null);
  const [askExit, setAskExit] = useState(false);
  const [exitReason, setExitReason] = useState<ExitReason | null>(null);
  const viewedRef = useRef(false);
  const plan = PREMIUM_PLANS[selectedPlan];

  useEffect(() => {
    if (viewedRef.current) return;
    viewedRef.current = true;
    phCapture('paywall_viewed', {
      surface: 'popup',
      source: source ?? 'unknown',
      plan: initialPlan ?? 'yearly',
      native: isNativeApp,
      ...(topicOffer ? { topic: topicOffer.topic, topic_total: topicOffer.total } : {}),
    });
  }, [source, initialPlan, isNativeApp, topicOffer]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !loading) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [loading, onClose]);

  const handleUpgrade = async () => {
    if (!user) { handleLogin(); return; }
    setError('');
    setAskExit(false);
    setExitReason(null);
    if (isNativeApp) {
      phCapture('checkout_opened', { plan: selectedPlan, surface: 'popup', native: true });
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
      try {
        await loadRazorpayScript();
      } catch {
        throw new FriendlyError('The payment window could not load. Check your internet and try again.', 'script');
      }
      const token = await getApiToken();
      if (!token) throw new FriendlyError('Please sign in again, then try once more.', 'auth');

      const orderRes = await fetch(`${API_BASE}/payment/create-order`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ plan: selectedPlan }),
      }).catch(() => null);
      if (!orderRes || !orderRes.ok) {
        throw new FriendlyError('We could not start the payment. Please try again in a minute.', `order_${orderRes?.status ?? 'network'}`);
      }
      const { order_id, amount, currency, key_id } = (await orderRes.json()) as {
        order_id: string; amount: number; currency: string; key_id: string;
      };

      phCapture('checkout_opened', { plan: selectedPlan, surface: 'popup', source: source ?? 'unknown' });

      await new Promise<void>((resolve, reject) => {
        let paid = false;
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
            paid = true;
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
              if (!verifyRes.ok) throw new Error(`verify ${verifyRes.status}`);
              const verified = (await verifyRes.json()) as { plan?: string; expires_at?: string };
              await refreshSubscription();
              phCapture('payment_success', { plan: selectedPlan, surface: 'popup', source: source ?? 'unknown' });
              setSuccessDetails({
                plan: selectedPlan,
                expiresAt: verified.expires_at || '',
                paymentId: response.razorpay_payment_id,
              });
              resolve();
            } catch {
              reject(new FriendlyError(
                `Your payment went through, but we could not switch Premium on yet. Please do not pay again. Email ${SUPPORT_EMAIL} with payment ID ${response.razorpay_payment_id} and we will turn it on.`,
                'verify',
              ));
            }
          },
          modal: {
            ondismiss: () => {
              if (paid) return;
              phCapture('checkout_dismissed', { plan: selectedPlan, surface: 'popup' });
              setAskExit(true);
              setLoading(false);
              resolve();
            },
          },
        });
        rzp.on?.('payment.failed', (res: RazorpayFailure) => {
          // Razorpay keeps its window open so the student can retry; we only record why.
          phCapture('checkout_failed', {
            plan: selectedPlan,
            stage: 'razorpay',
            code: res.error?.code,
            reason: res.error?.reason,
            step: res.error?.step,
          });
        });
        rzp.open();
      });
    } catch (e) {
      const friendly = e instanceof FriendlyError;
      const stage = friendly ? e.stage : 'unknown';
      phCapture('checkout_failed', { plan: selectedPlan, stage });
      setError(friendly ? e.message : 'Payment could not start. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const chooseExitReason = (reason: ExitReason) => {
    setExitReason(reason);
    phCapture('checkout_exit_reason', { reason, plan: selectedPlan, surface: 'popup' });
    if (reason === 'price') setSelectedPlan('half_yearly');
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

  const proof = totalQuestions && totalQuestions > 0
    ? `Premium opens all ${totalQuestions.toLocaleString('en-IN')}+ questions from official papers, each with an explanation.`
    : 'Premium opens all of them, with an explanation for every question.';
  const topicCopy = topicOffer ? topicOfferCopy(topicOffer) : null;
  const exitReasons = topicOffer ? TOPIC_EXIT_REASONS : EXIT_REASONS;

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
                  <h2 id="pg-title">{topicCopy ? topicCopy.title : 'Unlock every paper'}</h2>
                  <p>{topicCopy ? topicCopy.line : `Your free plan includes ${freePaperLabel}. ${proof}`}</p>
                </div>
                <Chiluka mood="wave" size={86} className="pg-mascot" />
              </header>

              <div className="pg-body">
                {askExit && (
                  <section className="pg-exit" aria-live="polite">
                    {!exitReason ? (
                      <>
                        <b>Payment window closed. What stopped you?</b>
                        <div className="pg-exit-chips">
                          {exitReasons.map((r) => (
                            <button key={r.key} type="button" onClick={() => chooseExitReason(r.key)}>{r.label}</button>
                          ))}
                        </div>
                      </>
                    ) : exitReason === 'price' ? (
                      <p>Thanks for telling us. We picked the 6-month plan for you: <b>{PREMIUM_PLANS.half_yearly.price}</b>, {PREMIUM_PLANS.half_yearly.perDay}. Your free paper stays free either way.</p>
                    ) : exitReason === 'payment' ? (
                      <p>Razorpay takes UPI, debit and credit cards, and net banking. If money left your account but Premium did not switch on, do not pay again: email <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a> and we will sort it out.</p>
                    ) : exitReason === 'try_free' && topicOffer ? (
                      <div className="pg-exit-row">
                        <p>Good plan. Every topic page has free questions with answers; Premium will be here when you are ready.</p>
                        <button type="button" className="pg-exit-go" onClick={onBackToFree ?? onClose}>Back to the free questions</button>
                      </div>
                    ) : exitReason === 'try_free' ? (
                      <div className="pg-exit-row">
                        <p>Good plan. Practise your free paper first; Premium will be here when you are ready.</p>
                        <button type="button" className="pg-exit-go" onClick={onClose}>Go to my free paper</button>
                      </div>
                    ) : (
                      <p>No problem. Take your time.</p>
                    )}
                  </section>
                )}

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
                        {key === 'yearly' && <span className="pr-ribbon">Full exam year</span>}
                        <span className="pr-radio" aria-hidden="true">{on && <Check size={13} />}</span>
                        <span className="pr-plan-copy">
                          <b>{p.label}</b>
                          <small>{months} months of full access · <span className="pr-nowrap">{p.perDay}</span></small>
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
                <span className="pg-trust"><ShieldCheck size={14} /> {isNativeApp ? 'Razorpay on parikshagpt.in' : 'Secure Razorpay payment'} · pay once, no auto-renewal</span>
                <button type="button" className="pg-free" onClick={onClose} disabled={loading}>Continue with free plan</button>
              </div>
              {error && (
                <a className="pg-help" href={`mailto:${SUPPORT_EMAIL}`}><Mail size={13} /> Need help? {SUPPORT_EMAIL}</a>
              )}
            </footer>
          </>
        )}
      </div>
    </div>
  );
}
