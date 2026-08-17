import { useEffect, useMemo, useState } from 'react';
import { BookOpen, ExternalLink, Newspaper, RefreshCw } from 'lucide-react';
import { API_BASE } from '../lib/api';
import { withTimeout } from '../lib/utils';
import { C } from '../lib/tokens';
import { type CurrentAffairsItem, type View } from '../types';

interface CurrentAffairsViewProps {
  setView: (v: View) => void;
  startPractice?: (examName: string, year: number, subject?: string, topic?: string) => void;
}

const SUBJECT_COLORS: Record<string, { bg: string; text: string }> = {
  'Polity': { bg: 'rgba(37,99,235,0.12)', text: 'var(--blue)' },
  'History': { bg: 'rgba(217,119,6,0.12)', text: 'var(--warn)' },
  'Geography': { bg: 'rgba(5,150,105,0.12)', text: 'var(--green)' },
  'Economy': { bg: 'rgba(124,58,237,0.12)', text: '#7c3aed' },
  'Environment': { bg: 'rgba(22,163,74,0.12)', text: 'var(--green)' },
  'Science & Technology': { bg: 'rgba(14,165,233,0.12)', text: 'var(--blue)' },
};
const DEFAULT_SUBJECT_STYLE = { bg: 'var(--bg-alt)', text: 'var(--text-sec)' };

const EXAM_FILTERS = ['All', 'UPSC', 'APPSC', 'TSPSC', 'APSLPRB', 'TSLPRB'] as const;

export function CurrentAffairsView({ setView, startPractice }: CurrentAffairsViewProps) {
  const [items, setItems] = useState<CurrentAffairsItem[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [examFilter, setExamFilter] = useState<(typeof EXAM_FILTERS)[number]>('All');

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ limit: '20' });
      if (examFilter !== 'All') params.set('exam', examFilter);
      const res = await withTimeout(
        fetch(`${API_BASE}/current-affairs?${params.toString()}`),
        10000,
        'Current affairs request timed out',
      );
      if (!res.ok) throw new Error(`Request failed (${res.status})`);
      const data = (await res.json()) as { items: CurrentAffairsItem[] };
      setItems(data.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load current affairs');
      setItems(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [examFilter]);

  const emptyState = !loading && !error && (items?.length ?? 0) === 0;

  return (
    <div style={{ maxWidth: 720, margin: '0 auto', padding: '0 16px 48px' }}>
      <header style={{ padding: '24px 0 16px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
          <span style={{ width: 32, height: 32, borderRadius: 9, display: 'grid', placeItems: 'center', background: 'var(--green-soft)', color: 'var(--green)' }}>
            <Newspaper size={16} />
          </span>
          <h1 style={{ fontFamily: 'var(--font-sans)', fontSize: 22, fontWeight: 800, color: C.text, margin: 0 }}>Current Affairs</h1>
        </div>
        <p style={{ fontSize: 13, color: C.textSec, margin: 0 }}>
          Syllabus-relevant news, tagged by subject, with the prelims angle spelled out.
        </p>
      </header>

      <div style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 4, marginBottom: 16 }}>
        {EXAM_FILTERS.map((exam) => (
          <button
            key={exam}
            type="button"
            onClick={() => setExamFilter(exam)}
            style={{
              flex: '0 0 auto',
              padding: '7px 14px',
              borderRadius: 999,
              border: `1px solid ${examFilter === exam ? 'var(--green)' : C.border}`,
              background: examFilter === exam ? 'var(--green-soft)' : 'transparent',
              color: examFilter === exam ? 'var(--green)' : C.textSec,
              fontSize: 12.5,
              fontWeight: 700,
              cursor: 'pointer',
              whiteSpace: 'nowrap',
            }}
          >
            {exam}
          </button>
        ))}
      </div>

      {loading && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {[0, 1, 2].map((i) => (
            <div key={i} className="ui-skeleton-pulse" style={{ height: 140, borderRadius: 16 }} />
          ))}
        </div>
      )}

      {error && !loading && (
        <div style={{ padding: '16px', borderRadius: 12, border: `1px solid ${C.warn}40`, background: C.warnDim, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <span style={{ fontSize: 13, color: C.textSec }}>{error}</span>
          <button onClick={() => void load()} style={{ padding: '6px 12px', borderRadius: 8, border: `1px solid ${C.border}`, background: C.surface, color: C.text, cursor: 'pointer', fontSize: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
            <RefreshCw size={13} /> Retry
          </button>
        </div>
      )}

      {emptyState && (
        <div style={{ padding: '48px 16px', textAlign: 'center' }}>
          <p style={{ fontSize: 13, color: C.textSec }}>No current affairs items for this filter yet.</p>
        </div>
      )}

      {!loading && !error && items && items.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {items.map((item) => {
            const subjectStyle = SUBJECT_COLORS[item.subject] || DEFAULT_SUBJECT_STYLE;
            return (
              <article
                key={item.id}
                className="glass-panel"
                style={{ borderRadius: 18, padding: '18px 20px', border: `1px solid ${C.border}` }}
              >
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                  <span style={{ padding: '4px 10px', borderRadius: 999, background: subjectStyle.bg, color: subjectStyle.text, fontSize: 10.5, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                    {item.subject}
                  </span>
                  {item.gs_paper.map((gs) => (
                    <span key={gs} style={{ padding: '4px 10px', borderRadius: 999, background: 'var(--bg-alt)', color: C.textSec, fontSize: 10.5, fontWeight: 700 }}>
                      {gs}
                    </span>
                  ))}
                  <span style={{ marginLeft: 'auto', fontSize: 11, color: C.textTert }}>
                    {new Date(item.published_date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
                  </span>
                </div>

                <h2 style={{ fontFamily: 'var(--font-sans)', fontSize: 15.5, fontWeight: 700, color: C.text, margin: '0 0 6px', lineHeight: 1.35 }}>
                  {item.title}
                </h2>
                <p style={{ fontSize: 13, color: C.textSec, lineHeight: 1.55, margin: '0 0 10px' }}>{item.summary}</p>

                {item.prelims_angle && (
                  <div style={{ padding: '10px 12px', borderRadius: 10, background: 'var(--bg-alt)', border: `1px solid ${C.border}`, marginBottom: item.linked_questions.length ? 10 : 0 }}>
                    <p style={{ fontSize: 10, fontWeight: 800, color: 'var(--green)', textTransform: 'uppercase', letterSpacing: '0.05em', margin: '0 0 4px' }}>Prelims angle</p>
                    <p style={{ fontSize: 12.5, color: C.textSec, lineHeight: 1.5, margin: 0 }}>{item.prelims_angle}</p>
                  </div>
                )}

                {item.linked_questions.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {item.linked_questions.map((q) => (
                      <button
                        key={q.id}
                        type="button"
                        onClick={() => startPractice?.(q.exam, q.year, q.subject)}
                        style={{
                          display: 'flex', alignItems: 'center', gap: 8, width: '100%', textAlign: 'left',
                          padding: '8px 10px', borderRadius: 9, border: `1px solid var(--blue)`,
                          background: 'var(--blue-soft)', color: 'var(--blue)', cursor: startPractice ? 'pointer' : 'default',
                          fontSize: 11.5, fontWeight: 700,
                        }}
                      >
                        <BookOpen size={13} style={{ flexShrink: 0 }} />
                        <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          Asked before — {q.exam} {q.year}
                        </span>
                      </button>
                    ))}
                  </div>
                )}

                {item.source_url && (
                  <a
                    href={item.source_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 4, marginTop: 10, fontSize: 11, color: C.textTert, textDecoration: 'none' }}
                  >
                    <ExternalLink size={11} /> {item.source}
                  </a>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
