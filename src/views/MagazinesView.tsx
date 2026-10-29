import { useEffect, useState } from 'react';
import { ArrowLeft, BookOpen, ChevronLeft, ChevronRight, CheckCircle2, Copy, LockKeyhole, RefreshCw, Users, ZoomIn, ZoomOut } from 'lucide-react';
import type { AppUser } from '../types';
import { captureMagazineInvite, clearMagazineInvite, magazineRequest, pendingMagazineInvite, readerHref, saveMagazineReturn, type Magazine, type MagazineAccess } from '../lib/magazines';
import './magazines.css';
import { MAGAZINE_SALES_ENABLED } from '../lib/magazinePurchases';
import { BookletPurchaseCard } from '../components/study/BookletPurchaseCard';

function Page({ issue, page, full, textMode, zoom }: { issue: Magazine; page: number; full: boolean; textMode: boolean; zoom: number }) {
  const [content, setContent] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let url: string | undefined;
    setContent(null); setError('');
    const path = `/magazines/${issue.slug}/${full ? 'pages' : 'sample'}/${page}${textMode ? '?text=true' : ''}`;
    magazineRequest<Blob | string>(path, { signal: controller.signal }, textMode ? 'text' : 'blob').then(result => {
      if (controller.signal.aborted) return;
      if (typeof result === 'string') setContent(result);
      else { url = URL.createObjectURL(result); setContent(url); }
    }).catch(e => { if (!controller.signal.aborted) setError(e.message); });
    return () => { controller.abort(); if (url) URL.revokeObjectURL(url); };
  }, [issue.slug, page, full, textMode, retry]);
  if (error) return <div role="alert" className="mag-notice">{error} <button onClick={() => setRetry(n => n+1)}>Retry page</button></div>;
  if (!content) return <div className="mag-page-loading" role="status">Loading page {page}…</div>;
  return textMode ? <div className="mag-text" tabIndex={0}>{content}</div> :
    <div className="mag-image-scroll" tabIndex={0} role="region" aria-label="Magazine page. Scroll to explore when zoomed."><img className="mag-page" style={{ width: `${zoom}%` }} src={content} onError={() => setError('This page image could not be displayed. Retry the page or choose Text view.')} alt={`${issue.title}, page ${page}. Use text view for accessible page content.`} draggable={false} /></div>;
}

export function MagazinesView({ user, onSignIn }: { user: AppUser | null; onSignIn: () => void }) {
  const [items, setItems] = useState<Magazine[]>([]);
  const [selected, setSelected] = useState(new URLSearchParams(window.location.search).get('issue') || '');
  const [access, setAccess] = useState<MagazineAccess | null>(null);
  const [loading, setLoading] = useState(true);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [accessRefresh, setAccessRefresh] = useState(0);
  const [accessError, setAccessError] = useState('');
  const [page, setPage] = useState(1);
  const [textMode, setTextMode] = useState(false);
  const [zoom, setZoom] = useState(100);
  const issue = items.find(item => item.slug === selected) || items[0];
  const full = !MAGAZINE_SALES_ENABLED && Boolean(user && access?.unlocked);
  const pageLimit = issue ? (full ? issue.page_count : issue.sample_pages) : 0;

  useEffect(() => {
    captureMagazineInvite(window.location.search);
    const controller = new AbortController();
    setLoading(true); setError('');
    magazineRequest<{ items: Magazine[] }>('/magazines', { signal: controller.signal }).then(data => {
      if (!controller.signal.aborted) { setItems(data.items); setLoading(false); }
    }).catch(e => { if (!controller.signal.aborted) { setError(e.message); setLoading(false); } });
    return () => controller.abort();
  }, [refresh]);

  useEffect(() => {
    setAccess(null); setNotice(''); setAccessError(''); setChecking(false);
    if (MAGAZINE_SALES_ENABLED || !user || !issue) return;
    const controller = new AbortController();
    setChecking(true);
    void (async () => {
      try {
        const invitation = pendingMagazineInvite();
        if (invitation) {
          const result = await magazineRequest<{ credited: boolean; reason: string }>('/magazines/referrals/claim', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ code: invitation }), signal: controller.signal,
          });
          if (controller.signal.aborted) return;
          clearMagazineInvite();
          setNotice(result.credited ? 'Your verified signup has been credited to your friend. Thank you!' :
            'This invitation could not be credited. Only new, verified accounts can qualify once. You can still preview the magazine.');
        }
        const result = await magazineRequest<MagazineAccess>(`/magazines/${issue.slug}/access`, { signal: controller.signal });
        if (!controller.signal.aborted) setAccess(result);
      } catch (e) { if (!controller.signal.aborted) setAccessError((e as Error).message); }
      finally { if (!controller.signal.aborted) setChecking(false); }
    })();
    return () => controller.abort();
  }, [user?.uid, issue?.slug, accessRefresh]);

  const invite = async () => {
    if (!access || !issue) return;
    const link = `${window.location.origin}${readerHref(issue.slug)}&invite=${access.code}`;
    try {
      if (!navigator.clipboard) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(link);
      setNotice('Invitation link copied. Your friends must create and verify new accounts.');
    } catch { setNotice(`Copy this invitation link: ${link}`); }
  };

  return <main className="magazines">
    <a href="/study-material" className="mag-back"><ArrowLeft size={18} /> Study material</a>
    <header className="mag-heading"><BookOpen size={28} aria-hidden="true" /><div><h1>Monthly magazines</h1><p>Read, revise and prepare together.</p></div></header>
    {loading && <p role="status">Loading magazines…</p>}
    {error && <div role="alert" className="mag-notice">{error} <button disabled={checking || loading} onClick={() => { setError(''); setRefresh(n => n+1); }}>Retry</button></div>}
    {!loading && !error && !items.length && <p className="mag-notice">The next magazine is being prepared. Published issues will appear here.</p>}
    {issue && <>
      <section className="mag-issue-heading" aria-label="Selected magazine">
        <div className="mag-issue-summary">
          <span className="mag-eyebrow">CURRENT AFFAIRS LIBRARY</span>
          <h2>{issue.title}</h2>
          {issue.description && <p className="mag-description">{issue.description}</p>}
          <div className="mag-meta"><span>{issue.page_count} pages</span><span>{full ? 'Full access' : `${issue.sample_pages} free preview pages`}</span><span>Read online</span></div>
        </div>
        {items.length > 1 && <label className="mag-issue">Choose an issue<select value={issue.slug} onChange={e => {
          setSelected(e.target.value); setPage(1); setAccess(null);
          window.history.replaceState(null, '', readerHref(e.target.value));
        }}>{items.map(item => <option value={item.slug} key={item.slug}>{item.title}</option>)}</select></label>}
      </section>
      <div className="mag-reading-heading">
        <div><h3>{full ? 'Your full magazine' : 'Start with the free preview'}</h3><p>{full ? 'All pages are unlocked for your account.' : MAGAZINE_SALES_ENABLED ? `Read ${issue.sample_pages} pages free. Buy the complete personalised PDF for ₹49.` : `Read ${issue.sample_pages} pages free. Invite two friends to unlock all ${issue.page_count}.`}</p></div>
        {!full && <a className="mag-access-link" href="#magazine-access"><LockKeyhole size={16} aria-hidden="true" />{MAGAZINE_SALES_ENABLED ? 'Buy booklet · ₹49' : 'Unlock full issue'}</a>}
      </div>
      <div className="mag-layout">
        <div className="mag-reading-column">
          <section className="mag-reader" aria-label={full ? 'Full magazine reader' : 'Sample reader'} onContextMenu={event => event.preventDefault()}>
            <div className="mag-toolbar">
              <div className="mag-page-position"><span className="mag-reader-badge">{full ? 'Full issue' : 'Free preview'}</span><strong aria-live="polite">Page {Math.min(page, pageLimit)} of {pageLimit}</strong></div>
              <div className="mag-actions"><button className="mag-secondary mag-text-toggle" aria-label={textMode ? 'Page view' : 'Accessible text view'} aria-pressed={textMode} onClick={() => setTextMode(v => !v)}><BookOpen size={16} aria-hidden="true" />{textMode ? 'Page view' : 'Text view'}</button>
              {!textMode && <div className="mag-zoom"><button className="mag-secondary" aria-label="Zoom out" disabled={zoom<=100} onClick={() => setZoom(z => z-50)}><ZoomOut size={18} /></button><span aria-live="polite">{zoom}%</span><button className="mag-secondary" aria-label="Zoom in" disabled={zoom>=250} onClick={() => setZoom(z => z+50)}><ZoomIn size={18} /></button></div>}</div>
            </div>
            {!textMode && <p className="mag-reader-help">Small text? Use <strong>+</strong> to zoom, or choose <strong>Text view</strong>.</p>}
            <Page key={`${user?.uid || 'guest'}:${issue.slug}:${full}:${page}`} issue={issue} page={Math.min(page, pageLimit)} full={full} textMode={textMode} zoom={zoom} />
            <div className="mag-pagination"><button className="mag-secondary" aria-label="Previous page" disabled={page<=1} onClick={() => setPage(n => n-1)}><ChevronLeft size={18} /> Previous</button>
              <label><span>Page</span><select aria-label="Go to page" value={Math.min(page, pageLimit)} onChange={e => setPage(Number(e.target.value))}>{Array.from({ length: pageLimit }, (_, n) => <option key={n+1}>{n+1}</option>)}</select></label>
              <button className="mag-secondary" aria-label="Next page" disabled={page>=pageLimit} onClick={() => setPage(n => n+1)}>Next <ChevronRight size={18} /></button></div>
          </section>
          {!full && page >= pageLimit && <a className="mag-preview-end" href="#magazine-access"><LockKeyhole size={18} aria-hidden="true" /><span>That’s the preview. <strong>{MAGAZINE_SALES_ENABLED ? 'Buy the complete PDF · ₹49' : `Unlock all ${issue.page_count} pages`}</strong></span><ChevronRight size={18} aria-hidden="true" /></a>}
          <p className="mag-footnote">{MAGAZINE_SALES_ENABLED ? 'Free online preview · Personalised PDF after purchase' : 'Online reading only · For personal study'}</p>
        </div>
        <aside id="magazine-access" className="mag-access-card" aria-labelledby="mag-access-title" tabIndex={-1}>
          {MAGAZINE_SALES_ENABLED ? <BookletPurchaseCard key={`${user?.uid || 'guest'}:${issue.slug}`} issue={issue} user={user} onSignIn={onSignIn} /> : full ? <>
            <span className="mag-access-icon"><CheckCircle2 size={24} aria-hidden="true" /></span>
            <span className="mag-eyebrow">READY TO READ</span>
            <h3 id="mag-access-title">Full issue unlocked</h3>
            <p>All <strong>{issue.page_count} pages</strong> are ready. Use the page selector to jump to any page.</p>
            <p className="mag-personal-note">Your pages are personalised with your name and a masked email.</p>
          </> : <>
            <span className="mag-access-icon"><Users size={24} aria-hidden="true" /></span>
            <span className="mag-eyebrow">FREE WITH TWO FRIENDS</span>
            <h3 id="mag-access-title">Unlock the full issue</h3>
            <p>Invite <strong>two new friends</strong> to read all <strong>{issue.page_count} pages</strong>. No payment needed.</p>
            <ol className="mag-unlock-steps">
              <li><span>1</span><div><strong>Get your invitation link</strong><p>Sign in, then copy your personal link.</p></div></li>
              <li><span>2</span><div><strong>Invite two friends</strong><p>They sign up using your link and verify their email.</p></div></li>
              <li><span>3</span><div><strong>Read the complete issue</strong><p>Full access unlocks when both qualify.</p></div></li>
            </ol>
            {user && <div className="mag-referral-progress" aria-live="polite">
              {access ? <><p className="mag-count"><span>{access.count} of {access.required} verified friends</span><strong>{Math.max(0, access.required-access.count)} to go</strong></p><progress aria-label="Verified referral progress" value={access.count} max={access.required} /></> : <p>{checking ? 'Checking your invitation progress…' : 'Check your progress to get your invitation link.'}</p>}
            </div>}
            <div className="mag-access-actions">{!user ? <button onClick={() => { saveMagazineReturn(issue.slug); onSignIn(); }}>Sign in to get your invitation link</button> : <>
              <button disabled={!access || checking} onClick={() => void invite()}><Copy size={16} aria-hidden="true" /> Copy invitation link</button>
              <button className="mag-secondary" disabled={checking} onClick={() => setAccessRefresh(n => n+1)}><RefreshCw size={16} aria-hidden="true" /> {checking ? 'Checking…' : 'Check unlock'}</button>
            </>}</div>
            <details className="mag-access-details"><summary>Which signups count?</summary><p>Friends must create a new account through your link and verify their email. Existing accounts do not count. Each new verified account can credit one magazine invitation.</p></details>
          </>}
          {accessError && <p role="alert" className="mag-notice">Could not check your invitation progress. Your free preview is still available. {accessError}</p>}
          {notice && <p role="status" className="mag-notice">{notice}</p>}
        </aside>
      </div>
    </>}
  </main>;
}
