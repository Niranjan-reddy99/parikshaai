import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Download, LockKeyhole, RefreshCw } from 'lucide-react';
import type { AppUser } from '../../types';
import { magazineRequest, saveMagazineReturn, type Magazine } from '../../lib/magazines';
import { clearBookletReceipt, confirmBookletReceipt, saveBookletReceipt, savedBookletReceipt, type BookletPurchase, type PurchaseStatus } from '../../lib/magazinePurchases';
import { loadRazorpayScript, type RazorpaySuccessResponse } from '../../lib/razorpay';
import { runWithAbort } from '../../lib/requestAbort';

export function BookletPurchaseCard({ issue, user, onSignIn }: { issue: Magazine; user: AppUser | null; onSignIn: () => void }) {
  const [purchase, setPurchase] = useState<BookletPurchase | null>(null);
  const [name, setName] = useState(user?.displayName || '');
  const [phone, setPhone] = useState('');
  const [saleReady, setSaleReady] = useState(false);
  const [deliveryMode, setDeliveryMode] = useState<'r2' | 'personalised'>('r2');
  const [checking, setChecking] = useState(Boolean(user));
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [preparing, setPreparing] = useState(false);
  const [downloadUrl, setDownloadUrl] = useState('');
  const lifetime = useRef<AbortController | null>(null);
  const paid = purchase?.status === 'paid';
  const personalised = deliveryMode === 'personalised';
  const root = `/magazines/${issue.slug}`;
  const active = () => lifetime.current && !lifetime.current.signal.aborted;

  async function refresh(signal?: AbortSignal) {
    const status = await magazineRequest<PurchaseStatus>(`${root}/purchase`, { signal });
    if (signal?.aborted) return;
    setPurchase(status.purchase); setSaleReady(status.sale_ready); setDeliveryMode(status.delivery_mode || 'r2');
    if (status.purchase?.status === 'paid') {
      setPending(false);
      try { if (user) clearBookletReceipt(user.uid, issue.slug); } catch { /* server receipt remains authoritative */ }
    }
  }
  useEffect(() => {
    const controller = new AbortController(); lifetime.current = controller;
    if (user) {
      try { setPending(Boolean(savedBookletReceipt(user.uid, issue.slug))); }
      catch (e) { setPending(true); setError((e as Error).message); }
      refresh(controller.signal).catch(e => { if (!controller.signal.aborted) setError(e.message); })
        .finally(() => { if (!controller.signal.aborted) setChecking(false); });
    }
    return () => controller.abort();
  }, [user?.uid, issue.slug]);

  async function checkPayment() {
    if (!user) return;
    setBusy(true); setError('');
    const signal = lifetime.current?.signal;
    try {
      let receipt: RazorpaySuccessResponse | null = null;
      try { receipt = savedBookletReceipt(user.uid, issue.slug); } catch { /* recover from gateway below */ }
      if (receipt) await confirmBookletReceipt(issue.slug, receipt, signal);
      else await magazineRequest(`${root}/purchase/recover`, { method: 'POST', signal });
      if (active()) { await refresh(signal); setMessage('Payment checked. If it is still pending, retry confirmation; do not pay again.'); }
    } catch { if (active()) setError('Payment confirmation is unavailable. Your receipt is saved; check again here. Do not pay again.'); }
    finally { if (active()) setBusy(false); }
  }
  async function buy(event: React.FormEvent) {
    event.preventDefault(); if (!user || pending || busy || !saleReady) return;
    setBusy(true); setError(''); setMessage('');
    const signal = lifetime.current?.signal;
    try {
      try { await runWithAbort(loadRazorpayScript, AbortSignal.timeout(12000)); }
      catch { throw new Error('Checkout did not load. Reload and try again; no payment has started.'); }
      if (!active()) return;
      const order = await magazineRequest<{ paid: boolean; purchase: BookletPurchase; order_id: string; key_id: string; amount: number; currency: string }>(`${root}/purchase`, {
        method: 'POST', signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, phone }),
      });
      if (!active()) return;
      setPurchase(order.purchase);
      setName(order.purchase.buyer_name); setPhone(order.purchase.buyer_phone || '');
      if (order.paid) { setBusy(false); return; }
      if (order.amount !== 4900 || order.currency !== 'INR') throw new Error('Checkout price could not be verified.');
      const checkout = new window.Razorpay({
        key: order.key_id, amount: order.amount, currency: order.currency, order_id: order.order_id,
        name: 'ParikshaGPT', description: `${issue.title.slice(0, 90)} · Complete PDF`,
        notes: { product_type: 'magazine', purchase_id: order.purchase.id },
        prefill: { name: order.purchase.buyer_name, email: user.email || undefined, contact: order.purchase.buyer_phone || undefined },
        theme: { color: '#0f766e' },
        modal: { ondismiss: () => { if (active()) { setBusy(false); setMessage('If you completed payment, use Check payment before trying checkout again.'); } } },
        handler: receipt => {
          // This receipt key is separate from Premium payment recovery.
          try { saveBookletReceipt(user.uid, issue.slug, receipt); } catch { /* server-side recovery also checks the captured payment */ }
          if (!active()) return;
          setPending(true); setMessage('Confirming your payment. Please do not pay again.');
          void confirmBookletReceipt(issue.slug, receipt, signal).then(async () => {
            if (active()) { await refresh(signal); setMessage('Payment confirmed. You can now get your PDF download link.'); }
          }).catch(() => { if (active()) setError('Payment confirmation is pending. Use Check payment; do not pay again.'); })
            .finally(() => { if (active()) setBusy(false); });
        },
      });
      checkout.open();
    } catch (e) { if (active()) { setError((e as Error).message); setBusy(false); } }
  }
  useEffect(() => {
    if (!preparing) return;
    const controller = new AbortController(); let timer: ReturnType<typeof setTimeout>; const started = Date.now(); let first = true;
    async function poll() {
      try {
        const result = await magazineRequest<{ state: string; url?: string; message?: string }>(`${root}/download${first ? '?retry=true' : ''}`, { method: 'POST', signal: controller.signal });
        first = false;
        if (controller.signal.aborted) return;
        if (result.state === 'failed') throw new Error(result.message || 'PDF preparation failed. Your purchase is saved; retry download.');
        if (result.state === 'ready' && result.url && new URL(result.url).protocol === 'https:') {
          setDownloadUrl(result.url); setPreparing(false); setMessage('Your PDF is ready. The download link lasts two minutes; you can request another here.'); return;
        }
        if (Date.now() - started > 180000) throw new Error('Your purchase is saved. Preparation is taking longer; retry download later. Do not pay again.');
        timer = setTimeout(() => void poll(), 4000);
      } catch (e) { if (!controller.signal.aborted) { setError((e as Error).message); setPreparing(false); } }
    }
    void poll(); return () => { controller.abort(); clearTimeout(timer); };
  }, [preparing, issue.slug]);

  return <>
    <span className="mag-access-icon">{paid ? <CheckCircle2 size={24} /> : <LockKeyhole size={24} />}</span>
    <span className="mag-eyebrow">{paid ? 'YOUR PURCHASED BOOKLET' : 'ONE-TIME PURCHASE'}</span>
    <h3 id="mag-access-title">{paid ? 'Your purchased PDF' : 'Complete booklet · ₹49'}</h3>
    <p>{paid ? 'Download your copy and read offline. You can return here to download it again.' : `Preview ${issue.sample_pages} pages free. Buy all ${issue.page_count} pages once and read offline.`}</p>
    {paid ? <div className="mag-access-actions">
      <p className="mag-personal-note">Purchased by {purchase.buyer_name}{personalised && <><br />Personalised copy · {purchase.buyer_phone}</>}</p>
      {downloadUrl && <a className="mag-download-button" href={downloadUrl} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer"><Download size={16} /> Download my PDF</a>}
      <button disabled={preparing} onClick={() => { setError(''); setDownloadUrl(''); setPreparing(true); }}><Download size={16} />{preparing ? 'Preparing your PDF…' : downloadUrl ? 'Refresh download link' : personalised ? 'Prepare my PDF' : 'Get download link'}</button>
    </div> : !user ? <div className="mag-access-actions"><button onClick={() => { saveMagazineReturn(issue.slug); onSignIn(); }}>Sign in to buy for ₹49</button></div> : <form className="mag-purchase-form" onSubmit={event => void buy(event)}>
      <label>Your name<input required minLength={2} maxLength={80} autoComplete="name" value={name} onChange={e => setName(e.target.value)} disabled={busy || pending} /></label>
      <label>{personalised ? 'Indian mobile number' : 'Mobile number (optional)'}<input required={personalised} type="tel" autoComplete="tel" inputMode="tel" placeholder="10-digit mobile number" value={phone} onChange={e => setPhone(e.target.value)} disabled={busy || pending} /></label>
      <label>Account email<input type="email" value={user.email || ''} readOnly autoComplete="email" /></label>
      <p>{personalised ? 'Your name and mobile number will be printed on every page. Check both before payment.' : 'The PDF has no buyer watermark. Your purchase is linked to your signed-in account. The optional mobile number is used for checkout and payment support.'} Premium membership is separate.</p>
      <button type="submit" disabled={checking || busy || pending || !saleReady}>{checking ? 'Checking purchase…' : busy ? 'Opening checkout…' : pending ? 'Payment needs confirmation' : 'Buy PDF · ₹49'}</button>
      {!checking && !saleReady && !error && <p>This booklet is being prepared for purchase. Your free preview is available.</p>}
    </form>}
    {user && !paid && <div className="mag-access-actions"><button className="mag-secondary" disabled={busy || checking} onClick={() => void checkPayment()}><RefreshCw size={16} />Already paid? Check payment</button></div>}
    <p className="mag-personal-note">{personalised ? 'Embedded watermarks discourage sharing; they cannot guarantee protection against editing.' : 'Download once and read offline. Please use your copy for personal study.'}</p>
    {message && <p role="status" className="mag-notice">{message}</p>}
    {error && <p role="alert" className="mag-notice">{error}</p>}
  </>;
}
