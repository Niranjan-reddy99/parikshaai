import { useEffect, useRef, useState } from 'react';
import { FileText, Loader2, RefreshCw, Upload } from 'lucide-react';
import { API_BASE } from './lib/adminApi';
import { magazineAdminRequest, supportsLocalPdf } from './lib/magazineApi';

interface Draft { slug: string; title: string; page_count: number; published: boolean; sale_ready?: boolean; estimated_copy_bytes?: number }
const fieldStyle = { display: 'flex', flexDirection: 'column' as const, gap: 6 };
const inputStyle = { minHeight: 44, padding: '10px 12px', borderRadius: 8, border: '1px solid #cbd5e1', font: 'inherit', width: '100%' };

export function MagazineAdmin() {
  const [items, setItems] = useState<Draft[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [samplePages, setSamplePages] = useState(4);
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(false);
  const [message, setMessage] = useState('');
  const [failed, setFailed] = useState(false);
  const [storage, setStorage] = useState<{ total_bytes: number; booklet_bytes: number; personalised_copies: number; reserved_bytes: number } | null>(null);
  const [downloadPdfs, setDownloadPdfs] = useState<Record<string, number> | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const localPdf = supportsLocalPdf(API_BASE);
  const isPdf = Boolean(file && (/\.pdf$/i.test(file.name) || file.type === 'application/pdf'));

  async function refresh() {
    const data = await magazineAdminRequest('/admin/magazines');
    setItems((data.items || []) as Draft[]);
    void magazineAdminRequest('/admin/magazines/download-pdfs', {}, 10000).then(data => {
      const assets = (data.items || []) as { magazine_slug: string; file_bytes: number }[];
      setDownloadPdfs(Object.fromEntries(assets.map(asset => [asset.magazine_slug, asset.file_bytes])));
    }).catch(() => setDownloadPdfs(null));
    // Storage visibility is optional until the purchase migration is installed.
    void magazineAdminRequest('/admin/magazines/storage-usage', {}, 10000).then(data => {
      const value = data as unknown as NonNullable<typeof storage>;
      setStorage(['total_bytes', 'booklet_bytes', 'personalised_copies', 'reserved_bytes'].every(key => Number.isFinite(value[key as keyof typeof value])) ? value : null);
    }).catch(() => setStorage(null));
  }
  async function checkConnection() {
    setChecking(true); setFailed(false);
    try { await refresh(); setMessage('Connected. Choose your magazine to create a private draft.'); }
    catch (e) { setFailed(true); setMessage((e as Error).message); }
    finally { setChecking(false); }
  }
  useEffect(() => { void checkConnection(); }, []);

  async function importFile() {
    if (!file) return;
    if (isPdf && !localPdf) { setFailed(true); setMessage('PDF preparation is available only in the local admin portal. Use a prepared ZIP with a hosted backend.'); return; }
    setBusy(true); setFailed(false);
    setMessage(isPdf ? 'Preparing pages on your computer and uploading the draft. Keep this tab and the backend terminal open.' : 'Uploading prepared pages. Keep this tab open.');
    try {
      const body = new FormData(); body.append('file', file);
      if (isPdf) {
        const stem = title.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 65).replace(/-$/g, '') || 'magazine';
        body.append('slug', `${stem}-${month}`);
        body.append('title', title.trim()); body.append('month', month); body.append('sample_pages', String(samplePages));
      }
      const result = await magazineAdminRequest(isPdf ? '/admin/magazines/import-pdf' : '/admin/magazines/import', { method: 'POST', body }, isPdf ? 300000 : 120000);
      setFile(null); if (fileInput.current) fileInput.current.value = '';
      // Refresh failure must not turn a confirmed import into an apparent failed upload.
      try { await refresh(); setMessage(`Draft imported: ${result.page_count} pages. It is not published yet.`); }
      catch { setMessage('The draft was saved, but the list could not refresh. Click Refresh issues; do not upload it again.'); }
    } catch (e) { setFailed(true); setMessage((e as Error).message); }
    finally { setBusy(false); }
  }

  async function publish(item: Draft) {
    if (!window.confirm(item.published ? `Hide ${item.title}? All reader access will stop until republished.` : `Publish ${item.title}? Confirm you reviewed all pages and have rights to distribute this issue.`)) return;
    setBusy(true); setFailed(false);
    try {
      await magazineAdminRequest(`/admin/magazines/${item.slug}/publication`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ published: !item.published }) });
      try { await refresh(); setMessage(item.published ? 'Issue hidden.' : 'Issue published in the web reader.'); }
      catch { setMessage('The publication change was saved. Refresh issues to check its current status.'); }
    } catch (e) { setFailed(true); setMessage((e as Error).message); }
    finally { setBusy(false); }
  }

  async function attachDownload(item: Draft, pdf: File) {
    if (pdf.size > 100 * 1024 * 1024) { setFailed(true); setMessage('The download PDF must be 100 MB or smaller.'); return; }
    if (!window.confirm(`Attach ${pdf.name} as the complete downloadable PDF for ${item.title}? Confirm the contents match the preview and you have distribution rights. Buyers will receive this original without a watermark.`)) return;
    setBusy(true); setFailed(false); setMessage('Uploading the original PDF once to private Cloudflare R2 storage. Keep this tab and terminal open.');
    try {
      const body = new FormData(); body.append('file', pdf);
      await magazineAdminRequest(`/admin/magazines/${item.slug}/download-pdf`, { method: 'POST', body }, 300000);
      try { await refresh(); } catch { /* The confirmed upload remains recorded. */ }
      setMessage('Original PDF attached in private R2 storage. Checkout stays controlled by the sales flag; test payment before enabling sales.');
    } catch (e) { setFailed(true); setMessage((e as Error).message); }
    finally { setBusy(false); }
  }

  return <section className="panel" style={{ marginBottom: 24 }}>
    <div className="section-header"><div><div className="section-kicker">Booklet library</div><h2>Monthly magazines</h2></div></div>
    <p>{localPdf ? 'First import the PDF to prepare its web preview. Then attach the original to the matching issue below for paid downloads from private Cloudflare R2 storage.' : 'Choose a prepared page ZIP. Use the private local admin portal to attach the original PDF for paid downloads.'}</p>
    <p>PDF limit: 100 MB and 200 pages. Prepared preview ZIP limit: 75 MB. Buyers download the original PDF without a personalised watermark.</p>
    {storage && <p role="status">Recorded Supabase storage: {(storage.total_bytes / 1_000_000).toFixed(1)} MB. This includes preview pages and any older personalised copies, not Cloudflare R2 files. Check R2 usage in Cloudflare; check the shared Supabase allowance in Supabase Billing.</p>}
    <label style={{ ...fieldStyle, margin: '18px 0' }}>{localPdf ? 'Magazine PDF or prepared ZIP' : 'Prepared page ZIP'}
      <input ref={fileInput} type="file" accept={localPdf ? '.pdf,application/pdf,.zip,application/zip' : '.zip,application/zip'} disabled={busy || checking} onChange={e => { setFile(e.target.files?.[0] || null); }} style={{ padding: 12, border: '1px dashed #cbd5e1', borderRadius: 10, width: '100%', minHeight: 44 }} />
    </label>
    {isPdf && <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 16, margin: '0 0 20px' }}>
      <label style={fieldStyle}>Magazine title<input style={inputStyle} maxLength={180} value={title} disabled={busy} placeholder="January–September 2026 Current Affairs" onChange={e => setTitle(e.target.value)} /></label>
      <label style={fieldStyle}>Issue month<input style={inputStyle} type="month" value={month} disabled={busy} onChange={e => setMonth(e.target.value)} /></label>
      <label style={fieldStyle}>Free sample pages<select style={inputStyle} value={samplePages} disabled={busy} onChange={e => setSamplePages(Number(e.target.value))}>{[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{n} pages</option>)}</select></label>
    </div>}
    <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
      <button className="primary-button" disabled={busy || checking || !file || (isPdf && (!title.trim() || !/^\d{4}-\d{2}$/.test(month)))} onClick={() => void importFile()}>
        {busy ? <Loader2 size={16} aria-hidden="true" /> : <Upload size={16} aria-hidden="true" />}{busy ? 'Working…' : isPdf ? 'Prepare PDF & import draft' : 'Import draft'}
      </button>
      <button className="ghost-button" disabled={busy || checking} onClick={() => void checkConnection()}><RefreshCw size={16} aria-hidden="true" />{checking ? 'Connecting…' : 'Refresh issues'}</button>
    </div>
    {message && <p role={failed ? 'alert' : 'status'} style={{ overflowWrap: 'anywhere', lineHeight: 1.6, padding: 14, borderRadius: 10, background: failed ? '#fef2f2' : '#f8fafc', color: failed ? '#991b1b' : '#334155' }}>{message}</p>}
    <ul style={{ listStyle: 'none', padding: 0 }}>{items.map(item => <li key={item.slug} style={{ padding: 14, borderTop: '1px solid #e2e8f0', display: 'flex', gap: 12, alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
      <div><FileText size={16} aria-hidden="true" /> <strong>{item.title}</strong> · {item.page_count} pages · {item.published ? 'Published' : 'Draft'}{downloadPdfs?.[item.slug] ? <> · R2 download attached ({(downloadPdfs[item.slug] / 1_000_000).toFixed(1)} MB)</> : downloadPdfs === null ? <> · Download status unavailable — refresh issues</> : <> · Download PDF not attached</>}</div>
      {localPdf && <label style={fieldStyle}>{downloadPdfs?.[item.slug] ? 'Replace original download PDF' : 'Attach original PDF for ₹49 download'}<input aria-label={`Download PDF for ${item.title}`} type="file" accept=".pdf,application/pdf" disabled={busy || checking || downloadPdfs === null} onChange={e => { const pdf = e.currentTarget.files?.[0]; e.currentTarget.value = ''; if (pdf) void attachDownload(item, pdf); }} style={{ minHeight: 44, maxWidth: '100%' }} /></label>}
      <button className="ghost-button" disabled={busy || checking} onClick={() => void publish(item)}>{item.published ? 'Unpublish' : 'Publish reviewed issue'}</button>
    </li>)}</ul>
  </section>;
}
