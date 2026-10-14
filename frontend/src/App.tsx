import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock3,
  Crop as CropIcon,
  FilePenLine,
  FileText,
  Loader2,
  Newspaper,
  Plus,
  RefreshCw,
  Search,
  Shield,
  Trash,
  Trash2,
  Upload,
  X,
  Zap,
} from 'lucide-react';
import ReactCrop, { type Crop, type PixelCrop } from 'react-image-crop';
import 'react-image-crop/dist/ReactCrop.css';
import {
  GoogleAuthProvider,
  User,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import { API_BASE, adminHeaders, hasAdminAuth, setAdminAuthToken } from './lib/adminApi';
import { DiagramAwareText } from './DiagramPreview';
import { auth } from './firebase';

type Phase = 'idle' | 'uploading' | 'processing' | 'done' | 'error';
type Mode = 'auto' | 'answer_key' | 'visual' | 'cbt' | 'pattern';

type UploadConflict = {
  type: 'file' | 'exam';
  message: string;
  existingExamName?: string;
  existingExamYear?: string;
};

type Job = {
  id: string;
  filename?: string;
  exam_name?: string;
  exam_year?: number;
  paper_id?: string | null;
  status?: string;
  progress?: number;
  error_log?: string;
  updated_at?: string;
};

type ReviewTarget = {
  examName: string;
  examYear: number;
};

type ExplanationCoverage = {
  generated: number;
  missing: number;
  coverage_pct: number;
  eligible_total: number;
  eligible_generated: number;
  eligible_missing: number;
  eligible_coverage_pct: number;
  unverified_or_invalid: number;
};

type RepairQueuePaper = {
  exam: string;
  exam_name: string;
  exam_year: number;
  publishable: boolean;
  likely_publishable_with_hidden_rows: boolean;
  blocked: boolean;
  reupload_needed?: boolean;
  visible_question_count: number;
  hidden_question_count: number;
  paper_blocker_count: number;
  row_blocker_count: number;
  verified_answer_count?: number;
  explanations?: ExplanationCoverage;
};

type RepairQueueItem = {
  exam: string;
  exam_name: string;
  exam_year: number;
  question_number?: number | null;
  question_id?: string | null;
  question_text?: string;
  option_a?: string;
  option_b?: string;
  option_c?: string;
  option_d?: string;
  correct_answer?: string;
  subject?: string;
  topic?: string;
  subtopic?: string;
  difficulty?: string;
  question_type?: string;
  concept?: string;
  passage?: string;
  has_image?: boolean;
  image_url?: string | null;
  is_active?: boolean;
  needs_review?: boolean;
  issue_type: string;
  severity: string;
  publish_blocker: string;
  repair_path: string;
  priority: string;
  safe_to_hide: boolean;
  reasons: string[];
};

type AdminQuestion = {
  id: string;
  question_text: string;
  question_number?: number | null;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  correct_answer: string;
  subject: string;
  topic: string;
  subtopic: string;
  difficulty: string;
  concept?: string;
  question_type?: string;
  passage?: string;
  exam_name: string;
  exam_year: number;
  is_active?: boolean;
  needs_review?: boolean;
  has_image?: boolean;
  image_url?: string | null;
  public_visibility?: string;
};

type ReviewWorkspace = {
  paper: RepairQueuePaper | null;
  repairItems: RepairQueueItem[];
  questions: AdminQuestion[];
};

type QuestionEditorModalProps = {
  question: AdminQuestion;
  onClose: () => void;
  onSaved: (question: AdminQuestion) => void;
  onDeleted?: (questionId: string) => void;
};

const ACTIVE_JOB_KEY = 'pariksha_admin_active_upload_job';

type TagJobStatus = {
  running: boolean;
  tagged: number;
  total: number;
  errors: number;
  started_at: string | null;
  finished_at: string | null;
  error: string | null;
  untagged_remaining: number;
};

function PatternTagSection({ visible }: { visible: boolean }) {
  const [status, setStatus] = React.useState<TagJobStatus | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [fetchError, setFetchError] = React.useState<string | null>(null);
  const pollRef = React.useRef<ReturnType<typeof setInterval> | null>(null);

  const startPolling = React.useCallback((fetchFn: () => Promise<void>) => {
    if (pollRef.current) return;
    pollRef.current = setInterval(() => void fetchFn(), 3000);
  }, []);

  const stopPolling = React.useCallback(() => {
    if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null; }
  }, []);

  const fetchStatus = React.useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/admin/tag-patterns-status`, { headers: await adminHeaders() });
      if (!res.ok) { setFetchError(`Status check failed: ${res.status}`); return; }
      const data: TagJobStatus = await res.json();
      setStatus(data);
      setFetchError(null);
      if (!data.running) stopPolling();
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      setFetchError(`Could not reach backend: ${msg}`);
    }
  }, [stopPolling]);

  React.useEffect(() => {
    if (!visible) return;
    void fetchStatus();
  }, [visible, fetchStatus]);

  React.useEffect(() => {
    return () => stopPolling();
  }, [stopPolling]);

  const triggerTag = async (force: boolean) => {
    setLoading(true);
    setFetchError(null);
    // Optimistically mark running so the UI responds immediately
    setStatus(prev => ({
      running: true, tagged: prev?.tagged ?? 0, total: prev?.total ?? 0,
      errors: prev?.errors ?? 0, started_at: new Date().toISOString(),
      finished_at: null, error: null,
      untagged_remaining: prev?.untagged_remaining ?? -1,
    }));
    try {
      const res = await fetch(
        `${API_BASE}/admin/tag-patterns-all?limit=20000${force ? '&force=true' : ''}`,
        { method: 'POST', headers: await adminHeaders() },
      );
      if (!res.ok) {
        const text = await res.text().catch(() => res.statusText);
        setFetchError(`Trigger failed (${res.status}): ${text}`);
        setStatus(prev => prev ? { ...prev, running: false } : null);
        return;
      }
      // Start polling immediately — don't wait for fetchStatus round-trip
      startPolling(fetchStatus);
      await fetchStatus();
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      setFetchError(`Network error: ${msg}`);
      setStatus(prev => prev ? { ...prev, running: false } : null);
    } finally {
      setLoading(false);
    }
  };

  if (!visible) return null;

  const untagged = status?.untagged_remaining ?? -1;
  const isRunning = status?.running ?? false;
  const allDone = untagged === 0;
  const pct = status?.total ? Math.min(100, Math.round((status.tagged / status.total) * 100)) : 0;

  return (
    <section className="panel" style={{ gridColumn: '1 / -1' }}>
      <div className="section-header">
        <div>
          <div className="section-kicker">Global tagging</div>
          <h2>Pattern tag all questions</h2>
        </div>
        {isRunning && (
          <div className="live-pill">
            <Loader2 size={14} className="spin" />
            Running
          </div>
        )}
      </div>

      <p style={{ fontSize: 13, color: 'var(--text-muted, #64748b)', marginBottom: 16, lineHeight: 1.5 }}>
        Tags every question with <strong>pattern</strong> (statement-based, assertion-reason…),{' '}
        <strong>trap</strong> (absolute-wording, negation…), <strong>skill</strong> (recall, elimination…), and <strong>style</strong>.
        Required for Pattern Practice in the learner app to work correctly.
      </p>

      <div className="stats-grid" style={{ marginBottom: 16 }}>
        <div className="stat-card">
          <span>Untagged questions</span>
          <strong style={{ color: allDone ? '#16a34a' : untagged > 0 ? '#d97706' : undefined }}>
            {untagged < 0 ? '…' : untagged.toLocaleString()}
          </strong>
        </div>
        {status?.finished_at && (
          <div className="stat-card">
            <span>Last run tagged</span>
            <strong>{status.tagged.toLocaleString()}</strong>
          </div>
        )}
        {status?.finished_at && (
          <div className="stat-card">
            <span>Last run errors</span>
            <strong style={{ color: status.errors > 0 ? '#dc2626' : '#16a34a' }}>{status.errors}</strong>
          </div>
        )}
      </div>

      {isRunning && (
        <div style={{ marginBottom: 16 }}>
          <div className="progress-wrap">
            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${pct}%` }} />
            </div>
            <div className="progress-meta">
              <span>{status?.tagged ?? 0} / {status?.total ?? '?'} tagged so far…</span>
              <strong>{pct}%</strong>
            </div>
          </div>
        </div>
      )}

      {status?.error && (
        <div className="alert-card alert-danger compact-alert" style={{ marginBottom: 12 }}>
          <AlertCircle size={16} />
          <div><strong>Tagger error</strong><p>{status.error}</p></div>
        </div>
      )}

      {fetchError && (
        <div className="alert-card alert-danger compact-alert" style={{ marginBottom: 12 }}>
          <AlertCircle size={16} />
          <div><strong>Request failed</strong><p>{fetchError}</p></div>
        </div>
      )}

      {!isRunning && status?.finished_at && !status.error && (
        <div className="alert-card alert-success compact-alert" style={{ marginBottom: 12 }}>
          <CheckCircle2 size={16} />
          <div>
            <strong>Last run complete</strong>
            <p>Tagged {status.tagged.toLocaleString()} questions with {status.errors} error(s). Finished {new Date(status.finished_at).toLocaleString('en-IN')}.</p>
          </div>
        </div>
      )}

      <div className="action-row">
        <button
          className="primary-button"
          onClick={() => void triggerTag(false)}
          disabled={isRunning || loading || allDone}
        >
          {isRunning ? (
            <><Loader2 size={16} className="spin" />Tagging in background…</>
          ) : allDone ? (
            <><CheckCircle2 size={16} />All questions tagged</>
          ) : (
            <><Upload size={16} />Tag all untagged ({untagged < 0 ? '?' : untagged.toLocaleString()})</>
          )}
        </button>
        <button
          className="secondary-button"
          onClick={() => void triggerTag(true)}
          disabled={isRunning || loading}
          title="Re-tag already tagged questions too"
        >
          Force re-tag everything
        </button>
        <button
          className="ghost-button"
          onClick={() => void fetchStatus()}
          disabled={isRunning}
        >
          <RefreshCw size={15} />
          Refresh count
        </button>
      </div>
    </section>
  );
}

interface PendingItem {
  id: string;
  source: string;
  source_url?: string | null;
  published_date: string;
  title: string;
  summary: string;
  why_in_news?: string | null;
  prelims_angle?: string | null;
  gs_paper?: string[];
  subject?: string;
  topic?: string;
  exam_relevance?: string[];
  linked_question_ids?: string[];
  linked_questions?: Array<{
    id: string;
    question_text: string;
    exam: string;
    year: number;
    subject: string;
  }>;
  highlights?: string[];
  trap_warning?: string | null;
  prelims_pointers?: string[];
  micro_quiz?: {
    question: string;
    options: string[];
    correctIndex: number;
    explanation: string;
  } | null;
  storage_status?: "database" | "local_only";
  needs_review?: boolean;
  is_active?: boolean;
}

function CurrentAffairsAdminSection() {
  const [status, setStatus] = useState<{
    database_connected: boolean;
    total_published: number;
    today_published: number;
    pending_items: number;
    today_pending: number;
    total_items: number;
    today_date: string;
  } | null>(null);

  const [activeSubTab, setActiveSubTab] = useState<'pending' | 'published' | 'tools'>('pending');
  const [pendingItems, setPendingItems] = useState<PendingItem[]>([]);
  const [publishedItems, setPublishedItems] = useState<PendingItem[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [actionInProgress, setActionInProgress] = useState<Record<string, 'approving' | 'rejecting'>>({});
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [rejectConfirmId, setRejectConfirmId] = useState<string | null>(null);
  const [examFilter, setExamFilter] = useState<'ALL' | 'REGIONAL' | 'APPSC' | 'TSPSC' | 'UPSC'>('ALL');
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const [scraping, setScraping] = useState(false);
  const [scrapeMessage, setScrapeMessage] = useState<string | null>(null);
  const [scrapeLimit, setScrapeLimit] = useState(10);
  const [editionSource, setEditionSource] = useState("all");

  const [regionalScraping, setRegionalScraping] = useState(false);
  const [regionalMessage, setRegionalMessage] = useState<string | null>(null);
  const [regionalRegion, setRegionalRegion] = useState<'ALL' | 'APPSC' | 'TSPSC'>('ALL');
  const [regionalSource, setRegionalSource] = useState<'ALL' | 'the_hindu' | 'telangana_today' | 'eenadu' | 'gazette'>('ALL');

  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [pdfSource, setPdfSource] = useState('PIB / Official Gazette');
  const [pdfDate, setPdfDate] = useState('2026-09-17');
  const [uploadingPdf, setUploadingPdf] = useState(false);
  const [uploadMessage, setUploadMessage] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const fetchStatus = useCallback(async () => {
    try {
      const hdrs = await adminHeaders();
      const res = await fetch(`${API_BASE}/admin/current-affairs/status`, { headers: hdrs });
      if (res.ok) {
        const data = await res.json();
        setStatus(data);
      }
    } catch { /* ignore */ }
  }, []);

  const fetchPending = useCallback(async () => {
    setLoadingList(true);
    try {
      const hdrs = await adminHeaders();
      const res = await fetch(`${API_BASE}/admin/current-affairs/pending`, { headers: hdrs });
      if (res.ok) {
        const data = await res.json();
        setPendingItems(data.items || []);
      }
    } catch { /* ignore */ }
    finally { setLoadingList(false); }
  }, []);

  const fetchPublished = useCallback(async () => {
    setLoadingList(true);
    try {
      const hdrs = await adminHeaders();
      const res = await fetch(`${API_BASE}/admin/current-affairs/published?limit=50`, { headers: hdrs });
      if (res.ok) {
        const data = await res.json();
        setPublishedItems(data.items || []);
      }
    } catch { /* ignore */ }
    finally { setLoadingList(false); }
  }, []);

  useEffect(() => {
    fetchStatus();
    fetchPending();
  }, [fetchStatus, fetchPending]);

  const handleApprove = async (item: PendingItem) => {
    setActionInProgress(prev => ({ ...prev, [item.id]: 'approving' }));
    // Optimistic removal
    setPendingItems(prev => prev.filter(it => it.id !== item.id));
    try {
      const hdrs = await adminHeaders();
      const res = await fetch(`${API_BASE}/admin/current-affairs/${item.id}/approve`, {
        method: 'POST',
        headers: hdrs,
      });
      const data = await res.json();
      if (res.ok) {
        setToast({ type: 'success', message: `✅ Approved & published to student app: "${item.title.slice(0, 50)}..."` });
        fetchStatus();
        fetchPublished();
      } else {
        setPendingItems(prev => [item, ...prev]);
        setToast({ type: 'error', message: `❌ Approval failed: ${data.detail || res.statusText}` });
      }
    } catch (e: any) {
      setPendingItems(prev => [item, ...prev]);
      setToast({ type: 'error', message: `❌ Approval failed: ${e?.message || 'Network error'}` });
    } finally {
      setActionInProgress(prev => {
        const next = { ...prev };
        delete next[item.id];
        return next;
      });
    }
  };

  const handleReject = async (item: PendingItem) => {
    if (rejectConfirmId !== item.id) {
      setRejectConfirmId(item.id);
      setTimeout(() => {
        setRejectConfirmId(curr => (curr === item.id ? null : curr));
      }, 4000);
      return;
    }
    setRejectConfirmId(null);
    setActionInProgress(prev => ({ ...prev, [item.id]: 'rejecting' }));
    // Optimistic removal from both lists
    setPendingItems(prev => prev.filter(it => it.id !== item.id));
    setPublishedItems(prev => prev.filter(it => it.id !== item.id));
    try {
      const hdrs = await adminHeaders();
      const res = await fetch(`${API_BASE}/admin/current-affairs/${item.id}/reject`, {
        method: 'POST',
        headers: hdrs,
      });
      const data = await res.json();
      if (res.ok) {
        setToast({ type: 'success', message: `🗑️ Permanently deleted: "${item.title.slice(0, 50)}..."` });
        fetchStatus();
      } else {
        setPendingItems(prev => [item, ...prev]);
        setToast({ type: 'error', message: `❌ Delete failed: ${data.detail || res.statusText}` });
      }
    } catch (e: any) {
      setPendingItems(prev => [item, ...prev]);
      setToast({ type: 'error', message: `❌ Delete failed: ${e?.message || 'Network error'}` });
    } finally {
      setActionInProgress(prev => {
        const next = { ...prev };
        delete next[item.id];
        return next;
      });
    }
  };

  const handleBatchApproveAll = async () => {
    if (pendingItems.length === 0) return;
    const itemsToApprove = pendingItems.filter(item => item.storage_status !== 'local_only');
    if (!itemsToApprove.length) {
      setToast({ type: 'error', message: 'These drafts exist only on this Mac. Scrape their sources again after installing the database migration.' });
      return;
    }
    setPendingItems([]);
    try {
      const hdrs = await adminHeaders();
      const res = await fetch(`${API_BASE}/admin/current-affairs/batch-review`, {
        method: 'POST',
        headers: { ...hdrs, 'Content-Type': 'application/json' },
        body: JSON.stringify({ approve_ids: itemsToApprove.map(i => i.id) }),
      });
      const data = await res.json();
      if (res.ok) {
        setToast({ type: data.failed_count ? 'error' : 'success', message: `Published ${data.approved || 0} articles; ${data.failed_count || 0} failed.${data.failures?.[0]?.error ? ` ${data.failures[0].error}` : ''}` });
        fetchPending();
        fetchStatus();
        fetchPublished();
      } else {
        setPendingItems(itemsToApprove);
        setToast({ type: 'error', message: '❌ Batch approval failed on server.' });
      }
    } catch (e: any) {
      setPendingItems(itemsToApprove);
      setToast({ type: 'error', message: `❌ Batch approval failed: ${e?.message}` });
    }
  };

  const handleBatchRejectAll = async () => {
    if (pendingItems.length === 0) return;
    const itemsToReject = [...pendingItems];
    setPendingItems([]);
    try {
      const hdrs = await adminHeaders();
      const res = await fetch(`${API_BASE}/admin/current-affairs/batch-review`, {
        method: 'POST',
        headers: { ...hdrs, 'Content-Type': 'application/json' },
        body: JSON.stringify({ reject_ids: itemsToReject.map(i => i.id) }),
      });
      const data = await res.json();
      if (res.ok) {
        setToast({ type: data.failed_count ? 'error' : 'success', message: `Deleted ${data.rejected || 0} articles; ${data.failed_count || 0} failed.` });
        fetchPending();
        fetchStatus();
      } else {
        setPendingItems(itemsToReject);
        setToast({ type: 'error', message: '❌ Batch delete failed on server.' });
      }
    } catch (e: any) {
      setPendingItems(itemsToReject);
      setToast({ type: 'error', message: `❌ Batch delete failed: ${e?.message}` });
    }
  };

  const handleScrapeToday = async () => {
    setScraping(true);
    setScrapeMessage(null);
    try {
      const hdrs = await adminHeaders();
      const res = await fetch(`${API_BASE}/admin/current-affairs/scrape-edition?limit=${scrapeLimit}&source=${editionSource}`, {
        method: 'POST',
        headers: hdrs,
      });
      const data = await res.json();
      if (res.ok) {
        setScrapeMessage(`${data.result?.failed_count ? '⚠️' : '✅'} Saved ${data.result?.ingested_count || 0} articles for review; ${data.result?.failed_count || 0} source/article issues.${data.result?.failures?.[0]?.error ? ` First issue (${data.result.failures[0].source || 'article'}): ${data.result.failures[0].error}` : ''}${!data.result?.ingested_count && !data.result?.failed_count ? ' No eligible new stories found in the last two days.' : ''}`);
        fetchStatus();
        fetchPending();
        setActiveSubTab('pending');
      } else {
        setScrapeMessage(`❌ ${data.detail || 'Scraping failed'}`);
      }
    } catch (e: any) {
      setScrapeMessage(`❌ ${e?.message || 'Scraping failed'}`);
    } finally {
      setScraping(false);
    }
  };

  const handleScrapeRegional = async () => {
    setRegionalScraping(true);
    setRegionalMessage(null);
    try {
      const hdrs = await adminHeaders();
      const res = await fetch(`${API_BASE}/admin/current-affairs/scrape-regional?region=${regionalRegion}&source=${regionalSource}&limit=6&auto_approve=false`, {
        method: 'POST',
        headers: hdrs,
      });
      const data = await res.json();
      if (res.ok) {
        const srcLabel = regionalSource === 'the_hindu' ? 'The Hindu' : regionalSource === 'telangana_today' ? 'Telangana Today' : regionalSource === 'eenadu' ? 'Eenadu Pratibha' : regionalSource === 'gazette' ? 'State Gazettes' : 'Regional Sources';
        setRegionalMessage(`${data.result?.failed_count ? '⚠️' : '✅'} Saved ${data.result?.ingested_count || 0} articles from ${srcLabel}; ${data.result?.failed_count || 0} failed.${data.result?.failures?.[0]?.error ? ` First failure: ${data.result.failures[0].error}` : ''}`);
        fetchStatus();
        fetchPending();
        setActiveSubTab('pending');
      } else {
        setRegionalMessage(`❌ ${data.detail || 'Regional scraping failed'}`);
      }
    } catch (e: any) {
      setRegionalMessage(`❌ ${e?.message || 'Regional scraping failed'}`);
    } finally {
      setRegionalScraping(false);
    }
  };

  const handleUploadPdf = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pdfFile) {
      setUploadError('Please choose a current affairs PDF or text file.');
      return;
    }
    setUploadingPdf(true);
    setUploadError(null);
    setUploadMessage(null);
    try {
      const form = new FormData();
      form.append('file', pdfFile);
      form.append('source', pdfSource.trim() || 'Uploaded Document');
      if (pdfDate) form.append('published_date', pdfDate);
      form.append('auto_approve', 'false');

      const hdrs = await adminHeaders();
      const res = await fetch(`${API_BASE}/admin/current-affairs/upload-pdf`, {
        method: 'POST',
        headers: hdrs,
        body: form,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.detail || data.message || `Upload failed (${res.status})`);
      }
      setUploadMessage(`✅ Extracted & ingested ${data.items_ingested || 0} items from ${pdfFile.name}! They are in the Pending Review queue.`);
      setPdfFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      fetchStatus();
      fetchPending();
      setActiveSubTab('pending');
    } catch (err: any) {
      setUploadError(err?.message || 'Current affairs document upload failed.');
    } finally {
      setUploadingPdf(false);
    }
  };

  return (
    <section className="panel" style={{ marginBottom: 24, border: '1px solid rgba(59,130,246,0.25)', overflow: 'hidden' }}>
      {/* ── Top Header with Stats ── */}
      <div className="section-header" style={{ flexWrap: 'wrap', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{
            width: 38, height: 38, borderRadius: 10,
            background: 'rgba(59,130,246,0.12)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            <Newspaper size={20} color="#2563eb" />
          </div>
          <div>
            <div className="section-kicker">Admin Review & Approval</div>
            <h2>Current Affairs Pipeline</h2>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          {status && (
            <div style={{ display: 'flex', gap: 6 }}>
              <span style={{
                fontSize: 12, padding: '4px 10px', borderRadius: 999,
                background: status.pending_items > 0 ? '#fef3c7' : '#f1f5f9',
                color: status.pending_items > 0 ? '#b45309' : '#64748b',
                fontWeight: 700, border: `1px solid ${status.pending_items > 0 ? '#fcd34d' : '#e2e8f0'}`,
              }}>
                ⏳ {status.pending_items} Pending Review
              </span>
              <span style={{
                fontSize: 12, padding: '4px 10px', borderRadius: 999,
                background: '#f0fdf4', color: '#166534', fontWeight: 700,
                border: '1px solid #bbf7d0',
              }}>
                ✅ {status.today_published} Published Today ({status.total_published} Total)
              </span>
            </div>
          )}
          <button
            className="ghost-button"
            onClick={() => { fetchStatus(); if (activeSubTab === 'pending') fetchPending(); else if (activeSubTab === 'published') fetchPublished(); }}
            title="Refresh"
          >
            <RefreshCw size={14} className={loadingList ? 'spin' : ''} />
          </button>
        </div>
      </div>

      {/* ── Status Toast Banner ── */}
      {toast && (
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: '10px 16px', borderRadius: 8, marginTop: 14,
          background: toast.type === 'success' ? '#f0fdf4' : '#fef2f2',
          border: `1px solid ${toast.type === 'success' ? '#bbf7d0' : '#fecaca'}`,
          color: toast.type === 'success' ? '#166534' : '#991b1b',
          fontSize: 13, fontWeight: 700,
        }}>
          <span>{toast.message}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: 'inherit', fontWeight: 800 }}
          >
            ✕
          </button>
        </div>
      )}

      {/* ── Navigation Sub-tabs ── */}
      <div style={{
        display: 'flex', gap: 4, padding: '6px', background: '#f8fafc',
        borderRadius: 10, marginTop: 14, border: '1px solid #e2e8f0',
      }}>
        <button
          type="button"
          onClick={() => { setActiveSubTab('pending'); fetchPending(); }}
          style={{
            flex: 1, padding: '8px 12px', borderRadius: 8, fontSize: 13, fontWeight: 700,
            border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
            background: activeSubTab === 'pending' ? 'white' : 'transparent',
            color: activeSubTab === 'pending' ? '#2563eb' : '#64748b',
            boxShadow: activeSubTab === 'pending' ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
          }}
        >
          <span>⏳ Pending Review</span>
          {status && status.pending_items > 0 && (
            <span style={{
              background: '#ef4444', color: 'white', borderRadius: 999,
              padding: '1px 7px', fontSize: 11, fontWeight: 800,
            }}>
              {status.pending_items}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => { setActiveSubTab('tools'); }}
          style={{
            flex: 1, padding: '8px 12px', borderRadius: 8, fontSize: 13, fontWeight: 700,
            border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
            background: activeSubTab === 'tools' ? 'white' : 'transparent',
            color: activeSubTab === 'tools' ? '#2563eb' : '#64748b',
            boxShadow: activeSubTab === 'tools' ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
          }}
        >
          <Zap size={14} />
          <span>Scrape & Ingest Tools</span>
        </button>

        <button
          type="button"
          onClick={() => { setActiveSubTab('published'); fetchPublished(); }}
          style={{
            flex: 1, padding: '8px 12px', borderRadius: 8, fontSize: 13, fontWeight: 700,
            border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
            background: activeSubTab === 'published' ? 'white' : 'transparent',
            color: activeSubTab === 'published' ? '#16a34a' : '#64748b',
            boxShadow: activeSubTab === 'published' ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
          }}
        >
          <CheckCircle2 size={14} />
          <span>Live / Published ({status?.total_published ?? 0})</span>
        </button>
      </div>

      {/* ── TAB 1: PENDING REVIEW QUEUE ── */}
      {activeSubTab === 'pending' && (
        <div style={{ marginTop: 18 }}>
          {pendingItems.length > 0 && (
            <div style={{
              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
              padding: '12px 16px', background: '#eff6ff', borderRadius: 10,
              border: '1px solid #bfdbfe', marginBottom: 16, flexWrap: 'wrap', gap: 10,
            }}>
              <div>
                <strong style={{ fontSize: 13, color: '#1e3a8a' }}>
                  {pendingItems.length} Scraped Item{pendingItems.length === 1 ? '' : 's'} Awaiting Your Approval
                </strong>
                <p style={{ margin: '2px 0 0', fontSize: 12, color: '#3b82f6' }}>
                  Review syllabus relevance, prelims angle, and micro quizzes. Approved items instantly go live for students. Rejected items are permanently deleted.
                </p>
              </div>

              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  onClick={handleBatchApproveAll}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 5, padding: '7px 12px',
                    borderRadius: 8, fontSize: 12, fontWeight: 700, border: 'none',
                    background: '#16a34a', color: 'white', cursor: 'pointer',
                  }}
                >
                  <Check size={14} /> Accept All ({pendingItems.length})
                </button>
                <button
                  type="button"
                  onClick={handleBatchRejectAll}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 5, padding: '7px 12px',
                    borderRadius: 8, fontSize: 12, fontWeight: 700,
                    border: '1px solid #fecaca', background: '#fef2f2', color: '#dc2626', cursor: 'pointer',
                  }}
                >
                  <Trash2 size={14} /> Reject All
                </button>
              </div>
            </div>
          )}

          {/* Exam Filter Chips */}
          {pendingItems.length > 0 && (
            <div style={{
              display: 'flex', alignItems: 'center', gap: 6, marginBottom: 14, overflowX: 'auto', paddingBottom: 2,
            }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: '#475569', marginRight: 4 }}>Filter Exam:</span>
              {[
                { id: 'ALL', label: `All Pending (${pendingItems.length})` },
                { id: 'REGIONAL', label: `🏛️ Regional State CA (${pendingItems.filter(i => (i.exam_relevance || []).some(r => r === 'APPSC' || r === 'TSPSC')).length})` },
                { id: 'APPSC', label: `🏛️ APPSC (${pendingItems.filter(i => (i.exam_relevance || []).includes('APPSC')).length})` },
                { id: 'TSPSC', label: `🏛️ TSPSC (${pendingItems.filter(i => (i.exam_relevance || []).includes('TSPSC')).length})` },
                { id: 'UPSC', label: `🇮🇳 UPSC (${pendingItems.filter(i => (i.exam_relevance || []).includes('UPSC')).length})` },
              ].map(f => {
                const active = examFilter === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setExamFilter(f.id as any)}
                    style={{
                      padding: '4px 10px', borderRadius: 999, fontSize: 12, fontWeight: 700, cursor: 'pointer',
                      background: active ? '#2563eb' : '#f1f5f9',
                      color: active ? 'white' : '#475569',
                      border: active ? '1px solid #1d4ed8' : '1px solid #e2e8f0',
                      whiteSpace: 'nowrap',
                      transition: 'all 0.12s ease',
                    }}
                  >
                    {f.label}
                  </button>
                );
              })}
            </div>
          )}

          {loadingList ? (
            <div style={{ padding: 40, textAlign: 'center', color: '#64748b' }}>
              <Loader2 size={24} className="spin" style={{ margin: '0 auto 8px' }} />
              <p style={{ fontSize: 13 }}>Loading pending current affairs items…</p>
            </div>
          ) : pendingItems.length === 0 ? (
            <div style={{
              padding: 36, textAlign: 'center', background: '#f8fafc',
              borderRadius: 12, border: '1px dashed #cbd5e1',
            }}>
              <CheckCircle2 size={32} color="#16a34a" style={{ margin: '0 auto 8px' }} />
              <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: '#0f172a' }}>All Caught Up!</h3>
              <p style={{ margin: '4px 0 16px', fontSize: 13, color: '#64748b' }}>
                No scraped items are pending review. You can curate exam news from The Hindu, Indian Express and PIB, scrape regional news, or upload an authorized source document below.
              </p>
              <button
                type="button"
                className="primary-button"
                onClick={() => setActiveSubTab('tools')}
                style={{ margin: '0 auto' }}
              >
                <Zap size={14} /> Open Scrape & Ingest Tools
              </button>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {pendingItems
                .filter(item => {
                  const rel = item.exam_relevance || [];
                  if (examFilter === 'ALL') return true;
                  if (examFilter === 'REGIONAL') return rel.includes('APPSC') || rel.includes('TSPSC');
                  if (examFilter === 'APPSC') return rel.includes('APPSC');
                  if (examFilter === 'TSPSC') return rel.includes('TSPSC');
                  if (examFilter === 'UPSC') return rel.includes('UPSC');
                  return true;
                })
                .map((item, idx) => {
                const isExpanded = expandedId === item.id;
                const isBusy = actionInProgress[item.id];
                const isConfirmingDelete = rejectConfirmId === item.id;
                const isRegional = (item.exam_relevance || []).some(r => r === 'APPSC' || r === 'TSPSC');
                return (
                  <div
                    key={item.id}
                    style={{
                      background: 'white',
                      borderRadius: 12,
                      border: isConfirmingDelete ? '1.5px solid #ef4444' : isRegional ? '1px solid #93c5fd' : '1px solid #e2e8f0',
                      boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
                      overflow: 'hidden',
                      transition: 'border-color 0.2s',
                    }}
                  >
                    {/* Item Card Header */}
                    <div style={{ padding: '14px 16px', display: 'flex', gap: 14, alignItems: 'flex-start' }}>
                      <span style={{
                        width: 24, height: 24, borderRadius: 6,
                        background: isRegional ? '#eff6ff' : '#f1f5f9',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        fontSize: 11, fontWeight: 800,
                        color: isRegional ? '#1d4ed8' : '#475569',
                        flexShrink: 0, marginTop: 2,
                      }}>
                        {idx + 1}
                      </span>

                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 6 }}>
                          <span style={{
                            padding: '2px 8px', borderRadius: 999, fontSize: 11, fontWeight: 800,
                            background: '#dbeafe', color: '#1d4ed8',
                          }}>
                            {Array.isArray(item.gs_paper) ? item.gs_paper.join(', ') : item.gs_paper || 'GS-2'}
                          </span>
                          <span style={{
                            padding: '2px 8px', borderRadius: 999, fontSize: 11, fontWeight: 700,
                            background: '#f1f5f9', color: '#334155',
                          }}>
                            {item.subject || 'General Studies'} · {item.topic || 'Current Events'}
                          </span>

                          {/* Exam relevance tags */}
                          {(item.exam_relevance || []).map(ex => {
                            const isAP = ex === 'APPSC';
                            const isTS = ex === 'TSPSC';
                            const isUP = ex === 'UPSC';
                            return (
                              <span
                                key={ex}
                                style={{
                                  padding: '2px 8px', borderRadius: 999, fontSize: 10.5, fontWeight: 800,
                                  background: isAP ? '#dbeafe' : isTS ? '#d1fae5' : isUP ? '#ede9fe' : '#fef3c7',
                                  color: isAP ? '#1e40af' : isTS ? '#065f46' : isUP ? '#5b21b6' : '#92400e',
                                  border: `1px solid ${isAP ? '#bfdbfe' : isTS ? '#a7f3d0' : isUP ? '#ddd6fe' : '#fde68a'}`,
                                }}
                              >
                                {isAP ? '🏛️ APPSC' : isTS ? '🏛️ TSPSC' : isUP ? '🇮🇳 UPSC' : ex}
                              </span>
                            );
                          })}

                          <span style={{ fontSize: 11, color: '#64748b', marginLeft: 'auto' }}>
                            📅 {item.published_date} · {item.source}
                          </span>
                        </div>

                        <h3 style={{ margin: '0 0 6px', fontSize: 15, fontWeight: 700, color: '#0f172a', lineHeight: 1.4 }}>
                          {item.title}
                        </h3>

                        <p style={{ margin: 0, fontSize: 13, color: '#475569', lineHeight: 1.5 }}>
                          {item.summary}
                        </p>

                        {/* Quick preview badges */}
                        <div style={{ display: 'flex', gap: 8, marginTop: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                          {item.linked_questions && item.linked_questions.length > 0 && (
                            <span style={{ fontSize: 11, color: '#2563eb', background: '#eff6ff', padding: '2px 8px', borderRadius: 6, fontWeight: 600 }}>
                              🔗 {item.linked_questions.length} Linked PYQ{item.linked_questions.length === 1 ? '' : 's'}
                            </span>
                          )}
                          {item.micro_quiz && (
                            <span style={{ fontSize: 11, color: '#059669', background: '#f0fdf4', padding: '2px 8px', borderRadius: 6, fontWeight: 600 }}>
                              🎯 Micro Quiz Included
                            </span>
                          )}
                          {item.trap_warning && (
                            <span style={{ fontSize: 11, color: '#b45309', background: '#fef3c7', padding: '2px 8px', borderRadius: 6, fontWeight: 600 }}>
                              ⚠️ Trap Warning Included
                            </span>
                          )}

                          <button
                            type="button"
                            onClick={() => setExpandedId(isExpanded ? null : item.id)}
                            style={{
                              marginLeft: 'auto', background: 'transparent', border: 'none',
                              color: '#2563eb', fontSize: 12, fontWeight: 600, cursor: 'pointer',
                              display: 'flex', alignItems: 'center', gap: 3,
                            }}
                          >
                            {isExpanded ? <>Less details <ChevronUp size={14} /></> : <>Review details <ChevronDown size={14} /></>}
                          </button>
                        </div>
                      </div>

                      {/* Primary Actions: Accept or Reject */}
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flexShrink: 0, marginLeft: 8 }}>
                        <button
                          type="button"
                          onClick={() => handleApprove(item)}
                          disabled={Boolean(isBusy) || item.storage_status === 'local_only'}
                          title={item.storage_status === 'local_only' ? 'Local-only draft: scrape this source again to save it to staging.' : 'Publish saved article'}
                          style={{
                            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5,
                            padding: '8px 14px', borderRadius: 8, fontSize: 12, fontWeight: 800,
                            background: '#16a34a', color: 'white', border: 'none', cursor: isBusy ? 'wait' : 'pointer',
                            boxShadow: '0 1px 2px rgba(22,163,74,0.2)', minWidth: 130,
                          }}
                        >
                          {isBusy === 'approving' ? <Loader2 size={13} className="spin" /> : <Check size={14} />}
                          {item.storage_status === 'local_only' ? 'Local draft · rescrape' : 'Accept & Publish'}
                        </button>

                        <button
                          type="button"
                          onClick={() => handleReject(item)}
                          disabled={Boolean(isBusy)}
                          style={{
                            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5,
                            padding: '6px 12px', borderRadius: 8, fontSize: 12, fontWeight: 700,
                            background: isConfirmingDelete ? '#dc2626' : 'white',
                            color: isConfirmingDelete ? 'white' : '#dc2626',
                            border: isConfirmingDelete ? '1px solid #b91c1c' : '1px solid #fecaca',
                            cursor: isBusy ? 'wait' : 'pointer',
                            minWidth: 130,
                            boxShadow: isConfirmingDelete ? '0 2px 4px rgba(220,38,38,0.25)' : 'none',
                            transition: 'all 0.15s ease',
                          }}
                        >
                          {isBusy === 'rejecting' ? (
                            <Loader2 size={13} className="spin" />
                          ) : (
                            <Trash2 size={13} />
                          )}
                          {isConfirmingDelete ? 'Confirm Delete?' : 'Reject (Delete)'}
                        </button>
                      </div>
                    </div>

                    {/* Expandable Details Section */}
                    {isExpanded && (
                      <div style={{
                        padding: '14px 16px', background: '#f8fafc', borderTop: '1px solid #e2e8f0',
                        fontSize: 12.5, color: '#334155', display: 'flex', flexDirection: 'column', gap: 12,
                      }}>
                        {item.prelims_angle && (
                          <div>
                            <strong style={{ color: '#1e40af', textTransform: 'uppercase', fontSize: 10, letterSpacing: 0.5, display: 'block', marginBottom: 2 }}>
                              Prelims Angle
                            </strong>
                            <p style={{ margin: 0, lineHeight: 1.5 }}>{item.prelims_angle}</p>
                          </div>
                        )}

                        {item.highlights && item.highlights.length > 0 && (
                          <div>
                            <strong style={{ color: '#0f172a', textTransform: 'uppercase', fontSize: 10, letterSpacing: 0.5, display: 'block', marginBottom: 4 }}>
                              Key High-Yield Pointers
                            </strong>
                            <ul style={{ margin: 0, paddingLeft: 18, lineHeight: 1.5 }}>
                              {item.highlights.map((h, i) => <li key={i}>{h}</li>)}
                            </ul>
                          </div>
                        )}

                        {item.trap_warning && (
                          <div style={{
                            padding: '8px 12px', borderRadius: 8, background: '#fffbeb',
                            border: '1px solid #fde68a', color: '#92400e',
                          }}>
                            <strong>⚠️ Prelims Trap: </strong>{item.trap_warning}
                          </div>
                        )}

                        {item.micro_quiz && (
                          <div style={{ padding: '10px 12px', borderRadius: 8, background: 'white', border: '1px solid #e2e8f0' }}>
                            <strong style={{ color: '#059669', fontSize: 11, textTransform: 'uppercase', display: 'block', marginBottom: 4 }}>
                              Generated Micro Quiz (MCQ)
                            </strong>
                            <div style={{ fontWeight: 600, color: '#0f172a', marginBottom: 6 }}>
                              {item.micro_quiz.question}
                            </div>
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4 }}>
                              {item.micro_quiz.options.map((opt, oIdx) => (
                                <div
                                  key={oIdx}
                                  style={{
                                    padding: '4px 8px', borderRadius: 6, fontSize: 11.5,
                                    background: oIdx === item.micro_quiz?.correctIndex ? '#dcfce7' : '#f8fafc',
                                    color: oIdx === item.micro_quiz?.correctIndex ? '#166534' : '#475569',
                                    fontWeight: oIdx === item.micro_quiz?.correctIndex ? 700 : 500,
                                    border: `1px solid ${oIdx === item.micro_quiz?.correctIndex ? '#86efac' : '#e2e8f0'}`,
                                  }}
                                >
                                  {String.fromCharCode(65 + oIdx)}. {opt}
                                </div>
                              ))}
                            </div>
                            {item.micro_quiz.explanation && (
                              <p style={{ margin: '6px 0 0', fontSize: 11, color: '#64748b' }}>
                                💡 <em>{item.micro_quiz.explanation}</em>
                              </p>
                            )}
                          </div>
                        )}

                        {item.linked_questions && item.linked_questions.length > 0 && (
                          <div>
                            <strong style={{ color: '#2563eb', fontSize: 11, textTransform: 'uppercase', display: 'block', marginBottom: 4 }}>
                              Linked Questions from PYQ Database
                            </strong>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                              {item.linked_questions.map(q => (
                                <div key={q.id} style={{ padding: '6px 10px', borderRadius: 6, background: 'white', border: '1px solid #e2e8f0' }}>
                                  <div style={{ fontSize: 11, fontWeight: 700, color: '#1d4ed8', marginBottom: 2 }}>
                                    {q.exam} {q.year} · {q.subject}
                                  </div>
                                  <div style={{ fontSize: 11.5, color: '#334155' }}>
                                    {q.question_text.slice(0, 160)}…
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ── TAB 2: SCRAPE & INGEST TOOLS ── */}
      {activeSubTab === 'tools' && (
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
          gap: 16,
          marginTop: 18,
        }}>
          {/* Left: Scrape Today's Official News */}
          <div style={{
            background: 'white',
            borderRadius: 12,
            padding: 16,
            border: '1px solid #e2e8f0',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
          }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
                <Zap size={16} color="#2563eb" />
                <strong style={{ fontSize: 14, color: '#0f172a' }}>Curate Exam-Relevant News</strong>
              </div>
              <p style={{ fontSize: 12, color: '#64748b', lineHeight: 1.5, margin: 0 }}>
                Scans recent public articles from The Hindu, Indian Express and PIB. Ranks them by GS syllabus value, filters routine publicity, and prepares sourced briefings. Items enter the <strong>Pending Review</strong> queue above so you can verify each one before publishing.
              </p>

              <div style={{ marginTop: 12 }}>
                <label style={{ fontSize: 12, color: '#475569' }}>Sources: </label>
                <select aria-label="Current affairs sources" value={editionSource} onChange={e => setEditionSource(e.target.value)}>
                  <option value="all">The Hindu + Indian Express + PIB</option>
                  <option value="the_hindu">The Hindu</option>
                  <option value="indian_express">Indian Express</option>
                  <option value="pib">PIB</option>
                </select>
                <p style={{ fontSize: 11, color: '#64748b' }}>Latest two days · unavailable or restricted sources are reported · review before publishing.</p>
              </div>
              <div style={{ marginTop: 14 }}>
                <label style={{ fontSize: 11, color: '#475569', fontWeight: 600 }}>
                  Max briefings to save:
                  <select
                    value={scrapeLimit}
                    onChange={(e) => setScrapeLimit(Number(e.target.value))}
                    style={{ marginLeft: 8, padding: '4px 8px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 12 }}
                  >
                    <option value={5}>5 articles</option>
                    <option value={10}>10 articles</option>
                    <option value={15}>15 articles</option>
                    <option value={20}>20 articles</option>
                  </select>
                </label>
              </div>
            </div>

            <div style={{ marginTop: 16 }}>
              {scrapeMessage && (
                <div style={{
                  fontSize: 12, padding: '8px 12px', borderRadius: 8, marginBottom: 12,
                  background: scrapeMessage.startsWith('✅') ? '#f0fdf4' : '#fef2f2',
                  color: scrapeMessage.startsWith('✅') ? '#166534' : '#991b1b',
                  border: `1px solid ${scrapeMessage.startsWith('✅') ? '#bbf7d0' : '#fecaca'}`,
                }}>
                  {scrapeMessage}
                </div>
              )}
              <button
                type="button"
                className="primary-button"
                onClick={handleScrapeToday}
                disabled={scraping}
                style={{ width: '100%', justifyContent: 'center' }}
              >
                {scraping ? <Loader2 size={15} className="spin" /> : <Zap size={15} />}
                {scraping ? "Selecting & Preparing Briefings..." : "Select Current Affairs"}
              </button>
            </div>
          </div>

          {/* Middle: Scrape Regional Current Affairs (APPSC & TSPSC) */}
          <div style={{
            background: 'white',
            borderRadius: 12,
            padding: 16,
            border: '1px solid #bfdbfe',
            boxShadow: '0 1px 3px rgba(37,99,235,0.06)',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
          }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
                <span style={{ fontSize: 16 }}>🏛️</span>
                <strong style={{ fontSize: 14, color: '#1e40af' }}>Scrape Regional Current Affairs (AP & TS)</strong>
              </div>
              <p style={{ fontSize: 12, color: '#64748b', lineHeight: 1.5, margin: 0 }}>
                Scrapes live regional current affairs from <strong>The Hindu (Hyderabad / AP / TS)</strong>, <strong>Telangana Today</strong>, <strong>Eenadu Pratibha (ఈనాడు ప్రతిభ)</strong>, and official state releases. Items are tagged, syllabus-mapped, and staged in <strong>Pending Review</strong> for your approval before going live.
              </p>

              <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
                <label style={{ fontSize: 11, color: '#475569', fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span>Target Exam / Region:</span>
                  <select
                    value={regionalRegion}
                    onChange={(e) => setRegionalRegion(e.target.value as any)}
                    style={{ padding: '4px 8px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 12, width: '60%' }}
                  >
                    <option value="ALL">All Regional (APPSC & TSPSC)</option>
                    <option value="APPSC">Andhra Pradesh (APPSC)</option>
                    <option value="TSPSC">Telangana (TSPSC)</option>
                  </select>
                </label>

                <label style={{ fontSize: 11, color: '#475569', fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span>Source Portal:</span>
                  <select
                    value={regionalSource}
                    onChange={(e) => setRegionalSource(e.target.value as any)}
                    style={{ padding: '4px 8px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 12, width: '60%' }}
                  >
                    <option value="ALL">🌐 All Sources (Hindu + TT + Eenadu + Gazettes)</option>
                    <option value="the_hindu">📰 The Hindu (Hyderabad & Regional)</option>
                    <option value="telangana_today">📰 Telangana Today</option>
                    <option value="eenadu">📚 Eenadu Pratibha (ఈనాడు ప్రతిభ)</option>
                    <option value="gazette">📜 State Gazettes & Official Releases</option>
                  </select>
                </label>
              </div>
            </div>

            <div style={{ marginTop: 16 }}>
              {regionalMessage && (
                <div style={{
                  fontSize: 12, padding: '8px 12px', borderRadius: 8, marginBottom: 12,
                  background: regionalMessage.startsWith('✅') ? '#f0fdf4' : '#fef2f2',
                  color: regionalMessage.startsWith('✅') ? '#166534' : '#991b1b',
                  border: `1px solid ${regionalMessage.startsWith('✅') ? '#bbf7d0' : '#fecaca'}`,
                }}>
                  {regionalMessage}
                </div>
              )}
              <button
                type="button"
                className="secondary-button"
                onClick={handleScrapeRegional}
                disabled={regionalScraping}
                style={{
                  width: '100%', justifyContent: 'center',
                  background: '#eff6ff', color: '#1d4ed8', border: '1px solid #bfdbfe',
                  fontWeight: 700,
                }}
              >
                {regionalScraping ? <Loader2 size={15} className="spin" /> : <span>🏛️</span>}
                {regionalScraping ? "Scraping & Staging Items..." : `🏛️ Scrape ${regionalSource === 'the_hindu' ? 'The Hindu' : regionalSource === 'telangana_today' ? 'Telangana Today' : regionalSource === 'eenadu' ? 'Eenadu Pratibha' : regionalSource === 'gazette' ? 'Gazettes' : 'Regional Sources'}`}
              </button>
            </div>
          </div>

          {/* Right: Upload Current Affairs PDF */}
          <div style={{
            background: 'white',
            borderRadius: 12,
            padding: 16,
            border: '1px solid #e2e8f0',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
              <Upload size={16} color="#059669" />
              <strong style={{ fontSize: 14, color: '#0f172a' }}>Upload Current Affairs Document / PDF</strong>
            </div>
            <p style={{ fontSize: 12, color: '#64748b', lineHeight: 1.5, margin: '0 0 12px' }}>
              Upload monthly magazine, daily digest PDF, or text notes. Gemini extracts individual articles and stages them for your approval.
            </p>

            <form onSubmit={handleUploadPdf} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <label style={{ fontSize: 11, color: '#475569', fontWeight: 600 }}>
                  Source Name
                  <input
                    type="text"
                    value={pdfSource}
                    onChange={(e) => setPdfSource(e.target.value)}
                    placeholder="e.g. The Hindu / PIB"
                    style={{
                      width: '100%', marginTop: 4, padding: '6px 8px', fontSize: 12,
                      borderRadius: 6, border: '1px solid #cbd5e1',
                    }}
                  />
                </label>
                <label style={{ fontSize: 11, color: '#475569', fontWeight: 600 }}>
                  Published Date
                  <input
                    type="date"
                    value={pdfDate}
                    onChange={(e) => setPdfDate(e.target.value)}
                    style={{
                      width: '100%', marginTop: 4, padding: '6px 8px', fontSize: 12,
                      borderRadius: 6, border: '1px solid #cbd5e1',
                    }}
                  />
                </label>
              </div>

              <label style={{
                display: 'block', padding: '10px 12px', border: '1px dashed #cbd5e1',
                borderRadius: 8, background: '#f8fafc', cursor: 'pointer', textAlign: 'center',
              }}>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.txt"
                  onChange={(e) => setPdfFile(e.target.files?.[0] || null)}
                  style={{ display: 'none' }}
                />
                <span style={{ fontSize: 12, color: '#334155', fontWeight: 500 }}>
                  {pdfFile ? `📄 ${pdfFile.name}` : 'Click to select Current Affairs PDF'}
                </span>
              </label>

              {uploadMessage && (
                <div style={{
                  fontSize: 12, padding: '6px 10px', borderRadius: 6,
                  background: '#f0fdf4', color: '#166534', border: '1px solid #bbf7d0',
                }}>
                  {uploadMessage}
                </div>
              )}
              {uploadError && (
                <div style={{
                  fontSize: 12, padding: '6px 10px', borderRadius: 6,
                  background: '#fef2f2', color: '#991b1b', border: '1px solid #fecaca',
                }}>
                  {uploadError}
                </div>
              )}

              <button
                type="submit"
                className="secondary-button"
                disabled={uploadingPdf || !pdfFile}
                style={{ width: '100%', justifyContent: 'center' }}
              >
                {uploadingPdf ? <Loader2 size={14} className="spin" /> : <Upload size={14} />}
                {uploadingPdf ? 'Extracting & Ingesting...' : 'Upload & Extract Current Affairs'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ── TAB 3: PUBLISHED / LIVE ITEMS ── */}
      {activeSubTab === 'published' && (
        <div style={{ marginTop: 18 }}>
          {loadingList ? (
            <div style={{ padding: 40, textAlign: 'center', color: '#64748b' }}>
              <Loader2 size={24} className="spin" style={{ margin: '0 auto 8px' }} />
              <p style={{ fontSize: 13 }}>Loading live current affairs items…</p>
            </div>
          ) : publishedItems.length === 0 ? (
            <div style={{ padding: 30, textAlign: 'center', color: '#64748b', background: '#f8fafc', borderRadius: 10 }}>
              No published current affairs articles yet. Approve pending items to publish them.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginBottom: 4 }}>
                <span style={{ fontSize: 12, color: '#64748b' }}>
                  Showing {publishedItems.length} articles currently live on student frontend (<code>/current-affairs</code>).
                </span>
                <div style={{ display: 'flex', gap: 6 }}>
                  {[
                    { id: 'ALL', label: `All Live (${publishedItems.length})` },
                    { id: 'REGIONAL', label: `🏛️ Regional (${publishedItems.filter(i => (i.exam_relevance || []).some(r => r === 'APPSC' || r === 'TSPSC')).length})` },
                    { id: 'APPSC', label: `🏛️ APPSC (${publishedItems.filter(i => (i.exam_relevance || []).includes('APPSC')).length})` },
                    { id: 'TSPSC', label: `🏛️ TSPSC (${publishedItems.filter(i => (i.exam_relevance || []).includes('TSPSC')).length})` },
                    { id: 'UPSC', label: `🇮🇳 UPSC (${publishedItems.filter(i => (i.exam_relevance || []).includes('UPSC')).length})` },
                  ].map(f => {
                    const active = examFilter === f.id;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setExamFilter(f.id as any)}
                        style={{
                          padding: '3px 8px', borderRadius: 999, fontSize: 11, fontWeight: 700, cursor: 'pointer',
                          background: active ? '#16a34a' : '#f1f5f9',
                          color: active ? 'white' : '#475569',
                          border: active ? '1px solid #15803d' : '1px solid #e2e8f0',
                        }}
                      >
                        {f.label}
                      </button>
                    );
                  })}
                </div>
              </div>
              {publishedItems
                .filter(item => {
                  const rel = item.exam_relevance || [];
                  if (examFilter === 'ALL') return true;
                  if (examFilter === 'REGIONAL') return rel.includes('APPSC') || rel.includes('TSPSC');
                  if (examFilter === 'APPSC') return rel.includes('APPSC');
                  if (examFilter === 'TSPSC') return rel.includes('TSPSC');
                  if (examFilter === 'UPSC') return rel.includes('UPSC');
                  return true;
                })
                .map((item) => {
                const isConfirmingDelete = rejectConfirmId === item.id;
                const isBusy = actionInProgress[item.id];
                return (
                  <div
                    key={item.id}
                    style={{
                      padding: '12px 16px', background: 'white', borderRadius: 10,
                      border: isConfirmingDelete ? '1.5px solid #ef4444' : '1px solid #e2e8f0',
                      display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12,
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 4, flexWrap: 'wrap' }}>
                        <span style={{ fontSize: 10.5, padding: '1px 6px', borderRadius: 4, background: '#dbeafe', color: '#1e40af', fontWeight: 700 }}>
                          {Array.isArray(item.gs_paper) ? item.gs_paper[0] : item.gs_paper || 'GS-2'}
                        </span>
                        {(item.exam_relevance || []).map(ex => (
                          <span
                            key={ex}
                            style={{
                              fontSize: 10, padding: '1px 5px', borderRadius: 4, fontWeight: 700,
                              background: ex === 'APPSC' ? '#eff6ff' : ex === 'TSPSC' ? '#ecfdf5' : '#f5f3ff',
                              color: ex === 'APPSC' ? '#1d4ed8' : ex === 'TSPSC' ? '#047857' : '#6d28d9',
                              border: '1px solid rgba(0,0,0,0.06)',
                            }}
                          >
                            {ex}
                          </span>
                        ))}
                        <span style={{ fontSize: 11, color: '#64748b' }}>{item.published_date} · {item.subject}</span>
                      </div>
                      <div style={{ fontSize: 14, fontWeight: 700, color: '#0f172a', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {item.title}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleReject(item)}
                      disabled={Boolean(isBusy)}
                      title="Unpublish & Delete permanently"
                      style={{
                        padding: '6px 12px', borderRadius: 6,
                        background: isConfirmingDelete ? '#dc2626' : '#fef2f2',
                        color: isConfirmingDelete ? 'white' : '#dc2626',
                        border: isConfirmingDelete ? '1px solid #b91c1c' : '1px solid #fecaca',
                        fontSize: 11.5, fontWeight: 700, cursor: isBusy ? 'wait' : 'pointer',
                        flexShrink: 0,
                        transition: 'all 0.15s ease',
                      }}
                    >
                      {isBusy === 'rejecting' ? <Loader2 size={12} className="spin" /> : null}
                      {isConfirmingDelete ? 'Confirm Delete?' : 'Delete'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

const DIFFICULTIES = ['Easy', 'Medium', 'Hard'];
const ANSWERS = ['A', 'B', 'C', 'D'];

const MODES: { id: Mode; label: string; helper: string }[] = [
  {
    id: 'auto',
    label: 'Universal extractor',
    helper: 'Default mode for most question papers. Optional answer key PDF supported.',
  },
  {
    id: 'answer_key',
    label: 'Paper + answer key',
    helper: 'Use when you have a separate answer key PDF and want explicit matching.',
  },
  {
    id: 'visual',
    label: 'Visual final key',
    helper: 'Best for boxed or marked official final-key PDFs.',
  },
  {
    id: 'cbt',
    label: 'CBT color key',
    helper: 'Best for Telegram/TCS-style CBT answer PDFs with green and red marking.',
  },
  {
    id: 'pattern',
    label: 'SSC content / pattern book',
    helper: 'Imports chapter-style SSC content PDFs into Pattern Practice instead of the learner question bank.',
  },
];

function formatTimestamp(value?: string) {
  if (!value) return 'Just now';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

function mapQuestion(raw: any): AdminQuestion {
  return {
    id: String(raw.id || ''),
    question_text: String(raw.question_text || ''),
    question_number: raw.question_number ?? null,
    option_a: String(raw.option_a || ''),
    option_b: String(raw.option_b || ''),
    option_c: String(raw.option_c || ''),
    option_d: String(raw.option_d || ''),
    correct_answer: String(raw.correct_answer || 'A'),
    subject: String(raw.subject || 'General Knowledge'),
    topic: String(raw.topic || 'General'),
    subtopic: String(raw.subtopic || ''),
    difficulty: String(raw.difficulty || 'Medium'),
    concept: raw.concept || '',
    question_type: raw.question_type || 'mcq',
    passage: raw.passage || '',
    exam_name: String(raw.exam_name || ''),
    exam_year: Number(raw.exam_year || 0),
    is_active: raw.is_active,
    needs_review: raw.needs_review,
    has_image: raw.has_image,
    image_url: raw.image_url || null,
    public_visibility: raw.public_visibility || '',
  };
}

function JobBadge({ status }: { status?: string }) {
  const normalized = String(status || 'pending');
  const className =
    normalized === 'completed'
      ? 'badge badge-success'
      : normalized === 'failed'
      ? 'badge badge-danger'
      : normalized === 'processing'
      ? 'badge badge-blue'
      : 'badge badge-warn';

  return <span className={className}>{normalized}</span>;
}

function PublishBadge({
  publishable,
  blocked,
  hiddenCount,
}: {
  publishable: boolean;
  blocked: boolean;
  hiddenCount: number;
}) {
  if (blocked) return <span className="badge badge-danger">Blocked</span>;
  if (publishable && hiddenCount > 0) {
    return <span className="badge badge-warn">Publishable with hidden rows</span>;
  }
  if (publishable) return <span className="badge badge-success">Publishable</span>;
  return <span className="badge badge-blue">Reviewing</span>;
}

function QuestionEditorModal({ question, onClose, onSaved, onDeleted }: QuestionEditorModalProps) {
  const [questionText, setQuestionText] = useState(question.question_text);
  const [passage, setPassage] = useState(question.passage || '');
  const [optionA, setOptionA] = useState(question.option_a);
  const [optionB, setOptionB] = useState(question.option_b);
  const [optionC, setOptionC] = useState(question.option_c);
  const [optionD, setOptionD] = useState(question.option_d);
  const [correctAnswer, setCorrectAnswer] = useState(question.correct_answer || 'A');
  const [subject, setSubject] = useState(question.subject || 'General Knowledge');
  const [topic, setTopic] = useState(question.topic || 'General');
  const [subtopic, setSubtopic] = useState(question.subtopic || '');
  const [difficulty, setDifficulty] = useState(question.difficulty || 'Medium');
  const [isActive, setIsActive] = useState(question.is_active !== false);
  const [needsReview, setNeedsReview] = useState(Boolean(question.needs_review));
  const [hasImage, setHasImage] = useState(Boolean(question.has_image || question.image_url));
  const [imageUrl, setImageUrl] = useState<string | null>(question.image_url || null);
  const [imageVersion, setImageVersion] = useState(() => Date.now());
  const [cropMode, setCropMode] = useState(false);
  const [crop, setCrop] = useState<Crop>();
  const [completedCrop, setCompletedCrop] = useState<PixelCrop | null>(null);
  const [savingImage, setSavingImage] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState('');
  const hiddenImageInputRef = useRef<HTMLInputElement | null>(null);
  const cropImageRef = useRef<HTMLImageElement | null>(null);

  const handleDelete = async () => {
    setDeleting(true);
    setError('');
    try {
      const res = await fetch(`${API_BASE}/admin/questions/${question.id}`, {
        method: 'DELETE',
        headers: await adminHeaders(),
      });
      if (!res.ok) {
        const text = await res.text();
        throw new Error(text || `Delete failed (${res.status})`);
      }
      onDeleted?.(question.id);
      onClose();
    } catch (deleteError: any) {
      setError(deleteError?.message || 'Delete failed.');
      setConfirmDelete(false);
    } finally {
      setDeleting(false);
    }
  };

  const uploadImageDataUrl = async (base64Image: string) => {
    const res = await fetch(`${API_BASE}/admin/questions/${question.id}/image`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...await adminHeaders() },
      body: JSON.stringify({ base64_image: base64Image }),
    });
    if (!res.ok) {
      const text = await res.text();
      throw new Error(text || `Image upload failed (${res.status})`);
    }
    const data = await res.json();
    setImageUrl(data.image_url || null);
    setImageVersion(Date.now());
    setHasImage(true);
    setCropMode(false);
  };

  const handleImageFileSelected = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      setSavingImage(true);
      setError('');
      const base64Image = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Could not read image file.'));
        reader.readAsDataURL(file);
      });
      await uploadImageDataUrl(base64Image);
    } catch (uploadError: any) {
      setError(uploadError?.message || 'Image upload failed.');
    } finally {
      setSavingImage(false);
    }
  };

  const handleDeleteImage = () => {
    setHasImage(false);
    setImageUrl(null);
    setCropMode(false);
    setCompletedCrop(null);
  };

  const handleApplyCrop = async () => {
    if (!completedCrop || !cropImageRef.current || !imageUrl) return;
    try {
      setSavingImage(true);
      setError('');

      const img = cropImageRef.current;
      const scaleX = img.naturalWidth / img.width;
      const scaleY = img.naturalHeight / img.height;
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Crop canvas is unavailable.');

      canvas.width = Math.max(1, Math.round(completedCrop.width * scaleX));
      canvas.height = Math.max(1, Math.round(completedCrop.height * scaleY));
      ctx.drawImage(
        img,
        completedCrop.x * scaleX,
        completedCrop.y * scaleY,
        completedCrop.width * scaleX,
        completedCrop.height * scaleY,
        0,
        0,
        canvas.width,
        canvas.height
      );
      await uploadImageDataUrl(canvas.toDataURL('image/png'));
    } catch (cropError: any) {
      setError(cropError?.message || 'Crop upload failed.');
    } finally {
      setSavingImage(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    setError('');
    try {
      const res = await fetch(`${API_BASE}/admin/questions/${question.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...await adminHeaders() },
        body: JSON.stringify({
          question_text: questionText.trim(),
          passage: passage.trim(),
          option_a: optionA.trim(),
          option_b: optionB.trim(),
          option_c: optionC.trim(),
          option_d: optionD.trim(),
          correct_answer: correctAnswer,
          subject: subject.trim(),
          topic: topic.trim(),
          subtopic: subtopic.trim(),
          difficulty,
          is_active: isActive,
          needs_review: needsReview,
          has_image: hasImage,
          image_url: imageUrl,
        }),
      });
      if (!res.ok) {
        const text = await res.text();
        throw new Error(text || `Save failed (${res.status})`);
      }
      onSaved({
        ...question,
        question_text: questionText.trim(),
        passage: passage.trim(),
        option_a: optionA.trim(),
        option_b: optionB.trim(),
        option_c: optionC.trim(),
        option_d: optionD.trim(),
        correct_answer: correctAnswer,
        subject: subject.trim(),
        topic: topic.trim(),
        subtopic: subtopic.trim(),
        difficulty,
        is_active: isActive,
        needs_review: needsReview,
        has_image: hasImage,
        image_url: imageUrl,
      });
    } catch (saveError: any) {
      setError(saveError?.message || 'Save failed.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop">
      <div className="modal-panel">
        <div className="section-header">
          <div>
            <div className="section-kicker">Question editor</div>
            <h2>Q{question.question_number ?? '?'}</h2>
          </div>
          <button className="icon-button" onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        <div className="editor-meta">
          <span className="badge badge-blue">{question.exam_name}</span>
          <span className="badge badge-warn">{question.exam_year}</span>
          {question.public_visibility ? <span className="badge badge-success">{question.public_visibility}</span> : null}
          {hasImage ? <span className="badge badge-blue">Image question</span> : null}
        </div>

        <div className="editor-grid">
          <label className="field field-span-full">
            <span>Passage</span>
            <textarea rows={3} value={passage} onChange={(event) => setPassage(event.target.value)} />
          </label>
          <label className="field field-span-full">
            <span>Question text</span>
            <textarea rows={5} value={questionText} onChange={(event) => setQuestionText(event.target.value)} />
          </label>

          <div className="field field-span-full">
            <span style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 8 }}>Question image</span>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
              <label className="toggle-pill">
                <input
                  type="checkbox"
                  checked={hasImage}
                  onChange={(event) => {
                    const enabled = event.target.checked;
                    setHasImage(enabled);
                    if (!enabled) {
                      setImageUrl(null);
                      setCropMode(false);
                    }
                  }}
                />
                Mark as image-based
              </label>
              <button
                type="button"
                className="ghost-button"
                onClick={() => hiddenImageInputRef.current?.click()}
                disabled={savingImage}
              >
                {savingImage ? <Loader2 size={15} className="spin" /> : <Upload size={15} />}
                {imageUrl ? 'Replace image' : 'Upload image'}
              </button>
              {hasImage && imageUrl ? (
                <>
                  <button
                    type="button"
                    className="ghost-button"
                    onClick={() => setCropMode((prev) => !prev)}
                    disabled={savingImage}
                  >
                    <CropIcon size={15} />
                    {cropMode ? 'Cancel crop' : 'Crop image'}
                  </button>
                  <button
                    type="button"
                    className="ghost-button"
                    onClick={handleDeleteImage}
                    disabled={savingImage}
                  >
                    <Trash size={15} />
                    Remove image
                  </button>
                </>
              ) : null}
            </div>
            <input
              ref={hiddenImageInputRef}
              type="file"
              accept="image/*"
              style={{ display: 'none' }}
              onChange={handleImageFileSelected}
            />
            {hasImage && imageUrl ? (
              <div style={{ border: '1px solid var(--border)', borderRadius: 14, padding: 12, background: 'var(--panel-muted, rgba(148,163,184,0.06))' }}>
                {cropMode ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <ReactCrop
                      crop={crop}
                      onChange={(nextCrop) => setCrop(nextCrop)}
                      onComplete={(nextCrop) => setCompletedCrop(nextCrop)}
                    >
                      <img
                        ref={cropImageRef}
                        src={imageUrl.includes('?') ? `${imageUrl}&v=${imageVersion}` : `${imageUrl}?v=${imageVersion}`}
                        alt="Crop question"
                        crossOrigin="anonymous"
                        style={{ maxWidth: '100%', maxHeight: 320, display: 'block', margin: '0 auto' }}
                      />
                    </ReactCrop>
                    <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                      <button
                        type="button"
                        className="primary-button"
                        onClick={() => void handleApplyCrop()}
                        disabled={savingImage || !completedCrop?.width}
                      >
                        {savingImage ? <Loader2 size={15} className="spin" /> : <CropIcon size={15} />}
                        Apply crop
                      </button>
                    </div>
                  </div>
                ) : (
                  <img
                    src={imageUrl.includes('?') ? `${imageUrl}&v=${imageVersion}` : `${imageUrl}?v=${imageVersion}`}
                    alt="Question preview"
                    style={{ maxWidth: '100%', maxHeight: 260, objectFit: 'contain', display: 'block', margin: '0 auto' }}
                  />
                )}
              </div>
            ) : hasImage ? (
              <div className="compact-helper">
                This question is marked as image-based, but no image is attached yet.
              </div>
            ) : null}
          </div>

          <label className="field">
            <span>Option A</span>
            <textarea rows={2} value={optionA} onChange={(event) => setOptionA(event.target.value)} />
          </label>
          <label className="field">
            <span>Option B</span>
            <textarea rows={2} value={optionB} onChange={(event) => setOptionB(event.target.value)} />
          </label>
          <label className="field">
            <span>Option C</span>
            <textarea rows={2} value={optionC} onChange={(event) => setOptionC(event.target.value)} />
          </label>
          <label className="field">
            <span>Option D</span>
            <textarea rows={2} value={optionD} onChange={(event) => setOptionD(event.target.value)} />
          </label>
          <label className="field">
            <span>Correct answer</span>
            <select value={correctAnswer} onChange={(event) => setCorrectAnswer(event.target.value)}>
              {ANSWERS.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Difficulty</span>
            <select value={difficulty} onChange={(event) => setDifficulty(event.target.value)}>
              {DIFFICULTIES.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Subject</span>
            <input value={subject} onChange={(event) => setSubject(event.target.value)} />
          </label>
          <label className="field">
            <span>Topic</span>
            <input value={topic} onChange={(event) => setTopic(event.target.value)} />
          </label>
          <label className="field field-span-full">
            <span>Subtopic</span>
            <input value={subtopic} onChange={(event) => setSubtopic(event.target.value)} />
          </label>
        </div>

        <div className="toggle-row">
          <label className="toggle-pill">
            <input type="checkbox" checked={isActive} onChange={(event) => setIsActive(event.target.checked)} />
            Keep active
          </label>
          <label className="toggle-pill">
            <input type="checkbox" checked={needsReview} onChange={(event) => setNeedsReview(event.target.checked)} />
            Needs review
          </label>
        </div>

        {error ? (
          <div className="alert-card alert-danger compact-alert">
            <AlertCircle size={16} />
            <div>
              <strong>Could not save</strong>
              <p>{error}</p>
            </div>
          </div>
        ) : null}

        <div className="action-row">
          <button className="primary-button" onClick={() => void handleSave()} disabled={saving || deleting}>
            {saving ? <Loader2 size={16} className="spin" /> : <CheckCircle2 size={16} />}
            Save changes
          </button>
          {confirmDelete ? (
            <>
              <button
                className="danger-button"
                onClick={() => void handleDelete()}
                disabled={deleting}
              >
                {deleting ? <Loader2 size={16} className="spin" /> : <Trash size={16} />}
                Confirm delete
              </button>
              <button className="ghost-button" onClick={() => setConfirmDelete(false)}>
                Cancel
              </button>
            </>
          ) : (
            <button
              className="ghost-button"
              style={{ color: 'var(--color-danger, #ef4444)' }}
              onClick={() => setConfirmDelete(true)}
              disabled={saving || deleting}
            >
              <Trash size={15} />
              Delete question
            </button>
          )}
          <button className="ghost-button" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const [file, setFile] = useState<File | null>(null);
  const [answerKeyFile, setAnswerKeyFile] = useState<File | null>(null);
  const [examName, setExamName] = useState('');
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [series, setSeries] = useState('');
  const [shiftLabel, setShiftLabel] = useState('');
  const [expectedCount, setExpectedCount] = useState('');
  const [mode, setMode] = useState<Mode>('auto');
  const [adminTab, setAdminTab] = useState<'upload' | 'papers' | 'coverage' | 'tools'>('upload');
  const [phase, setPhase] = useState<Phase>('idle');
  const [progress, setProgress] = useState(0);
  const [statusMessage, setStatusMessage] = useState('Waiting for the next upload.');
  const [error, setError] = useState('');
  const [debug, setDebug] = useState('');
  const [recentJobs, setRecentJobs] = useState<Job[]>([]);
  const [jobsLoading, setJobsLoading] = useState(false);
  const [jobSearch, setJobSearch] = useState('');
  const [coverageData, setCoverageData] = useState<{exam_name:string;exam_year:number;total_questions:number;verified_answers:number;missing_answers:number;answer_coverage_pct:number;explanations_generated:number;explanation_coverage_pct:number;needs_answer_key:boolean}[]>([]);
  const [coverageLoading, setCoverageLoading] = useState(false);
  const [currentJobId, setCurrentJobId] = useState<string | null>(null);
  const [conflict, setConflict] = useState<UploadConflict | null>(null);
  const [reviewTarget, setReviewTarget] = useState<ReviewTarget | null>(null);
  const [reviewWorkspace, setReviewWorkspace] = useState<ReviewWorkspace>({
    paper: null,
    repairItems: [],
    questions: [],
  });
  const [reviewLoading, setReviewLoading] = useState(false);
  const [reviewError, setReviewError] = useState('');
  const [reviewWarning, setReviewWarning] = useState('');
  const [reviewActionMessage, setReviewActionMessage] = useState('');
  const [reviewActionTone, setReviewActionTone] = useState<'success' | 'danger'>('success');
  const [questionSearch, setQuestionSearch] = useState('');
  const [editorQuestion, setEditorQuestion] = useState<AdminQuestion | null>(null);
  const [creatingQuestionNumber, setCreatingQuestionNumber] = useState<number | null>(null);
  const [renameExamDraft, setRenameExamDraft] = useState('');
  const [renameExamYearDraft, setRenameExamYearDraft] = useState('');
  const [publishingPaper, setPublishingPaper] = useState(false);
  const [renamingExam, setRenamingExam] = useState(false);
  const [generatingExplanations, setGeneratingExplanations] = useState(false);
  const [deletingPaper, setDeletingPaper] = useState(false);
  const [confirmDeletePaper, setConfirmDeletePaper] = useState(false);
  const [confirmHardDeletePaper, setConfirmHardDeletePaper] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const answerKeyInputRef = useRef<HTMLInputElement | null>(null);
  const pollRef = useRef<number | null>(null);
  const lastProgressRef = useRef(-1);

  useEffect(() => {
    if (!auth) {
      setAuthLoading(false);
      return;
    }
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setAuthError('');
      setUser(nextUser);
      if (!nextUser) {
        setAdminAuthToken(null);
        setAuthLoading(false);
        return;
      }
      try {
        const token = await nextUser.getIdToken();
        setAdminAuthToken(token);
      } catch (tokenError: any) {
        setAdminAuthToken(null);
        setAuthError(tokenError?.message || 'Could not prepare the admin session.');
      } finally {
        setAuthLoading(false);
      }
    });
    return unsubscribe;
  }, []);

  const canSubmit =
    !!file &&
    !!examName.trim() &&
    !!year.trim() &&
    phase !== 'uploading' &&
    phase !== 'processing' &&
    (mode !== 'answer_key' || !!answerKeyFile);

  const activeJob = useMemo(
    () => recentJobs.find((job) => job.id === currentJobId) || null,
    [currentJobId, recentJobs]
  );

  const hasPendingRename = Boolean(
    reviewTarget &&
    renameExamDraft.trim() &&
    renameExamYearDraft.trim() &&
    (
      renameExamDraft.trim() !== reviewTarget.examName ||
      Number(renameExamYearDraft) !== reviewTarget.examYear
    )
  );

  const filteredQuestions = useMemo(() => {
    const query = questionSearch.trim().toLowerCase();
    if (!query) return reviewWorkspace.questions;
    return reviewWorkspace.questions.filter((question) =>
      [
        question.question_number?.toString(),
        question.question_text,
        question.subject,
        question.topic,
        question.subtopic,
      ]
        .join(' ')
        .toLowerCase()
        .includes(query)
    );
  }, [questionSearch, reviewWorkspace.questions]);

  const missingItems = useMemo(
    () =>
      reviewWorkspace.repairItems.filter(
        (item) =>
          !item.question_id &&
          item.issue_type === 'numbering/data repair' &&
          typeof item.question_number === 'number'
      ),
    [reviewWorkspace.repairItems]
  );

  const clearPolling = useCallback(() => {
    if (pollRef.current) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  const loadRecentJobs = useCallback(async () => {
    setJobsLoading(true);
    try {
      const res = await fetch(`${API_BASE}/admin/jobs?limit=100`, {
        headers: await adminHeaders(),
      });
      if (!res.ok) throw new Error(`Failed to load jobs (${res.status})`);
      const data = await res.json();
      setRecentJobs(Array.isArray(data.jobs) ? data.jobs : []);
    } catch (jobError: any) {
      setDebug(jobError?.message || 'Could not load recent jobs.');
    } finally {
      setJobsLoading(false);
    }
  }, []);

  const loadAnswerCoverage = useCallback(async () => {
    setCoverageLoading(true);
    try {
      const res = await fetch(`${API_BASE}/admin/answer-coverage`, {
        headers: await adminHeaders(),
      });
      if (!res.ok) throw new Error(`Failed (${res.status})`);
      const data = await res.json();
      setCoverageData(Array.isArray(data.papers) ? data.papers : []);
    } catch {
      /* silent — panel shows empty state */
    } finally {
      setCoverageLoading(false);
    }
  }, []);

  const loadReviewWorkspace = useCallback(async (target: ReviewTarget) => {
    setReviewLoading(true);
    setReviewError('');
    setReviewWarning('');
    setReviewActionMessage('');
    try {
      const params = new URLSearchParams({
        exam_name: target.examName,
        exam_year: String(target.examYear),
      });
      const hdrs = await adminHeaders();
      const [repairRes, questionRes] = await Promise.all([
        fetch(`${API_BASE}/admin/repair-queue?${params}`, { headers: hdrs }).catch(() => null),
        fetch(`${API_BASE}/admin/questions?${params}&page_size=500&latest_only=true`, { headers: hdrs }),
      ]);
      if (!questionRes.ok) throw new Error(`Question list failed (${questionRes.status})`);

      const repairData = repairRes?.ok ? await repairRes.json() : null;
      const questionData = await questionRes.json();
      const paper = Array.isArray(repairData?.papers)
        ? (repairData.papers.find(
            (item: RepairQueuePaper) =>
              item.exam_name === target.examName && item.exam_year === target.examYear
          ) || repairData.papers[0] || null)
        : null;
      const repairItems = Array.isArray(repairData?.items) ? repairData.items : [];
      const questions = Array.isArray(questionData.questions)
        ? questionData.questions.map(mapQuestion)
        : [];
      const resolvedTarget = {
        examName:
          paper?.exam_name ||
          questions[0]?.examName ||
          target.examName,
        examYear:
          paper?.exam_year ||
          questions[0]?.examYear ||
          target.examYear,
      };

      setReviewWorkspace({ paper, repairItems, questions });
      setReviewTarget(resolvedTarget);
      setRenameExamDraft(resolvedTarget.examName);
      setRenameExamYearDraft(String(resolvedTarget.examYear));
      if (!repairRes?.ok) {
        setReviewWarning('Repair analysis unavailable — questions loaded, you can still publish below.');
      }
    } catch (workspaceError: any) {
      setReviewError(workspaceError?.message || 'Could not load publish status.');
    } finally {
      setReviewLoading(false);
    }
  }, []);

  const openReviewFor = useCallback(
    (examNameValue?: string, examYearValue?: number) => {
      if (!examNameValue || !examYearValue) return;
      void loadReviewWorkspace({
        examName: examNameValue,
        examYear: examYearValue,
      });
    },
    [loadReviewWorkspace]
  );

  const inferVisibleProgress = useCallback((job: Job) => {
    const raw = Number(job.progress || 0);
    const text = `${job.status || ''} ${job.error_log || ''}`;
    const match = text.match(/page\s+(\d+)\s+of\s+(\d+)/i);
    const currentPage = match ? parseInt(match[1], 10) : 0;
    const totalPages = match ? Math.max(parseInt(match[2], 10), 1) : 0;

    if (mode === 'cbt' && totalPages > 0) {
      if (/Locating target CBT pages/i.test(text)) return Math.max(raw, 5 + Math.floor((25 * currentPage) / totalPages));
      if (/Re-extracting targeted CBT page/i.test(text)) return Math.max(raw, 30 + Math.floor((45 * currentPage) / totalPages));
      if (/Deep recovery/i.test(text)) return Math.max(raw, 55 + Math.floor((30 * currentPage) / totalPages));
    }
    if ((job.status || '') === 'completed') return 100;
    return Math.min(100, raw);
  }, [mode]);

  const pollJob = useCallback(
    (jobId: string) => {
      clearPolling();
      setCurrentJobId(jobId);
      setPhase('processing');
      setError('');
      setStatusMessage('Upload queued. Waiting for the extractor to start...');
      lastProgressRef.current = -1;

      pollRef.current = window.setInterval(async () => {
        try {
          const res = await fetch(`${API_BASE}/admin/jobs/${jobId}`, {
            headers: await adminHeaders(),
          });
          if (!res.ok) {
            if (res.status === 404) {
              clearPolling();
              localStorage.removeItem(ACTIVE_JOB_KEY);
              setPhase('error');
              setError('The upload job could not be found anymore.');
            }
            return;
          }
          const job = (await res.json()) as Job;
          setRecentJobs((prev) => {
            const others = prev.filter((entry) => entry.id !== job.id);
            return [job, ...others].slice(0, 8);
          });
          if (job.paper_id && job.exam_name && job.exam_year) {
            setReviewTarget({ examName: job.exam_name, examYear: job.exam_year });
          }
          const visibleProgress = inferVisibleProgress(job);
          setProgress(visibleProgress);
          if (visibleProgress !== lastProgressRef.current) {
            lastProgressRef.current = visibleProgress;
          }

          if (job.status === 'completed') {
            clearPolling();
            localStorage.removeItem(ACTIVE_JOB_KEY);
            setPhase('done');
            setProgress(100);
            setStatusMessage(
              job.paper_id
                ? 'Upload finished. Open the review workspace below to publish-check the paper.'
                : 'SSC content import finished. Open Pattern Practice in the learner app to use it.'
            );
            setDebug(job.error_log || 'Completed successfully.');
            if (job.paper_id && job.exam_name && job.exam_year) {
              void loadReviewWorkspace({ examName: job.exam_name, examYear: job.exam_year });
            }
            void loadRecentJobs();
            return;
          }

          if (job.status === 'failed') {
            clearPolling();
            localStorage.removeItem(ACTIVE_JOB_KEY);
            setPhase('error');
            setError(job.error_log || 'The extractor reported a failure.');
            setDebug(job.error_log || '');
            void loadRecentJobs();
            return;
          }

          if (job.status === 'processing') {
            setStatusMessage(job.error_log || 'Processing pages and building questions...');
            setDebug(job.error_log || '');
          } else {
            setStatusMessage(job.error_log || 'Queued and waiting for an executor slot...');
          }
        } catch {
          // transient network hiccup; keep polling
        }
      }, 1000);
    },
    [clearPolling, inferVisibleProgress, loadRecentJobs, loadReviewWorkspace]
  );

  useEffect(() => {
    if (!user || !hasAdminAuth()) return;
    void loadRecentJobs();
    void loadAnswerCoverage();
    const savedJob = localStorage.getItem(ACTIVE_JOB_KEY);
    if (savedJob) {
      try {
        const parsed = JSON.parse(savedJob) as { jobId?: string; savedMode?: Mode };
        if (parsed.savedMode) setMode(parsed.savedMode);
        if (parsed.jobId) pollJob(parsed.jobId);
      } catch {
        localStorage.removeItem(ACTIVE_JOB_KEY);
      }
    }

    return () => {
      clearPolling();
    };
  }, [clearPolling, loadAnswerCoverage, loadRecentJobs, pollJob, user]);

  const handleSubmit = useCallback(
    async (options?: { forceReplace?: boolean; replaceExisting?: boolean }) => {
      if (!file || !examName.trim() || !year.trim()) return;

      setConflict(null);
      setError('');
      setDebug('');
      setPhase('uploading');
      setProgress(0);
      setStatusMessage('Uploading PDF to the admin extractor...');

      const targetExamName =
        options?.replaceExisting && conflict?.existingExamName
          ? conflict.existingExamName
          : examName.trim();
      const targetExamYear =
        Number(
          options?.replaceExisting && conflict?.existingExamYear
            ? conflict.existingExamYear
            : year.trim()
        ) || Number(year.trim());

      const form = new FormData();
      form.append('file', file);
      form.append('exam_name', targetExamName);
      form.append('exam_year', String(targetExamYear));
      form.append('series', series.trim());
      form.append('use_vision', mode === 'visual' ? 'true' : 'false');
      form.append('is_cbt', mode === 'cbt' ? 'true' : 'false');
      if (mode !== 'pattern') {
        form.append('expected_count', expectedCount.trim() || '0');
      }
      if (mode !== 'pattern' && shiftLabel.trim()) form.append('shift_label_override', shiftLabel.trim());
      if ((mode === 'auto' || mode === 'answer_key') && answerKeyFile) {
        form.append('answer_key_file', answerKeyFile);
      }
      if (options?.forceReplace) form.append('force_replace', 'true');
      if (options?.replaceExisting) form.append('clear_cache', 'true');

      try {
        const endpoint = mode === 'pattern' ? `${API_BASE}/admin/upload-pattern-book` : `${API_BASE}/admin/upload-pdf`;
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: await adminHeaders(),
          body: form,
        });
        const data = await res.json();

        if (!res.ok) {
          if (res.status === 409) {
            setPhase('idle');
            setConflict({
              type: data.error === 'duplicate_file' ? 'file' : 'exam',
              message: data.message || 'The backend found a conflict.',
              existingExamName: data.existing_exam_name,
              existingExamYear: data.existing_exam_year?.toString(),
            });
            return;
          }
          throw new Error(data.detail || data.message || `Upload failed (${res.status})`);
        }

        if (mode !== 'pattern') {
          setReviewTarget({ examName: targetExamName, examYear: targetExamYear });
        } else {
          setReviewTarget(null);
        }

        if (data.job_id) {
          localStorage.setItem(
            ACTIVE_JOB_KEY,
            JSON.stringify({ jobId: data.job_id, savedMode: mode })
          );
          setProgress(data.missing_reupload_mode ? 1 : 5);
          setStatusMessage(data.message || 'Upload queued.');
          setDebug(`Route: ${data.route_format || 'unknown'}`);
          pollJob(data.job_id);
          return;
        }

        setPhase('done');
        setProgress(100);
        setStatusMessage(mode === 'pattern' ? 'SSC content import finished.' : 'Upload finished.');
        if (mode !== 'pattern') {
          void loadReviewWorkspace({ examName: targetExamName, examYear: targetExamYear });
        }
        void loadRecentJobs();
      } catch (submitError: any) {
        localStorage.removeItem(ACTIVE_JOB_KEY);
        setPhase('error');
        setError(submitError?.message || 'Upload failed.');
      }
    },
    [
      answerKeyFile,
      conflict?.existingExamName,
      conflict?.existingExamYear,
      examName,
      expectedCount,
      file,
      loadRecentJobs,
      loadReviewWorkspace,
      mode,
      pollJob,
      series,
      shiftLabel,
      year,
    ]
  );

  const resetForm = useCallback(() => {
    clearPolling();
    localStorage.removeItem(ACTIVE_JOB_KEY);
    setFile(null);
    setAnswerKeyFile(null);
    setExamName('');
    setYear(String(new Date().getFullYear()));
    setSeries('');
    setShiftLabel('');
    setExpectedCount('');
    setPhase('idle');
    setProgress(0);
    setStatusMessage('Waiting for the next upload.');
    setError('');
    setDebug('');
    setCurrentJobId(null);
    setConflict(null);
  }, [clearPolling]);

  const createPlaceholderForMissing = useCallback(
    async (item: RepairQueueItem) => {
      if (typeof item.question_number !== 'number') return;
      setCreatingQuestionNumber(item.question_number);
      setReviewError('');
      try {
        const res = await fetch(`${API_BASE}/admin/add-blank-question`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...await adminHeaders() },
          body: JSON.stringify({
            exam_name: item.exam_name,
            exam_year: item.exam_year,
            question_number: item.question_number,
            question_text: item.question_text || `[Placeholder for Question #${item.question_number}]`,
            option_a: item.option_a || 'Option A',
            option_b: item.option_b || 'Option B',
            option_c: item.option_c || 'Option C',
            option_d: item.option_d || 'Option D',
            correct_answer: item.correct_answer || 'A',
            subject: item.subject || 'General Knowledge',
            topic: item.topic || 'General',
            subtopic: item.subtopic || '',
            difficulty: item.difficulty || 'Medium',
            needs_review: true,
            passage: item.passage || '',
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.detail || data.message || `Create failed (${res.status})`);
        }
        const rawQuestion = Array.isArray(data.data) ? data.data[0] : null;
        await loadReviewWorkspace({ examName: item.exam_name, examYear: item.exam_year });
        if (rawQuestion) {
          setEditorQuestion(mapQuestion(rawQuestion));
        }
      } catch (placeholderError: any) {
        setReviewError(placeholderError?.message || 'Could not create placeholder question.');
      } finally {
        setCreatingQuestionNumber(null);
      }
    },
    [loadReviewWorkspace]
  );

  const openQuestionEditor = useCallback(async (questionId: string) => {
    setReviewError('');
    try {
      const res = await fetch(`${API_BASE}/admin/questions/${questionId}`, {
        headers: await adminHeaders(),
      });
      if (!res.ok) throw new Error(`Question fetch failed (${res.status})`);
      const data = await res.json();
      setEditorQuestion(mapQuestion(data));
    } catch (questionError: any) {
      setReviewError(questionError?.message || 'Could not open question editor.');
    }
  }, []);

  const handleQuestionSaved = useCallback((updatedQuestion: AdminQuestion) => {
    setEditorQuestion(null);
    setReviewActionMessage('Question saved. Refreshing publish status...');
    setReviewActionTone('success');
    setReviewWorkspace((prev) => ({
      ...prev,
      questions: prev.questions.map((question) =>
        question.id === updatedQuestion.id ? updatedQuestion : question
      ),
    }));
    if (reviewTarget) {
      void loadReviewWorkspace(reviewTarget);
    }
  }, [loadReviewWorkspace, reviewTarget]);

  const getRenameDraftTarget = useCallback((target: ReviewTarget) => {
    const trimmedName = renameExamDraft.trim();
    const parsedYear = Number(renameExamYearDraft);
    const nextYear = Number.isInteger(parsedYear) ? parsedYear : 0;
    if (!trimmedName || nextYear < 1900 || nextYear > 2100) {
      throw new Error('Enter a valid exam name and year.');
    }
    return { examName: trimmedName, examYear: nextYear };
  }, [renameExamDraft, renameExamYearDraft]);

  const applyPendingRename = useCallback(async (
    target: ReviewTarget,
    options?: { reload?: boolean; successMessage?: boolean }
  ): Promise<ReviewTarget> => {
    const nextTarget = getRenameDraftTarget(target);
    if (nextTarget.examName === target.examName && nextTarget.examYear === target.examYear) {
      return target;
    }

    const params = new URLSearchParams({
      old_name: target.examName,
      new_name: nextTarget.examName,
      exam_year: String(target.examYear),
      new_year: String(nextTarget.examYear),
    });
    const res = await fetch(`${API_BASE}/admin/rename-exam?${params.toString()}`, {
      method: 'PATCH',
      headers: await adminHeaders(),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.detail || data.message || `Rename failed (${res.status})`);
    }

    if (options?.successMessage !== false) {
      setReviewActionTone('success');
      setReviewActionMessage(`Renamed paper to ${nextTarget.examName} ${nextTarget.examYear}.`);
    }
    if (options?.reload !== false) {
      await loadReviewWorkspace(nextTarget);
      void loadRecentJobs();
    }
    return nextTarget;
  }, [getRenameDraftTarget, loadRecentJobs, loadReviewWorkspace]);

  const handleRenameExam = useCallback(async () => {
    if (!reviewTarget) return;

    setRenamingExam(true);
    setReviewError('');
    setReviewActionMessage('');
    try {
      await applyPendingRename(reviewTarget);
    } catch (renameError: any) {
      setReviewActionTone('danger');
      setReviewActionMessage(renameError?.message || 'Could not rename this exam.');
    } finally {
      setRenamingExam(false);
    }
  }, [applyPendingRename, reviewTarget]);

  const handlePublishPaper = useCallback(async () => {
    if (!reviewTarget) return;

    setPublishingPaper(true);
    setReviewError('');
    setReviewActionMessage('');
    try {
      const target = await applyPendingRename(reviewTarget, { reload: false, successMessage: false });
      const params = new URLSearchParams({
        exam_name: target.examName,
        exam_year: String(target.examYear),
      });
      const res = await fetch(`${API_BASE}/admin/publish-paper?${params.toString()}`, {
        method: 'POST',
        headers: await adminHeaders(),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.detail || data.message || `Publish failed (${res.status})`);
      }
      setReviewActionTone('success');
      setReviewActionMessage(data.message || `Paper published to the learner app as ${target.examName} ${target.examYear}.`);
      await loadReviewWorkspace(target);
      void loadRecentJobs();
    } catch (publishError: any) {
      setReviewActionTone('danger');
      setReviewActionMessage(
        publishError?.message || 'Could not publish this paper to the learner app.'
      );
    } finally {
      setPublishingPaper(false);
    }
  }, [applyPendingRename, loadRecentJobs, loadReviewWorkspace, reviewTarget]);

  const handleGenerateExplanations = useCallback(async () => {
    if (!reviewTarget) return;

    setGeneratingExplanations(true);
    setReviewError('');
    setReviewActionMessage('');
    try {
      const params = new URLSearchParams({
        exam_name: reviewTarget.examName,
        exam_year: String(reviewTarget.examYear),
      });
      const res = await fetch(`${API_BASE}/admin/generate-explanations?${params.toString()}`, {
        method: 'POST',
        headers: await adminHeaders(),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.detail || data.message || `Explanation generation failed (${res.status})`);
      }
      setReviewActionTone('success');
      setReviewActionMessage(
        data.message ||
          `Generated ${data.generated || 0} explanation(s) for verified questions.`
      );
      await loadReviewWorkspace(reviewTarget);
    } catch (generationError: any) {
      setReviewActionTone('danger');
      setReviewActionMessage(
        generationError?.message || 'Could not generate explanations for this paper.'
      );
    } finally {
      setGeneratingExplanations(false);
    }
  }, [loadReviewWorkspace, reviewTarget]);

  const handleDeletePaper = useCallback(async (hardDelete = false) => {
    if (!reviewTarget) return;
    setDeletingPaper(true);
    setReviewError('');
    setReviewActionMessage('');
    try {
      const params = new URLSearchParams({
        exam_name: reviewTarget.examName,
        exam_year: String(reviewTarget.examYear),
        ...(hardDelete ? { hard_delete: 'true' } : {}),
      });
      const res = await fetch(`${API_BASE}/admin/delete-exam?${params.toString()}`, {
        method: 'DELETE',
        headers: await adminHeaders(),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || data.message || `Delete failed (${res.status})`);
      setReviewActionTone('success');
      setReviewActionMessage(
        hardDelete
          ? `Permanently deleted. ${data.affected ?? 0} questions erased from the database.`
          : `Paper hidden. ${data.affected ?? 0} questions removed from the learner app (recoverable).`
      );
      setConfirmDeletePaper(false);
      setConfirmHardDeletePaper(false);
      setReviewWorkspace({ paper: null, repairItems: [], questions: [] });
      setReviewTarget(null);
      void loadRecentJobs();
    } catch (err: any) {
      setReviewActionTone('danger');
      setReviewActionMessage(err?.message || 'Could not delete this paper.');
      setConfirmDeletePaper(false);
      setConfirmHardDeletePaper(false);
    } finally {
      setDeletingPaper(false);
    }
  }, [loadRecentJobs, reviewTarget]);

  const handleAdminSignIn = useCallback(async () => {
    setAuthError('');
    setAuthLoading(true);
    try {
      const provider = new GoogleAuthProvider();
      const result = await signInWithPopup(auth, provider);
      const token = await result.user.getIdToken();
      setAdminAuthToken(token);
      setUser(result.user);
    } catch (signInError: any) {
      setAuthError(signInError?.message || 'Google sign-in failed.');
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const handleAdminSignOut = useCallback(async () => {
    setAuthError('');
    try {
      await signOut(auth);
      setAdminAuthToken(null);
      setUser(null);
      clearPolling();
      localStorage.removeItem(ACTIVE_JOB_KEY);
    } catch (signOutError: any) {
      setAuthError(signOutError?.message || 'Could not sign out.');
    }
  }, [clearPolling]);

  if (authLoading) {
    return (
      <div className="admin-shell">
        <div className="hero-card auth-card">
          <div>
            <div className="hero-kicker">Admin Access</div>
            <h1>Checking your admin session</h1>
            <p className="hero-copy">
              We are verifying your Google sign-in before exposing upload and publish tools.
            </p>
          </div>
          <div className="auth-status-pill">
            <Loader2 size={16} className="spin" />
            Preparing secure admin access
          </div>
        </div>
      </div>
    );
  }

  if (!user && !hasAdminAuth()) {
    return (
      <div className="admin-shell">
        <div className="hero-card auth-card">
          <div>
            <div className="hero-kicker">Private Admin Workspace</div>
            <h1>Sign in to continue</h1>
            <p className="hero-copy">
              The admin console now uses Firebase-authenticated access instead of a browser-exposed secret key.
            </p>
            {authError ? (
              <div className="alert-card alert-danger compact-alert" style={{ marginTop: 16 }}>
                <AlertCircle size={16} />
                <div>
                  <strong>Could not start admin session</strong>
                  <p>{authError}</p>
                </div>
              </div>
            ) : null}
          </div>
          <div className="auth-actions">
            <button className="primary-button" onClick={() => void handleAdminSignIn()}>
              <Shield size={16} />
              Sign in with Google
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="admin-shell">
      {/* ── Topbar ── */}
      <div className="admin-topbar">
        <div className="admin-brand">
          <div className="admin-brand-dot" />
          Pariksha Admin
        </div>
        <nav className="admin-nav">
          {(['upload', 'papers', 'coverage', 'tools'] as const).map(t => (
            <button
              key={t}
              className={`admin-tab ${adminTab === t ? 'admin-tab-active' : ''}`}
              onClick={() => setAdminTab(t)}
            >
              {t === 'upload' ? 'Upload' : t === 'papers' ? 'Papers' : t === 'coverage' ? 'Coverage' : 'Tools'}
            </button>
          ))}
        </nav>
        <div className="admin-user">
          <CheckCircle2 size={13} color="#16a34a" />
          <span>{user?.email || 'Local Admin (Dev Key)'}</span>
          {authError && <span style={{ color: '#ef4444', fontSize: 12 }}>{authError}</span>}
          {user && (
            <button className="ghost-button" style={{ padding: '5px 10px', fontSize: 12 }} onClick={() => void handleAdminSignOut()}>
              Sign out
            </button>
          )}
        </div>
      </div>

      {/* ══ UPLOAD TAB ══════════════════════════════════════════════════ */}
      {adminTab === 'upload' && (
        <div className="tab-content">
          <CurrentAffairsAdminSection />
          <div className="upload-layout">
            {/* Left: form */}
            <section className="panel">
              <div className="section-header">
                <div>
                  <div className="section-kicker">Upload</div>
                  <h2>Queue a new paper</h2>
                </div>
                {(phase === 'processing' || phase === 'uploading') && (
                  <div className="live-pill">
                    <Loader2 size={13} className="spin" />
                    Processing
                  </div>
                )}
              </div>

          <div className="mode-grid">
            {MODES.map((entry) => (
              <button
                key={entry.id}
                type="button"
                className={`mode-card ${mode === entry.id ? 'mode-card-active' : ''}`}
                onClick={() => setMode(entry.id)}
                disabled={phase === 'uploading' || phase === 'processing'}
              >
                <strong>{entry.label}</strong>
                <span>{entry.helper}</span>
              </button>
            ))}
          </div>

          <div className="field-grid">
            <label className="field">
              <span>Question paper PDF</span>
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf"
                onChange={(event) => setFile(event.target.files?.[0] || null)}
              />
                {file && <small>{file.name}</small>}
              </label>

            {(mode === 'auto' || mode === 'answer_key') && (
              <label className="field">
                <span>Answer key PDF {mode === 'auto' ? '(optional)' : ''}</span>
                <input
                  ref={answerKeyInputRef}
                  type="file"
                  accept=".pdf"
                  onChange={(event) => setAnswerKeyFile(event.target.files?.[0] || null)}
                />
                {answerKeyFile && <small>{answerKeyFile.name}</small>}
              </label>
            )}

            <label className="field">
              <span>{mode === 'pattern' ? 'Book title / exam target' : 'Exam name'}</span>
              <input
                type="text"
                value={examName}
                onChange={(event) => setExamName(event.target.value)}
                placeholder={mode === 'pattern' ? 'SSC CGL' : 'AP HIGH COURT EXAM SHIFT 3'}
              />
            </label>

            <label className="field">
              <span>Year</span>
              <input
                type="number"
                value={year}
                onChange={(event) => setYear(event.target.value)}
                placeholder="2025"
              />
            </label>

            <label className="field">
              <span>{mode === 'pattern' ? 'Chapter / pattern label' : 'Series'}</span>
              <input
                type="text"
                value={series}
                onChange={(event) => setSeries(event.target.value)}
                placeholder={mode === 'pattern' ? 'Percentages / Ratio & Proportion' : 'Set A / Paper 1'}
              />
            </label>

            {mode !== 'pattern' && (
              <label className="field">
                <span>Shift label</span>
                <input
                  type="text"
                  value={shiftLabel}
                  onChange={(event) => setShiftLabel(event.target.value)}
                  placeholder="Shift 3"
                />
              </label>
            )}

            {mode !== 'pattern' && (
              <label className="field">
                <span>Expected question count</span>
                <input
                  type="number"
                  value={expectedCount}
                  onChange={(event) => setExpectedCount(event.target.value)}
                  placeholder="0 for auto-detect"
                />
              </label>
            )}
          </div>

          {conflict ? (
            <div className="alert-card alert-warn">
              <AlertCircle size={16} />
              <div>
                <strong>{conflict.type === 'file' ? 'Duplicate PDF found' : 'Exam already exists'}</strong>
                <p>{conflict.message}</p>
              </div>
            </div>
          ) : null}

          {error ? (
            <div className="alert-card alert-danger">
              <AlertCircle size={16} />
              <div>
                <strong>Upload failed</strong>
                <p>{error}</p>
              </div>
            </div>
          ) : null}

          <div className="action-row">
            <button className="primary-button" onClick={() => void handleSubmit()} disabled={!canSubmit}>
              {phase === 'uploading' || phase === 'processing'
                ? <><Loader2 size={15} className="spin" />Working…</>
                : <><Upload size={15} />{mode === 'pattern' ? 'Upload content PDF' : 'Upload paper'}</>}
            </button>
            {conflict ? (
              <>
                <button className="secondary-button" onClick={() => void handleSubmit({ forceReplace: true })}>
                  {mode === 'pattern' ? 'Retry import' : 'Force replace'}
                </button>
                {conflict.existingExamName && mode !== 'pattern' && (
                  <button className="secondary-button" onClick={() => void handleSubmit({ replaceExisting: true })}>
                    Replace existing exam
                  </button>
                )}
              </>
            ) : null}
            <button className="ghost-button" onClick={resetForm}>Reset</button>
            <button className="ghost-button" onClick={() => { openReviewFor(examName.trim(), Number(year)); setAdminTab('papers'); }}
              disabled={mode === 'pattern' || !examName.trim() || !year.trim()}>
              Open in Papers →
            </button>
          </div>
        </section>

        {/* Right: status */}
        <aside style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <section className="panel">
            <div className="section-header">
              <div>
                <div className="section-kicker">Status</div>
                <h2>Current upload</h2>
              </div>
              {activeJob ? <JobBadge status={activeJob.status} /> : null}
            </div>
            <div className="progress-wrap">
              <div className="progress-track">
                <div className="progress-fill" style={{ width: `${progress}%` }} />
              </div>
              <div className="progress-meta">
                <span>{statusMessage}</span>
                <strong>{progress}%</strong>
              </div>
            </div>
            <div className="status-list">
              <div className="status-item">
                <Clock3 size={14} />
                <span>{phase === 'done' ? 'Last upload completed' : phase === 'error' ? 'Needs attention' : 'Standing by'}</span>
              </div>
              {activeJob && (
                <div className="status-item">
                  <FileText size={14} />
                  <span>{activeJob.exam_name || 'Untitled exam'} {activeJob.exam_year || ''}</span>
                </div>
              )}
            </div>
            {debug ? <pre className="debug-card">{debug}</pre> : null}
          </section>

          <section className="panel">
            <div className="section-header">
              <div><div className="section-kicker">Recent</div><h2>Upload jobs</h2></div>
              <button className="icon-button" onClick={() => void loadRecentJobs()} disabled={jobsLoading}>
                <RefreshCw size={14} className={jobsLoading ? 'spin' : ''} />
              </button>
            </div>
            <input type="search" placeholder="Filter…" value={jobSearch} onChange={e => setJobSearch(e.target.value)}
              style={{ width: '100%', padding: '7px 10px', borderRadius: 8, marginBottom: 10, border: '1px solid #e5e9f0', background: '#f9fafb', fontSize: 12.5, outline: 'none' }} />
            <div className="job-list">
              {recentJobs.filter(j => !jobSearch.trim() || (j.exam_name ?? '').toLowerCase().includes(jobSearch.toLowerCase()) || (j.filename ?? '').toLowerCase().includes(jobSearch.toLowerCase()))
                .map(job => (
                  <button key={job.id} type="button" className={`job-card ${job.id === currentJobId ? 'job-card-active' : ''}`}
                    onClick={() => { pollJob(job.id); if (job.paper_id && job.exam_name && job.exam_year) { openReviewFor(job.exam_name, job.exam_year); setAdminTab('papers'); } }}>
                    <div className="job-card-top">
                      <strong>{job.exam_name || job.filename || 'Untitled job'}</strong>
                      <JobBadge status={job.status} />
                    </div>
                    <p>{job.exam_year || 'Year pending'} · {job.filename || 'No filename'}</p>
                    <small>{formatTimestamp(job.updated_at)}</small>
                  </button>
                ))}
              {!recentJobs.filter(j => !jobSearch.trim() || (j.exam_name ?? '').toLowerCase().includes(jobSearch.toLowerCase())).length && !jobsLoading
                ? <div className="empty-state">No upload jobs yet.</div> : null}
            </div>
          </section>
        </aside>
      </div>
      </div>
      )}

      {/* ══ PAPERS TAB ══════════════════════════════════════════════════ */}
      {adminTab === 'papers' && (
        <div className="tab-content">
          <div className="papers-layout">
            {/* Left: job list */}
            <aside className="papers-sidebar">
              <section className="panel">
                <div className="section-header">
                  <div><div className="section-kicker">Jobs</div><h2>Recent uploads</h2></div>
                  <button className="icon-button" onClick={() => void loadRecentJobs()} disabled={jobsLoading}>
                    <RefreshCw size={14} className={jobsLoading ? 'spin' : ''} />
                  </button>
                </div>
                <input type="search" placeholder="Filter…" value={jobSearch} onChange={e => setJobSearch(e.target.value)}
                  style={{ width: '100%', padding: '7px 10px', borderRadius: 8, marginBottom: 10, border: '1px solid #e5e9f0', background: '#f9fafb', fontSize: 12.5, outline: 'none' }} />
                <div className="job-list">
                  {recentJobs.filter(j => !jobSearch.trim() || (j.exam_name ?? '').toLowerCase().includes(jobSearch.toLowerCase()) || (j.filename ?? '').toLowerCase().includes(jobSearch.toLowerCase()))
                    .map(job => (
                      <button key={job.id} type="button" className={`job-card ${job.id === currentJobId ? 'job-card-active' : ''}`}
                        onClick={() => { pollJob(job.id); if (job.exam_name && job.exam_year) openReviewFor(job.exam_name, job.exam_year); }}>
                        <div className="job-card-top">
                          <strong>{job.exam_name || job.filename || 'Untitled job'}</strong>
                          <JobBadge status={job.status} />
                        </div>
                        <p>{job.exam_year || 'Year pending'} · {job.filename || 'No filename'}</p>
                        <small>{formatTimestamp(job.updated_at)}</small>
                      </button>
                    ))}
                  {!recentJobs.filter(j => !jobSearch.trim() || (j.exam_name ?? '').toLowerCase().includes(jobSearch.toLowerCase())).length && !jobsLoading
                    ? <div className="empty-state">No upload jobs yet.</div> : null}
                </div>
              </section>
            </aside>

            {/* Right: review workspace */}
            <div className="papers-main">
              {/* Paper status + actions */}
              <section className="panel">
                <div className="section-header">
                  <div>
                    <div className="section-kicker">Publish status</div>
                    <h2>{reviewTarget ? `${reviewTarget.examName} ${reviewTarget.examYear}` : 'Select a paper'}</h2>
                  </div>
                  {reviewTarget && (
                    <button className="icon-button" onClick={() => void loadReviewWorkspace(reviewTarget)} disabled={reviewLoading}>
                      <RefreshCw size={14} className={reviewLoading ? 'spin' : ''} />
                    </button>
                  )}
                </div>

                {reviewLoading ? (
                  <div className="empty-state"><Loader2 size={16} className="spin" /><span>Loading workspace…</span></div>
                ) : reviewTarget && reviewWorkspace.paper ? (
                  <>
                    <div className="stats-grid">
                      <div className="stat-card"><span>Status</span><strong><PublishBadge publishable={reviewWorkspace.paper.publishable} blocked={reviewWorkspace.paper.blocked} hiddenCount={reviewWorkspace.paper.hidden_question_count} /></strong></div>
                      <div className="stat-card"><span>Visible</span><strong>{reviewWorkspace.paper.visible_question_count}</strong></div>
                      <div className="stat-card"><span>Hidden</span><strong>{reviewWorkspace.paper.hidden_question_count}</strong></div>
                      <div className="stat-card"><span>Blockers</span><strong>{reviewWorkspace.paper.paper_blocker_count + reviewWorkspace.paper.row_blocker_count}</strong></div>
                      <div className="stat-card"><span>Answers</span><strong>{reviewWorkspace.paper.verified_answer_count ?? '—'}</strong></div>
                      <div className="stat-card"><span>Explanations</span><strong>{reviewWorkspace.paper.explanations ? `${reviewWorkspace.paper.explanations.eligible_generated}/${reviewWorkspace.paper.explanations.eligible_total}` : '—'}</strong></div>
                      <div className="stat-card"><span>Reupload</span><strong>{reviewWorkspace.paper.reupload_needed ? 'Yes' : 'No'}</strong></div>
                    </div>

                    <div className="helper-note">
                      {reviewWorkspace.paper.blocked
                        ? 'Blocked — fix missing or broken rows below before publishing.'
                        : reviewWorkspace.paper.hidden_question_count > 0
                        ? 'Publishable with some hidden rows. Repair them to improve coverage.'
                        : 'Clean — safe to publish to the learner app.'}
                    </div>

                    <div className="panel-subsection">
                      <div className="section-kicker" style={{ marginBottom: 10 }}>Actions</div>
                      <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', flexWrap: 'wrap' }}>
                        <label className="field" style={{ flex: '1 1 180px' }}>
                          <span>Rename exam</span>
                          <input value={renameExamDraft} onChange={e => setRenameExamDraft(e.target.value)} placeholder="Exam name in frontend" />
                        </label>
                        <label className="field" style={{ flex: '0 0 120px' }}>
                          <span>Year</span>
                          <input
                            value={renameExamYearDraft}
                            onChange={e => setRenameExamYearDraft(e.target.value)}
                            placeholder="e.g. 2025"
                            inputMode="numeric"
                          />
                        </label>
                        <button className="secondary-button" onClick={() => void handleRenameExam()}
                          disabled={
                            renamingExam ||
                            !reviewTarget ||
                            !renameExamDraft.trim() ||
                            !renameExamYearDraft.trim() ||
                            !hasPendingRename
                          }>
                          {renamingExam ? <Loader2 size={14} className="spin" /> : <FilePenLine size={14} />} Rename
                        </button>
                      </div>
                      <div className="action-row">
                        <button className="secondary-button" onClick={() => void handleGenerateExplanations()} disabled={generatingExplanations || !reviewTarget}>
                          {generatingExplanations ? <Loader2 size={14} className="spin" /> : <FileText size={14} />} Generate explanations
                        </button>
                        <button className="primary-button" onClick={() => void handlePublishPaper()} disabled={publishingPaper || renamingExam || !reviewTarget}>
                          {publishingPaper ? <Loader2 size={14} className="spin" /> : <CheckCircle2 size={14} />} {hasPendingRename ? 'Rename & publish' : 'Publish to frontend'}
                        </button>
                        {confirmDeletePaper ? (
                          <>
                            <button className="danger-button" onClick={() => void handleDeletePaper(false)} disabled={deletingPaper}>
                              {deletingPaper ? <Loader2 size={14} className="spin" /> : <Trash size={14} />} Confirm hide
                            </button>
                            <button className="ghost-button" onClick={() => setConfirmDeletePaper(false)}>Cancel</button>
                          </>
                        ) : confirmHardDeletePaper ? (
                          <>
                            <button className="danger-button" onClick={() => void handleDeletePaper(true)} disabled={deletingPaper}>
                              {deletingPaper ? <Loader2 size={14} className="spin" /> : <Trash size={14} />} Confirm erase
                            </button>
                            <button className="ghost-button" onClick={() => setConfirmHardDeletePaper(false)}>Cancel</button>
                          </>
                        ) : (
                          <>
                            <button className="ghost-button" style={{ color: '#ef4444' }} onClick={() => setConfirmDeletePaper(true)} disabled={deletingPaper || !reviewTarget}>
                              <Trash size={14} /> Hide paper
                            </button>
                            <button className="ghost-button" style={{ color: '#ef4444', opacity: 0.7 }} onClick={() => setConfirmHardDeletePaper(true)} disabled={deletingPaper || !reviewTarget} title="Permanently delete — cannot be undone">
                              <Trash size={14} /> Permanent delete
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    {reviewActionMessage && (
                      <div className={`alert-card compact-alert ${reviewActionTone === 'success' ? 'alert-success' : 'alert-danger'}`}>
                        {reviewActionTone === 'success' ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}
                        <div><strong>{reviewActionTone === 'success' ? 'Done' : 'Failed'}</strong><p>{reviewActionMessage}</p></div>
                      </div>
                    )}
                    {reviewWarning && <div className="alert-card alert-warn compact-alert"><AlertCircle size={15} /><div><strong>Note</strong><p>{reviewWarning}</p></div></div>}
                    {reviewError && <div className="alert-card alert-danger compact-alert"><AlertCircle size={15} /><div><strong>Error</strong><p>{reviewError}</p></div></div>}
                  </>
                ) : (
                  <div className="empty-state">Select a job from the left to load the review workspace.</div>
                )}
              </section>

              {/* Missing + Repair side by side */}
              {reviewTarget && reviewWorkspace.paper && (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                  <section className="panel">
                    <div className="section-header">
                      <div><div className="section-kicker">Missing</div><h2>Question gaps</h2></div>
                    </div>
                    {missingItems.length ? (
                      <div className="missing-list">
                        {missingItems.map(item => (
                          <div key={`${item.exam_name}-${item.exam_year}-${item.question_number}`} className="missing-card">
                            <div><strong>Q{item.question_number}</strong><p>{item.reasons.join(', ') || item.issue_type}</p></div>
                            <button className="secondary-button" onClick={() => void createPlaceholderForMissing(item)} disabled={creatingQuestionNumber === item.question_number}>
                              {creatingQuestionNumber === item.question_number ? <><Loader2 size={13} className="spin" />Creating…</> : <><Plus size={13} />Placeholder</>}
                            </button>
                          </div>
                        ))}
                      </div>
                    ) : <div className="empty-state">No missing question numbers.</div>}
                  </section>

                  <section className="panel">
                    <div className="section-header">
                      <div><div className="section-kicker">Repair queue</div><h2>Rows needing attention</h2></div>
                    </div>
                    {reviewWorkspace.repairItems.length ? (
                      <div className="repair-list">
                        {reviewWorkspace.repairItems.map((item, i) => (
                          <div key={`${item.question_id || 'missing'}-${item.question_number || i}`} className="repair-card">
                            <div className="repair-card-top">
                              <strong>Q{item.question_number ?? '?'}</strong>
                              <span className={`badge ${item.publish_blocker === 'paper' ? 'badge-danger' : 'badge-warn'}`}>{item.issue_type}</span>
                            </div>
                            <p>{item.reasons.join(', ') || item.repair_path}</p>
                            <div className="repair-meta"><span>{item.publish_blocker === 'paper' ? 'Blocks paper' : 'Blocks row'}</span><span>{item.priority}</span></div>
                            <div className="repair-actions">
                              {item.question_id
                                ? <button className="ghost-button" onClick={() => void openQuestionEditor(String(item.question_id))}><FilePenLine size={13} />Edit</button>
                                : typeof item.question_number === 'number'
                                ? <button className="ghost-button" onClick={() => void createPlaceholderForMissing(item)} disabled={creatingQuestionNumber === item.question_number}><Plus size={13} />Placeholder</button>
                                : null}
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : <div className="empty-state">No repair items.</div>}
                  </section>
                </div>
              )}

              {/* Question bank */}
              {reviewTarget && (
                <section className="panel">
                  <div className="section-header">
                    <div><div className="section-kicker">Question bank</div><h2>Edit questions</h2></div>
                    <label className="search-input admin-search">
                      <Search size={14} />
                      <input value={questionSearch} onChange={e => setQuestionSearch(e.target.value)} placeholder="Search by number, text, subject…" />
                    </label>
                  </div>
                  {filteredQuestions.length ? (
                    <div className="question-list">
                      {filteredQuestions.map(q => (
                        <div key={q.id} className="question-row">
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                              <strong>Q{q.question_number ?? '?'}</strong>
                              <span className="badge badge-blue">{q.subject}</span>
                              <span className="badge badge-warn">{q.difficulty}</span>
                              {q.needs_review && <span className="badge badge-danger">Review</span>}
                            </div>
                            <DiagramAwareText text={q.question_text} style={{ margin: 0, fontSize: 13, color: '#374151', lineHeight: 1.4 }} />
                            <small style={{ color: '#9ca3af', fontSize: 11.5 }}>{q.topic}{q.subtopic ? ` · ${q.subtopic}` : ''}</small>
                          </div>
                          {q.has_image && q.image_url ? (
                            <div style={{ flexShrink: 0, marginLeft: 16 }}>
                              <img src={q.image_url} alt="Question" style={{ maxWidth: 120, maxHeight: 80, borderRadius: 6, border: '1px solid var(--border)', objectFit: 'contain' }} />
                            </div>
                          ) : null}
                          <button className="secondary-button" style={{ flexShrink: 0 }} onClick={() => void openQuestionEditor(q.id)}>
                            <FilePenLine size={13} />Edit
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : <div className="empty-state">No questions loaded for this paper.</div>}
                </section>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ══ COVERAGE TAB ════════════════════════════════════════════════ */}
      {adminTab === 'coverage' && (
        <div className="tab-content">
          <section className="panel">
            <div className="section-header">
              <div><div className="section-kicker">Diagnostics</div><h2>Answer key coverage — all papers</h2></div>
              <button className="icon-button" onClick={() => void loadAnswerCoverage()} disabled={coverageLoading}>
                <RefreshCw size={14} className={coverageLoading ? 'spin' : ''} />
              </button>
            </div>
            {coverageLoading ? (
              <div className="empty-state"><Loader2 size={16} className="spin" /><span>Loading…</span></div>
            ) : coverageData.length === 0 ? (
              <div className="empty-state">No papers found.</div>
            ) : (
              <table className="coverage-table">
                <thead>
                  <tr>
                    <th>Exam</th>
                    <th>Year</th>
                    <th>Questions</th>
                    <th>Answer key</th>
                    <th>Explanations</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {coverageData.map(p => {
                    const noKey = p.needs_answer_key;
                    const partial = !noKey && p.missing_answers > 0;
                    const statusColor = noKey ? '#ef4444' : partial ? '#f59e0b' : '#16a34a';
                    const statusLabel = noKey ? 'No key' : partial ? `${p.missing_answers} missing` : 'Complete';
                    const answerPct = p.answer_coverage_pct;
                    const explPct = p.explanation_coverage_pct;
                    return (
                      <tr key={`${p.exam_name}::${p.exam_year}`} onClick={() => { openReviewFor(p.exam_name, p.exam_year); setAdminTab('papers'); }} style={{ cursor: 'pointer' }}>
                        <td style={{ fontWeight: 500, color: '#111827', maxWidth: 260, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.exam_name}</td>
                        <td style={{ color: '#6b7280' }}>{p.exam_year}</td>
                        <td style={{ color: '#6b7280' }}>{p.total_questions}</td>
                        <td style={{ minWidth: 140 }}>
                          <div className="coverage-bar-wrap">
                            <div className="coverage-bar">
                              <div className="coverage-bar-fill" style={{ width: `${answerPct}%`, background: noKey ? '#ef4444' : partial ? '#f59e0b' : '#16a34a' }} />
                            </div>
                            <span style={{ fontSize: 11.5, color: '#6b7280', minWidth: 36, textAlign: 'right' }}>{p.verified_answers}/{p.total_questions}</span>
                          </div>
                        </td>
                        <td style={{ minWidth: 140 }}>
                          <div className="coverage-bar-wrap">
                            <div className="coverage-bar">
                              <div className="coverage-bar-fill" style={{ width: `${explPct}%`, background: explPct >= 80 ? '#16a34a' : explPct >= 40 ? '#f59e0b' : '#ef4444' }} />
                            </div>
                            <span style={{ fontSize: 11.5, color: '#6b7280', minWidth: 36, textAlign: 'right' }}>{p.explanations_generated}/{p.verified_answers}</span>
                          </div>
                        </td>
                        <td>
                          <span style={{ fontSize: 11, fontWeight: 700, color: statusColor, background: statusColor + '18', padding: '3px 8px', borderRadius: 99, whiteSpace: 'nowrap' }}>
                            {statusLabel}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </section>
        </div>
      )}

      {/* ══ TOOLS TAB ═══════════════════════════════════════════════════ */}
      {adminTab === 'tools' && (
        <div className="tab-content">
          <PatternTagSection visible={true} />
        </div>
      )}

      {editorQuestion && (
        <QuestionEditorModal
          question={editorQuestion}
          onClose={() => setEditorQuestion(null)}
          onSaved={handleQuestionSaved}
          onDeleted={(deletedId) => {
            setEditorQuestion(null);
            setReviewWorkspace(prev => ({ ...prev, questions: prev.questions.filter(q => q.id !== deletedId) }));
            if (reviewTarget) void loadReviewWorkspace(reviewTarget);
          }}
        />
      )}
    </div>
  );
}
