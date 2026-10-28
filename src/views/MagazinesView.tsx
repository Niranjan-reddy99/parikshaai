import { useEffect, useState } from 'react';
import { ArrowLeft, BookOpen, ChevronLeft, ChevronRight, Copy, LockKeyhole, RefreshCw, Users, ZoomIn, ZoomOut } from 'lucide-react';
import type { AppUser } from '../types';
import { captureMagazineInvite, clearMagazineInvite, magazineRequest, pendingMagazineInvite, readerHref, saveMagazineReturn, type Magazine, type MagazineAccess } from '../lib/magazines';
import './magazines.css';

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
    <div className="mag-image-scroll" tabIndex={0} role="region" aria-label="Magazine page. Scroll to explore when zoomed."><img className="mag-page" style={{ width: `${zoom}%` }} src={content} alt={`${issue.title}, page ${page}. Use text view for accessible page content.`} draggable={false} /></div>;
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
  const [page, setPage] = useState(1);
  const [textMode, setTextMode] = useState(false);
  const [zoom, setZoom] = useState(100);
  const issue = items.find(item => item.slug === selected) || items[0];
  const full = Boolean(user && access?.unlocked);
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
    setAccess(null); setPage(1); setNotice('');
    if (!user || !issue) return;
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
      } catch (e) { if (!controller.signal.aborted) setError((e as Error).message); }
      finally { if (!controller.signal.aborted) setChecking(false); }
    })();
    return () => controller.abort();
  }, [user, issue?.slug, refresh]);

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
      <label className="mag-issue">Choose an issue<select value={issue.slug} onChange={e => {
        setSelected(e.target.value); setPage(1); setAccess(null);
        window.history.replaceState(null, '', readerHref(e.target.value));
      }}>{items.map(item => <option value={item.slug} key={item.slug}>{item.title}</option>)}</select></label>
      <h2>{issue.title}</h2><p className="mag-description">{issue.description}</p>
      {!full ? <section className="mag-unlock" aria-label="Unlock this issue">
        <LockKeyhole size={24} aria-hidden="true" /><div><h3>Preview free. Unlock by inviting two friends.</h3>
          <p>Read {issue.sample_pages} sample pages now. Two new friends must sign up through your link and verify their email to unlock all {issue.page_count} pages.</p>
          {user && access && <><p className="mag-count"><Users size={18} aria-hidden="true" /> {access.count} of {access.required} verified friends</p><progress aria-label="Verified referral progress" value={access.count} max={access.required} /></>}
          <div className="mag-actions">{!user ? <button onClick={() => { saveMagazineReturn(issue.slug); onSignIn(); }}>Sign in to get your invitation link</button> : <>
            <button disabled={!access || checking} onClick={() => void invite()}><Copy size={16} /> Copy invitation link</button>
            <button className="mag-secondary" disabled={checking} onClick={() => { setError(''); setRefresh(n => n+1); }}><RefreshCw size={16} /> {checking ? 'Checking…' : 'Check unlock'}</button>
          </>}</div>
        </div>
      </section> : <p className="mag-notice" role="status">Full issue unlocked · Personalised pages · Read online</p>}
      {notice && <p role="status" className="mag-notice">{notice}</p>}
      <section className="mag-reader" aria-label={full ? 'Full magazine reader' : 'Sample reader'} onContextMenu={event => event.preventDefault()}>
        <div className="mag-toolbar"><strong>{full ? 'Full issue' : 'Sample'} · Page {page} of {pageLimit}</strong>
          <div className="mag-actions"><button className="mag-secondary" aria-pressed={textMode} onClick={() => setTextMode(v => !v)}>{textMode ? 'Page view' : 'Accessible text view'}</button>
          {!textMode && <div className="mag-zoom"><button className="mag-secondary" aria-label="Zoom out" disabled={zoom<=100} onClick={() => setZoom(z => z-50)}><ZoomOut size={18} /></button><span aria-live="polite">{zoom}%</span><button className="mag-secondary" aria-label="Zoom in" disabled={zoom>=250} onClick={() => setZoom(z => z+50)}><ZoomIn size={18} /></button></div>}</div></div>
        <Page key={`${user?.uid || 'guest'}:${issue.slug}:${full}:${page}`} issue={issue} page={Math.min(page, pageLimit)} full={full} textMode={textMode} zoom={zoom} />
        <div className="mag-pagination"><button className="mag-secondary" aria-label="Previous page" disabled={page<=1} onClick={() => setPage(n => n-1)}><ChevronLeft size={18} /> Previous</button>
          <label>Page<select aria-label="Go to page" value={Math.min(page, pageLimit)} onChange={e => setPage(Number(e.target.value))}>{Array.from({ length: pageLimit }, (_, n) => <option key={n+1}>{n+1}</option>)}</select></label>
          <button className="mag-secondary" aria-label="Next page" disabled={page>=pageLimit} onClick={() => setPage(n => n+1)}>Next <ChevronRight size={18} /></button></div>
      </section>
      <p className="mag-footnote">Online reading only. Personalised watermarks discourage sharing; screenshots cannot be prevented on the web. Each new verified account can credit one magazine invitation. No premium purchase is required for this offer.</p>
    </>}
  </main>;
}
