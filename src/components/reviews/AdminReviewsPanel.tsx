import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { fetchAdminReviews, moderateReview, type AdminReview } from '../../lib/reviews';
import '../../styles/play/reviews.css';

/* Admins only: approve or reject student reviews. Renders nothing for everyone else
   (the backend answers 403). Only approved reviews whose student ticked consent are
   shown on the website. Class prefix: rva-. */

type Status = AdminReview['status'];
const TABS: Array<{ key: Status; label: string }> = [
  { key: 'pending', label: 'To check' },
  { key: 'approved', label: 'Approved' },
  { key: 'rejected', label: 'Rejected' },
];

function stars(n: number) {
  return '★'.repeat(Math.max(0, Math.min(5, n))) + '☆'.repeat(Math.max(0, 5 - n));
}

export function AdminReviewsPanel() {
  const { user, getApiToken } = useAuth();
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [tab, setTab] = useState<Status>('pending');
  const [rows, setRows] = useState<AdminReview[]>([]);
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async (status: Status) => {
    try {
      const res = await fetchAdminReviews(await getApiToken(), status);
      setRows(res.reviews);
      setAllowed(true);
      setError('');
    } catch (e) {
      if (e instanceof Error && e.message === '403') setAllowed(false);
      else { setAllowed((a) => a ?? false); setError('Could not load reviews.'); }
    }
  }, [getApiToken]);

  useEffect(() => { if (user) void load(tab); }, [user, tab, load]);

  if (!allowed) return null;

  const act = async (id: number, status: 'approved' | 'rejected') => {
    setBusy(id);
    try {
      await moderateReview(await getApiToken(), id, status);
      setRows((r) => r.filter((x) => x.id !== id));
    } catch {
      setError('Could not save. Try again.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="rva ph-rise" aria-labelledby="rva-title">
      <div className="rva-head">
        <h2 id="rva-title">Student reviews (admin)</h2>
        <div className="rva-tabs" role="tablist">
          {TABS.map((t) => (
            <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} data-on={tab === t.key || undefined} onClick={() => setTab(t.key)}>{t.label}</button>
          ))}
        </div>
      </div>
      {error && <p className="rva-empty" role="alert">{error}</p>}
      {rows.length === 0 ? (
        <p className="rva-empty">Nothing here.</p>
      ) : (
        <ul className="rva-list">
          {rows.map((r) => (
            <li key={r.id} className="rva-item">
              <div className="rva-meta">
                <span className="rva-stars" aria-label={`${r.rating} of 5`}>{stars(r.rating)}</span>
                <span>{r.display_name || 'No name'}{r.exam ? ` · ${r.exam}` : ''}</span>
                <span className="rva-pill" data-tone={r.consent_public ? 'ok' : undefined}>{r.consent_public ? 'OK to show' : 'Private'}</span>
                {r.trigger && <span className="rva-pill">{r.trigger}</span>}
                <span>{new Date(r.updated_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</span>
              </div>
              <p>{r.body || <em>No text</em>}</p>
              <div className="rva-actions">
                {tab !== 'approved' && (
                  <button type="button" data-kind="approve" disabled={busy === r.id || !r.consent_public || !r.body} onClick={() => void act(r.id, 'approved')}>
                    Approve for website
                  </button>
                )}
                {tab !== 'rejected' && (
                  <button type="button" disabled={busy === r.id} onClick={() => void act(r.id, 'rejected')}>
                    {tab === 'approved' ? 'Take down' : 'Reject'}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
