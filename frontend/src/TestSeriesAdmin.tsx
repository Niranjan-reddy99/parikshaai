import { useCallback, useEffect, useMemo, useState } from 'react';
import { ImageDown, Lock, RefreshCw, Trash2, Unlock, Wand2 } from 'lucide-react';
import { downloadCanvas, drawPoster } from '../../src/lib/testSeriesImages';
import { API_BASE, adminHeaders } from './lib/adminApi';

/* Owner screen for the Test Series (backend/routers/test_series.py):
   create a test, build its paper from verified bank questions, check and fix
   answers or explanations, then lock it so students can see it. Times are entered
   in India time. */

const SERIES = [
  { key: 'appsc-group-1', label: 'APPSC Group 1', exams: ['APPSC GROUP 1 PRELIMS'] },
  {
    key: 'appsc-group-2', label: 'APPSC Group 2',
    exams: ['APPSC GROUP 2 PRELIMS', 'APPSC Group II Mains Paper I', 'APPSC Group II Mains Paper II'],
  },
];
const ALL_EXAMS = Array.from(new Set([
  ...SERIES.flatMap(s => s.exams), 'APPSC Group-IV Services Paper 1',
]));

interface AdminTest {
  id: string; slug: string; series: string; title: string; exam_name: string; description: string;
  start_opens_at: string; start_closes_at: string; duration_minutes: number; results_at: string;
  marking: { correct: number; wrong: number }; status: 'draft' | 'locked' | 'scored' | 'published';
  question_count: number; pdf_url: string | null; pdf_url_te: string | null;
}

interface PaperRow {
  id: string; position: number; question_text: string; passage: string | null;
  options: Record<string, string>; correct_answer: string; subject: string; topic: string;
  explanation: string; explanation_te: string; image_url: string | null; source_question_id: string | null;
}

interface Detail { test: AdminTest; questions: PaperRow[]; problems: string[]; warnings: string[]; registered_count: number }

interface FormState {
  slug: string; series: string; title: string; exam_name: string; description: string;
  opens: string; closes: string; duration: string; results: string;
  correct: string; wrong: string; pdf_url: string; pdf_url_te: string;
}

// ── India-time helpers for <input type="datetime-local"> ──

function toIstInput(iso: string): string {
  const d = new Date(new Date(iso).getTime() + 330 * 60_000);
  return d.toISOString().slice(0, 16);
}

function fromIstInput(value: string): string {
  return `${value}:00+05:30`;
}

function nextSundayAt(hour: number, minute = 0): string {
  const nowIst = new Date(Date.now() + 330 * 60_000);
  const day = nowIst.getUTCDay();
  const add = day === 0 ? 7 : 7 - day;
  const target = new Date(Date.UTC(nowIst.getUTCFullYear(), nowIst.getUTCMonth(), nowIst.getUTCDate() + add, hour, minute));
  return target.toISOString().slice(0, 16);
}

function showIst(iso: string): string {
  return new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });
}

function emptyForm(): FormState {
  return {
    slug: '', series: 'appsc-group-2', title: '', exam_name: '', description: '',
    opens: nextSundayAt(9), closes: nextSundayAt(10), duration: '150', results: nextSundayAt(21),
    correct: '1', wrong: '0', pdf_url: '', pdf_url_te: '',
  };
}

function formFrom(t: AdminTest): FormState {
  return {
    slug: t.slug, series: t.series || '', title: t.title, exam_name: t.exam_name, description: t.description || '',
    opens: toIstInput(t.start_opens_at), closes: toIstInput(t.start_closes_at), duration: String(t.duration_minutes),
    results: toIstInput(t.results_at), correct: String(t.marking?.correct ?? 1), wrong: String(t.marking?.wrong ?? 0),
    pdf_url: t.pdf_url || '', pdf_url_te: t.pdf_url_te || '',
  };
}

async function readError(res: Response): Promise<string> {
  try {
    const data = await res.json();
    const detail = data?.detail;
    if (typeof detail === 'string') return detail;
    if (detail?.problems) return (detail.problems as string[]).join(' ');
    if (Array.isArray(detail)) return detail.map((d: { msg?: string; loc?: string[] }) => `${d.loc?.slice(-1)[0] ?? ''}: ${d.msg}`).join('; ');
  } catch { /* not JSON */ }
  return `Request failed (${res.status})`;
}

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(await adminHeaders()), ...(init.headers || {}) },
  });
  if (!res.ok) throw new Error(await readError(res));
  return res.json() as Promise<T>;
}

const STATUS_COLOR: Record<string, string> = { draft: '#64748b', locked: '#2563eb', scored: '#d97706', published: '#16a34a' };

export function TestSeriesAdmin() {
  const [tests, setTests] = useState<AdminTest[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [editing, setEditing] = useState(false);
  const [message, setMessage] = useState<{ tone: 'ok' | 'bad'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const loadList = useCallback(async () => {
    try {
      const res = await call<{ tests: AdminTest[] }>('/admin/test-series');
      setTests(res.tests);
    } catch (err) {
      setMessage({ tone: 'bad', text: err instanceof Error ? err.message : 'Could not load tests.' });
    }
  }, []);

  const loadDetail = useCallback(async (slug: string) => {
    try {
      const res = await call<Detail>(`/admin/test-series/${slug}`);
      setDetail(res);
    } catch (err) {
      setMessage({ tone: 'bad', text: err instanceof Error ? err.message : 'Could not load the test.' });
    }
  }, []);

  useEffect(() => { void loadList(); }, [loadList]);
  useEffect(() => { if (selected) void loadDetail(selected); else setDetail(null); }, [selected, loadDetail]);

  const run = async (what: () => Promise<string | void>) => {
    setBusy(true);
    setMessage(null);
    try {
      const text = await what();
      if (text) setMessage({ tone: 'ok', text });
    } catch (err) {
      setMessage({ tone: 'bad', text: err instanceof Error ? err.message : 'Something went wrong.' });
    } finally {
      setBusy(false);
    }
  };

  const saveTest = () => run(async () => {
    const body = {
      slug: form.slug.trim(), series: form.series, title: form.title.trim(), exam_name: form.exam_name.trim(),
      description: form.description, start_opens_at: fromIstInput(form.opens), start_closes_at: fromIstInput(form.closes),
      duration_minutes: Number(form.duration), results_at: fromIstInput(form.results),
      marking_correct: Number(form.correct), marking_wrong: Number(form.wrong),
      pdf_url: form.pdf_url.trim() || null, pdf_url_te: form.pdf_url_te.trim() || null,
    };
    await call('/admin/test-series', { method: 'POST', body: JSON.stringify(body) });
    setEditing(false);
    await loadList();
    setSelected(body.slug);
    await loadDetail(body.slug);
    return 'Test saved.';
  });

  const startNew = () => { setSelected(null); setForm(emptyForm()); setEditing(true); };
  const startEdit = () => { if (detail) { setForm(formFrom(detail.test)); setEditing(true); } };

  return (
    <div className="tab-content">
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(260px, 320px) 1fr', gap: 20, alignItems: 'start' }}>
        <section className="panel">
          <div className="section-header">
            <div>
              <div className="section-kicker">Test Series</div>
              <h2>Tests</h2>
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <button className="icon-button" onClick={() => void loadList()} title="Reload"><RefreshCw size={14} /></button>
              <button className="primary-button" onClick={startNew}>New test</button>
            </div>
          </div>
          <div style={{ display: 'grid', gap: 8 }}>
            {tests.map(t => (
              <button
                key={t.slug}
                type="button"
                className={`job-card ${selected === t.slug ? 'job-card-active' : ''}`}
                style={{ textAlign: 'left' }}
                onClick={() => { setEditing(false); setSelected(t.slug); }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                  <strong style={{ fontSize: 13 }}>{t.title}</strong>
                  <span style={{ fontSize: 11, fontWeight: 700, color: STATUS_COLOR[t.status] }}>{t.status}</span>
                </div>
                <div style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}>
                  {SERIES.find(s => s.key === t.series)?.label || t.series || 'No series'} · {showIst(t.start_opens_at)} · {t.question_count} Qs
                </div>
              </button>
            ))}
            {!tests.length && <p style={{ fontSize: 13, color: '#64748b' }}>No tests yet. Press “New test”.</p>}
          </div>
        </section>

        <div style={{ display: 'grid', gap: 16 }}>
          {message && (
            <div className="panel" style={{ borderColor: message.tone === 'ok' ? '#86efac' : '#fca5a5', background: message.tone === 'ok' ? '#f0fdf4' : '#fef2f2', fontSize: 13 }}>
              {message.text}
            </div>
          )}

          {editing && <TestForm form={form} setForm={setForm} busy={busy} onSave={() => void saveTest()} onCancel={() => setEditing(false)} isNew={!selected} />}

          {!editing && detail && (
            <TestPanel
              detail={detail}
              busy={busy}
              run={run}
              onEdit={startEdit}
              reload={async () => { await loadDetail(detail.test.slug); await loadList(); }}
            />
          )}

          {!editing && !detail && (
            <section className="panel">
              <h2>How it works</h2>
              <ol style={{ fontSize: 13, color: '#374151', lineHeight: 1.7, paddingLeft: 18 }}>
                <li>New test: pick the series, set the date (India time), the start window, the time allowed, the results time and the official marking.</li>
                <li>Build the paper: “Fill from bank” picks verified questions from the papers you choose, keeping each subject’s share. Or keep your own paper.</li>
                <li>Check every question. Fix a key or an explanation, or remove a question, then “Save paper”.</li>
                <li>Lock: students can see and register. The paper cannot change after someone starts.</li>
                <li>Scoring and results happen on their own at the results time.</li>
              </ol>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

function TestForm({ form, setForm, busy, onSave, onCancel, isNew }: {
  form: FormState; setForm: (f: FormState) => void; busy: boolean; onSave: () => void; onCancel: () => void; isNew: boolean;
}) {
  const set = (key: keyof FormState) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value });
  return (
    <section className="panel">
      <div className="section-header">
        <div>
          <div className="section-kicker">{isNew ? 'New test' : 'Edit test'}</div>
          <h2>{form.title || 'Untitled test'}</h2>
        </div>
      </div>
      <div className="field-grid">
        <label className="field"><span>Series</span>
          <select value={form.series} onChange={set('series')}>
            {SERIES.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
          </select>
        </label>
        <label className="field"><span>Address (slug)</span>
          <input value={form.slug} onChange={set('slug')} placeholder="appsc-group-2-mock-1" disabled={!isNew} />
          <small>parikshagpt.in/test-series/{form.slug || '…'}</small>
        </label>
        <label className="field field-span-full"><span>Title</span>
          <input value={form.title} onChange={set('title')} placeholder="APPSC Group 2 Open Mock 1" />
        </label>
        <label className="field field-span-full"><span>Exam (shown under the title)</span>
          <input value={form.exam_name} onChange={set('exam_name')} placeholder="APPSC Group 2 Prelims pattern" />
        </label>
        <label className="field"><span>Start window opens (India time)</span><input type="datetime-local" value={form.opens} onChange={set('opens')} /></label>
        <label className="field"><span>Start window closes</span><input type="datetime-local" value={form.closes} onChange={set('closes')} /></label>
        <label className="field"><span>Time allowed (minutes)</span><input type="number" min={5} max={300} value={form.duration} onChange={set('duration')} /></label>
        <label className="field"><span>Results at</span><input type="datetime-local" value={form.results} onChange={set('results')} /></label>
        <label className="field"><span>Marks for a right answer</span><input type="number" step="0.01" min={0.01} value={form.correct} onChange={set('correct')} /></label>
        <label className="field"><span>Marks taken off for a wrong answer</span><input type="number" step="0.01" min={0} value={form.wrong} onChange={set('wrong')} />
          <small>Use the exam’s official scheme (check the notification).</small>
        </label>
        <label className="field field-span-full"><span>Description (optional)</span>
          <textarea rows={3} value={form.description} onChange={set('description')} style={{ border: '1px solid #d1d5db', borderRadius: 10, padding: '9px 12px' }} />
        </label>
        <label className="field"><span>Solutions PDF link (shown after results)</span><input value={form.pdf_url} onChange={set('pdf_url')} /></label>
        <label className="field"><span>Telugu PDF link</span><input value={form.pdf_url_te} onChange={set('pdf_url_te')} /></label>
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
        <button className="primary-button" onClick={onSave} disabled={busy || !form.slug || !form.title || !form.exam_name}>Save test</button>
        <button className="ghost-button" onClick={onCancel} disabled={busy}>Cancel</button>
      </div>
    </section>
  );
}

const SERIES_TE: Record<string, string> = { 'appsc-group-1': 'గ్రూప్ 1', 'appsc-group-2': 'గ్రూప్ 2' };

/** Download a poster made from the test's real details (date, time, questions). */
async function poster(test: AdminTest, shape: 'square' | 'story'): Promise<void> {
  const canvas = drawPoster({
    title: test.title,
    seriesLabel: SERIES.find(x => x.key === test.series)?.label ?? '',
    seriesTe: SERIES_TE[test.series] ?? '',
    opensAt: test.start_opens_at,
    closesAt: test.start_closes_at,
    durationMinutes: test.duration_minutes,
    questionCount: test.question_count,
    url: `https://parikshagpt.in/test-series/${test.slug}`,
  }, shape);
  await downloadCanvas(canvas, `${test.slug}-${shape}.png`);
}

function TestPanel({ detail, busy, run, onEdit, reload }: {
  detail: Detail; busy: boolean; run: (what: () => Promise<string | void>) => Promise<void>;
  onEdit: () => void; reload: () => Promise<void>;
}) {
  const { test } = detail;
  const draft = test.status === 'draft';
  const seriesInfo = SERIES.find(s => s.key === test.series);
  const [exams, setExams] = useState<string[]>(() => seriesInfo?.exams.slice(0, 1) ?? []);
  const [count, setCount] = useState('150');
  const [skipUsed, setSkipUsed] = useState(true);
  const [rows, setRows] = useState<PaperRow[]>(detail.questions);
  const [changed, setChanged] = useState(false);
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => { setRows(detail.questions); setChanged(false); }, [detail]);
  useEffect(() => { setExams(seriesInfo?.exams.slice(0, 1) ?? []); }, [test.slug]); // eslint-disable-line react-hooks/exhaustive-deps

  const subjects = useMemo(() => {
    const out: Record<string, number> = {};
    rows.forEach(r => { out[r.subject] = (out[r.subject] || 0) + 1; });
    return Object.entries(out).sort((a, b) => b[1] - a[1]);
  }, [rows]);

  const update = (id: string, patch: Partial<PaperRow>) => {
    setRows(prev => prev.map(r => (r.id === id ? { ...r, ...patch } : r)));
    setChanged(true);
  };
  const remove = (id: string) => { setRows(prev => prev.filter(r => r.id !== id)); setChanged(true); };

  const fill = () => run(async () => {
    const res = await call<{ saved: number; pool: number; short_by: number; seed: number; problems: string[] }>(
      `/admin/test-series/${test.slug}/fill`,
      { method: 'POST', body: JSON.stringify({ exam_names: exams, count: Number(count), skip_used: skipUsed }) },
    );
    await reload();
    return `Picked ${res.saved} questions from ${res.pool} verified ones (seed ${res.seed}).`
      + (res.short_by ? ` ${res.short_by} short of ${count}: add more papers.` : '')
      + (res.problems.length ? ` ${res.problems.length} problems to fix.` : '');
  });

  const savePaper = () => run(async () => {
    const questions = rows.map(r => (r.source_question_id
      ? {
        question_id: r.source_question_id, subject: r.subject, topic: r.topic,
        explanation: r.explanation, explanation_te: r.explanation_te, correct_answer: r.correct_answer,
      }
      : {
        question_text: r.question_text, passage: r.passage, options: r.options, correct_answer: r.correct_answer,
        subject: r.subject, topic: r.topic, explanation: r.explanation, explanation_te: r.explanation_te, image_url: r.image_url,
      }));
    const res = await call<{ saved: number; problems: string[] }>(`/admin/test-series/${test.slug}/questions`, {
      method: 'PUT', body: JSON.stringify({ questions }),
    });
    await reload();
    return `Paper saved: ${res.saved} questions.${res.problems.length ? ` ${res.problems.length} problems left.` : ''}`;
  });

  const lock = () => run(async () => {
    if (!window.confirm('Lock this test? Students will see it and can register. Check every answer first.')) return;
    const res = await call<{ questions: number; warnings: string[] }>(`/admin/test-series/${test.slug}/lock`, { method: 'POST' });
    await reload();
    return `Locked with ${res.questions} questions.${res.warnings.length ? ` ${res.warnings.join(' ')}` : ''}`;
  });
  const unlock = () => run(async () => {
    await call(`/admin/test-series/${test.slug}/unlock`, { method: 'POST' });
    await reload();
    return 'Back to draft.';
  });

  return (
    <>
      <section className="panel">
        <div className="section-header">
          <div>
            <div className="section-kicker">{seriesInfo?.label || test.series || 'No series'} · <span style={{ color: STATUS_COLOR[test.status] }}>{test.status}</span></div>
            <h2>{test.title}</h2>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            {test.status !== 'published' && <button className="ghost-button" onClick={onEdit} disabled={busy}>Edit details</button>}
            {draft && <button className="primary-button" onClick={() => void lock()} disabled={busy || changed || detail.problems.length > 0}><Lock size={14} /> Lock &amp; open</button>}
            {test.status === 'locked' && <button className="secondary-button" onClick={() => void unlock()} disabled={busy}><Unlock size={14} /> Unlock</button>}
          </div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10, fontSize: 13 }}>
          <div><b>Start window</b><br />{showIst(test.start_opens_at)} – {showIst(test.start_closes_at).split(', ').slice(-1)[0]}</div>
          <div><b>Time allowed</b><br />{test.duration_minutes} min</div>
          <div><b>Results</b><br />{showIst(test.results_at)}</div>
          <div><b>Marking</b><br />+{test.marking.correct} / −{test.marking.wrong}</div>
          <div><b>Registered</b><br />{detail.registered_count}</div>
          <div><b>Student page</b><br /><a href={`https://parikshagpt.in/test-series/${test.slug}`} target="_blank" rel="noreferrer">/test-series/{test.slug}</a></div>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12, alignItems: 'center' }}>
          <b style={{ fontSize: 13 }}>Poster for Telegram / WhatsApp / Instagram:</b>
          <button className="ghost-button" onClick={() => void poster(test, 'square')}><ImageDown size={14} /> Square (post)</button>
          <button className="ghost-button" onClick={() => void poster(test, 'story')}><ImageDown size={14} /> Tall (status / story)</button>
        </div>
        {detail.problems.length > 0 && (
          <div style={{ marginTop: 12, padding: 10, borderRadius: 10, background: '#fef2f2', color: '#b91c1c', fontSize: 12.5 }}>
            <b>Fix before locking:</b> {detail.problems.slice(0, 12).join(' ')}{detail.problems.length > 12 ? ' …' : ''}
          </div>
        )}
        {detail.warnings.length > 0 && (
          <div style={{ marginTop: 8, padding: 10, borderRadius: 10, background: '#fffbeb', color: '#92400e', fontSize: 12.5 }}>
            {detail.warnings.join(' ')}
          </div>
        )}
      </section>

      {draft && (
        <section className="panel">
          <div className="section-header">
            <div>
              <div className="section-kicker">Build the paper</div>
              <h2>Fill from verified bank questions</h2>
            </div>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
            {ALL_EXAMS.map(name => (
              <label key={name} className="toggle-pill">
                <input
                  type="checkbox"
                  checked={exams.includes(name)}
                  onChange={e => setExams(prev => (e.target.checked ? [...prev, name] : prev.filter(n => n !== name)))}
                />
                {name}
              </label>
            ))}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
            <label className="field" style={{ width: 140 }}><span>Questions</span>
              <input type="number" min={1} max={300} value={count} onChange={e => setCount(e.target.value)} />
            </label>
            <label className="toggle-pill"><input type="checkbox" checked={skipUsed} onChange={e => setSkipUsed(e.target.checked)} /> Skip questions used in other tests</label>
            <button className="primary-button" onClick={() => void fill()} disabled={busy || !exams.length}><Wand2 size={14} /> Fill from bank</button>
          </div>
          <p style={{ fontSize: 12, color: '#64748b', marginTop: 8 }}>
            Replaces the current draft paper. Only practice-ready, visible questions with a key are used; the same question from two years is taken once.
          </p>
        </section>
      )}

      <section className="panel">
        <div className="section-header">
          <div>
            <div className="section-kicker">Paper · {rows.length} questions</div>
            <h2>{subjects.map(([s, n]) => `${s} ${n}`).join(' · ') || 'No questions yet'}</h2>
          </div>
          {draft && <button className="primary-button" onClick={() => void savePaper()} disabled={busy || !changed || !rows.length}>Save paper</button>}
        </div>
        <div style={{ display: 'grid', gap: 8 }}>
          {rows.map((r, i) => {
            const isOpen = open === r.id;
            return (
              <div key={r.id} style={{ border: '1px solid #e5e9f0', borderRadius: 12, padding: 10, background: r.explanation ? '#fff' : '#fffbeb' }}>
                <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start', cursor: 'pointer' }} onClick={() => setOpen(isOpen ? null : r.id)}>
                  <b style={{ width: 34, flex: 'none' }}>Q{i + 1}</b>
                  <div style={{ flex: 1, fontSize: 13 }}>
                    <div style={{ color: '#64748b', fontSize: 11.5, marginBottom: 2 }}>{r.subject}{r.topic ? ` · ${r.topic}` : ''} · key {r.correct_answer}{r.explanation ? '' : ' · no explanation'}</div>
                    <div style={{ whiteSpace: isOpen ? 'pre-wrap' : 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.question_text}</div>
                  </div>
                  {draft && (
                    <button className="icon-button" title="Remove from paper" onClick={e => { e.stopPropagation(); remove(r.id); }}><Trash2 size={14} /></button>
                  )}
                </div>
                {isOpen && (
                  <div style={{ marginTop: 10, display: 'grid', gap: 8, fontSize: 13 }}>
                    {r.passage && <div style={{ background: '#f5f3ff', padding: 8, borderRadius: 8, whiteSpace: 'pre-wrap' }}>{r.passage}</div>}
                    {r.image_url && <img src={r.image_url} alt="" style={{ maxWidth: 360, borderRadius: 8 }} />}
                    {Object.entries(r.options).map(([k, v]) => (
                      <label key={k} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', padding: 6, borderRadius: 8, background: r.correct_answer === k ? '#dcfce7' : '#f8fafc' }}>
                        <input type="radio" name={`key-${r.id}`} checked={r.correct_answer === k} disabled={!draft} onChange={() => update(r.id, { correct_answer: k })} />
                        <b>{k}</b><span>{v}</span>
                      </label>
                    ))}
                    <label className="field"><span>Explanation (English)</span>
                      <textarea rows={4} value={r.explanation} disabled={!draft} onChange={e => update(r.id, { explanation: e.target.value })} style={{ border: '1px solid #d1d5db', borderRadius: 10, padding: 8 }} />
                    </label>
                    <label className="field"><span>Explanation (Telugu)</span>
                      <textarea rows={3} value={r.explanation_te} disabled={!draft} onChange={e => update(r.id, { explanation_te: e.target.value })} style={{ border: '1px solid #d1d5db', borderRadius: 10, padding: 8 }} />
                    </label>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </>
  );
}
