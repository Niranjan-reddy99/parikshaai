import { useEffect, useState } from 'react';
import { API_BASE, adminHeaders } from './lib/adminApi';

interface Draft { slug: string; title: string; page_count: number; published: boolean }
export function MagazineAdmin() {
  const [items, setItems] = useState<Draft[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  async function request(path: string, init: RequestInit = {}) {
    const response = await fetch(`${API_BASE}${path}`, { ...init, headers: { ...await adminHeaders(), ...init.headers }, signal: AbortSignal.timeout(120000) });
    const body = await response.json();
    if (!response.ok) throw new Error(typeof body.detail === 'string' ? body.detail : 'Magazine operation failed.');
    return body;
  }
  async function refresh() {
    const data = await request('/admin/magazines');
    setItems(data.items);
  }
  useEffect(() => { void refresh().catch(e => setMessage(e.message)); }, []);
  async function importPackage() {
    if (!file) return;
    setBusy(true); setMessage('Uploading prepared pages. Keep this tab open.');
    try {
      const body = new FormData(); body.append('file', file);
      await request('/admin/magazines/import', { method: 'POST', body });
      await refresh(); setMessage('Draft imported. Review the local page package before publishing.');
    } catch (e) { setMessage((e as Error).message); }
    finally { setBusy(false); }
  }
  async function publish(item: Draft) {
    if (!window.confirm(item.published ? `Hide ${item.title}? All reader access will stop until republished.` : `Publish ${item.title}? Confirm you reviewed all pages and have rights to distribute this issue.`)) return;
    setBusy(true);
    try {
      await request(`/admin/magazines/${item.slug}/publication`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ published: !item.published }) });
      await refresh(); setMessage(item.published ? 'Issue hidden.' : 'Issue published in the web reader.');
    } catch (e) { setMessage((e as Error).message); }
    finally { setBusy(false); }
  }
  return <section className="panel" style={{ marginBottom: 24 }}>
    <div className="section-header"><div><div className="section-kicker">Online-only library</div><h2>Monthly magazines</h2></div></div>
    <p>Prepare the PDF locally using <code>backend/scripts/prepare_magazine.py</code>. Import the resulting ZIP of WebP pages and text alternatives. The original PDF is never uploaded or served.</p>
    <label>Prepared page package <input type="file" accept=".zip,application/zip" disabled={busy} onChange={e => setFile(e.target.files?.[0] || null)} /></label>
    <button className="primary-button" disabled={busy || !file} onClick={() => void importPackage()} style={{ margin: 12 }}>Import draft</button>
    <button className="ghost-button" disabled={busy} onClick={() => void refresh().catch(e => setMessage(e.message))}>Refresh issues</button>
    {message && <p role="status" style={{ overflowWrap: 'anywhere' }}>{message}</p>}
    <ul>{items.map(item => <li key={item.slug} style={{ padding: 12 }}><strong>{item.title}</strong> · {item.page_count} pages · {item.published ? 'Published' : 'Draft'} <button className="ghost-button" disabled={busy} onClick={() => void publish(item)}>{item.published ? 'Unpublish' : 'Publish reviewed issue'}</button></li>)}</ul>
  </section>;
}
