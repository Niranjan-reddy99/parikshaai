import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, EyeOff, Image as ImageIcon, Info, LayoutGrid, Newspaper, RefreshCw, ShieldAlert, Tag, UploadCloud, Wrench, Zap } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { API_BASE, adminHeaders } from '../../lib/adminApi';
import { Spinner } from '../ui/Spinner';
import { C } from '../../lib/tokens';
import { type Question, type RepairQueueItem, type RepairQueuePaper } from '../../types';
import { UploadPaperModal } from './UploadPaperModal';
import { UploadCurrentAffairsModal } from './UploadCurrentAffairsModal';

interface AdminAuditPanelProps {
  questions: Question[];
  examName: string;
  year: number;
  expectedCount?: number;
  onAddPlaceholder?: (num: number) => void;
  onEditQuestion?: (question: Question) => void;
  onDeleteQuestion?: (id: string) => void;
}

// ── Pattern Tagging Panel ─────────────────────────────────────────────────────

interface TagStatus {
  running: boolean;
  tagged: number;
  total: number;
  errors: number;
  started_at: string | null;
  finished_at: string | null;
  error: string | null;
  untagged_remaining: number;
}

function PatternTagPanel() {
  const [status, setStatus] = useState<TagStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const fetchStatus = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/admin/tag-patterns-status`, { headers: adminHeaders() });
      if (res.ok) setStatus(await res.json());
    } catch { /* ignore */ }
  }, []);

  useEffect(() => {
    fetchStatus();
  }, [fetchStatus]);

  useEffect(() => {
    if (status?.running) {
      pollRef.current = setInterval(fetchStatus, 4000);
    } else {
      if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null; }
    }
    return () => { if (pollRef.current) clearInterval(pollRef.current); };
  }, [status?.running, fetchStatus]);

  const handleTagAll = async () => {
    setLoading(true);
    try {
      await fetch(`${API_BASE}/admin/tag-patterns-all?limit=12000`, {
        method: 'POST', headers: adminHeaders(),
      });
      await fetchStatus();
      pollRef.current = setInterval(fetchStatus, 4000);
    } finally {
      setLoading(false);
    }
  };

  const untagged = status?.untagged_remaining ?? -1;
  const isRunning = status?.running ?? false;
  const allDone = untagged === 0;

  return (
    <div style={{
      marginTop: 24,
      padding: '16px 20px',
      background: 'rgba(124,111,255,0.06)',
      borderRadius: 14,
      border: '1px solid rgba(124,111,255,0.2)',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Tag size={16} color={C.accent} />
          <div>
            <div style={{ fontSize: 13, fontWeight: 700, color: C.text }}>Global Pattern Tagging</div>
            <div style={{ fontSize: 11, color: C.textSec, marginTop: 2 }}>
              {untagged < 0
                ? 'Loading...'
                : allDone
                  ? 'All questions are pattern-tagged'
                  : `${untagged.toLocaleString()} questions untagged across all exams`}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          {isRunning ? (
            <span style={{ fontSize: 12, color: C.accent, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}>
              <Spinner size={13} />
              Running — {status?.tagged ?? 0} tagged so far…
            </span>
          ) : status?.finished_at ? (
            <span style={{ fontSize: 12, color: C.success, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}>
              <CheckCircle2 size={13} />
              Last run: {status.tagged} tagged, {status.errors} errors
            </span>
          ) : null}

          <button
            onClick={handleTagAll}
            disabled={isRunning || loading || allDone}
            style={{
              padding: '7px 14px', borderRadius: 8, fontSize: 12, fontWeight: 700,
              fontFamily: 'inherit', cursor: isRunning || loading || allDone ? 'not-allowed' : 'pointer',
              background: allDone ? C.surface : C.accent,
              color: allDone ? C.textSec : '#fff',
              border: 'none',
              opacity: isRunning || loading ? 0.6 : 1,
            }}
          >
            {isRunning ? 'Running…' : allDone ? 'All Tagged' : 'Tag All Untagged'}
          </button>
        </div>
      </div>

      {isRunning && typeof status?.total === 'number' && status.total > 0 && (
        <div style={{ marginTop: 10 }}>
          <div style={{ height: 4, background: C.surface, borderRadius: 2, overflow: 'hidden' }}>
            <div style={{
              height: '100%',
              width: `${Math.min(100, Math.round((status.tagged / status.total) * 100))}%`,
              background: C.accent, borderRadius: 2,
              transition: 'width 0.6s ease',
            }} />
          </div>
          <div style={{ fontSize: 10, color: C.textSec, marginTop: 4 }}>
            {status.tagged} / {status.total} questions tagged
          </div>
        </div>
      )}

      {status?.error && (
        <div style={{ marginTop: 8, fontSize: 11, color: C.danger }}>Error: {status.error}</div>
      )}
    </div>
  );
}

function FixStaleExplanationsPanel({ examName, year }: { examName?: string; year?: number }) {
  const [state, setState] = useState<'idle' | 'checking' | 'running' | 'done' | 'error'>('idle');
  const [result, setResult] = useState<{ stale_found?: number; stale_deleted?: number; regenerated?: number; exams_processed?: number } | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const handleDryRun = async () => {
    setState('checking');
    setResult(null);
    setErrMsg(null);
    try {
      const params = new URLSearchParams({ dry_run: 'true' });
      if (examName) params.set('exam_name', examName);
      const res = await fetch(`${API_BASE}/admin/explanations/fix-stale?${params}`, {
        method: 'POST', headers: adminHeaders(),
      });
      const data = await res.json();
      setResult(data);
      setState('idle');
    } catch (e) {
      setErrMsg(String(e));
      setState('error');
    }
  };

  const handleFix = async () => {
    setState('running');
    setResult(null);
    setErrMsg(null);
    try {
      const params = new URLSearchParams();
      if (examName) params.set('exam_name', examName);
      const res = await fetch(`${API_BASE}/admin/explanations/fix-stale?${params}`, {
        method: 'POST', headers: adminHeaders(),
      });
      const data = await res.json();
      setResult(data);
      setState('done');
    } catch (e) {
      setErrMsg(String(e));
      setState('error');
    }
  };

  const staleCount = result?.stale_found ?? result?.stale_deleted;

  return (
    <div style={{
      marginTop: 16,
      padding: '16px 20px',
      background: 'rgba(245,158,11,0.06)',
      borderRadius: 14,
      border: '1px solid rgba(245,158,11,0.2)',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Zap size={16} color="#f59e0b" />
          <div>
            <div style={{ fontSize: 13, fontWeight: 700, color: C.text }}>Fix Stale Explanations</div>
            <div style={{ fontSize: 11, color: C.textSec, marginTop: 2 }}>
              Deletes explanations generated when answers were unverified, then regenerates them with verified answers.
              {staleCount !== undefined && (
                <span style={{ color: '#f59e0b', fontWeight: 700 }}> {staleCount} stale found.</span>
              )}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          {state === 'done' && (
            <span style={{ fontSize: 12, color: C.success, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}>
              <CheckCircle2 size={13} />
              {result?.stale_deleted} deleted · {result?.regenerated} regenerated ({result?.exams_processed} exam{result?.exams_processed === 1 ? '' : 's'})
            </span>
          )}
          {state === 'error' && (
            <span style={{ fontSize: 12, color: C.danger }}>{errMsg}</span>
          )}

          <button
            onClick={handleDryRun}
            disabled={state === 'checking' || state === 'running'}
            style={{
              padding: '7px 14px', borderRadius: 8, fontSize: 12, fontWeight: 700,
              fontFamily: 'inherit', cursor: state === 'checking' || state === 'running' ? 'not-allowed' : 'pointer',
              background: C.surface, color: C.text, border: `1px solid ${C.border}`,
              opacity: state === 'checking' || state === 'running' ? 0.6 : 1,
            }}
          >
            {state === 'checking' ? 'Checking…' : 'Dry Run'}
          </button>

          <button
            onClick={handleFix}
            disabled={state === 'checking' || state === 'running'}
            style={{
              padding: '7px 14px', borderRadius: 8, fontSize: 12, fontWeight: 700,
              fontFamily: 'inherit', cursor: state === 'checking' || state === 'running' ? 'not-allowed' : 'pointer',
              background: '#f59e0b', color: '#000',
              border: 'none',
              opacity: state === 'checking' || state === 'running' ? 0.6 : 1,
            }}
          >
            {state === 'running' ? (
              <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Spinner size={12} /> Fixing…
              </span>
            ) : 'Fix Stale'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Current Affairs Panel ───────────────────────────────────────────────────

interface CAStatus {
  status: string;
  database_connected: boolean;
  total_items: number;
  today_items: number;
  today_date: string;
  cached_items_count: number;
}

function CurrentAffairsPanel() {
  const [status, setStatus] = useState<CAStatus | null>(null);
  const [scraping, setScraping] = useState(false);
  const [scrapeResult, setScrapeResult] = useState<string | null>(null);
  const [showUploadModal, setShowUploadModal] = useState(false);

  const fetchStatus = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/admin/current-affairs/status`, { headers: adminHeaders() });
      if (res.ok) setStatus(await res.json());
    } catch { /* ignore */ }
  }, []);

  useEffect(() => {
    fetchStatus();
  }, [fetchStatus]);

  const handleScrapeToday = async () => {
    setScraping(true);
    setScrapeResult(null);
    try {
      const res = await fetch(`${API_BASE}/admin/current-affairs/scrape-today?limit=10`, {
        method: 'POST',
        headers: adminHeaders(),
      });
      const data = await res.json();
      if (res.ok) {
        setScrapeResult(`✅ Ingested ${data.items_ingested} items (skipped ${data.skipped_duplicates} duplicates) for ${data.date}`);
        fetchStatus();
      } else {
        setScrapeResult(`❌ Error: ${data.detail || 'Scrape failed'}`);
      }
    } catch (e: any) {
      setScrapeResult(`❌ Error: ${e.message || 'Scrape failed'}`);
    } finally {
      setScraping(false);
    }
  };

  return (
    <div style={{
      marginTop: 16,
      padding: 16,
      borderRadius: 16,
      background: 'rgba(255,255,255,0.03)',
      border: `1px solid ${C.border}`,
    }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{ width: 34, height: 34, borderRadius: 10, background: 'rgba(59,130,246,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Newspaper size={18} color="#3b82f6" />
          </div>
          <div>
            <div style={{ fontSize: 13, fontWeight: 700, color: C.text }}>
              Current Affairs Engine
            </div>
            <div style={{ fontSize: 11, color: C.textSec, marginTop: 2 }}>
              {status ? (
                <>
                  <span style={{ color: '#3b82f6', fontWeight: 700 }}>{status.today_items} items today</span> ({status.today_date}) · {status.total_items} total · {status.database_connected ? 'Supabase DB' : 'Fallback Cache'}
                </>
              ) : 'Checking current affairs status...'}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          {scrapeResult && (
            <span style={{ fontSize: 11, color: scrapeResult.startsWith('✅') ? C.success : C.danger, marginRight: 4 }}>
              {scrapeResult}
            </span>
          )}
          <button
            onClick={handleScrapeToday}
            disabled={scraping}
            style={{
              display: 'flex', alignItems: 'center', gap: 6,
              padding: '7px 12px', borderRadius: 8, fontSize: 12, fontWeight: 700,
              fontFamily: 'inherit', cursor: scraping ? 'wait' : 'pointer',
              background: 'rgba(59,130,246,0.15)',
              color: '#3b82f6',
              border: '1px solid rgba(59,130,246,0.3)',
            }}
            className="hover-lift"
          >
            {scraping ? <Spinner size={12} /> : <Zap size={13} />}
            {scraping ? 'Scraping PIB...' : "Scrape Today's News"}
          </button>

          <button
            onClick={() => setShowUploadModal(true)}
            style={{
              display: 'flex', alignItems: 'center', gap: 6,
              padding: '7px 12px', borderRadius: 8, fontSize: 12, fontWeight: 700,
              fontFamily: 'inherit', cursor: 'pointer',
              background: C.surface,
              color: C.text,
              border: `1px solid ${C.border}`,
            }}
            className="hover-lift"
          >
            <UploadCloud size={13} />
            Upload CA PDF
          </button>
        </div>
      </div>

      {showUploadModal && (
        <UploadCurrentAffairsModal
          onClose={() => setShowUploadModal(false)}
          onComplete={() => {
            setShowUploadModal(false);
            fetchStatus();
          }}
        />
      )}
    </div>
  );
}

function badgeStyle(bg: string, color: string) {
  return {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
    padding: '4px 8px',
    borderRadius: 999,
    background: bg,
    color,
    fontSize: 11,
    fontWeight: 700 as const,
    border: `1px solid ${color}20`,
  };
}

function toneForSeverity(severity: string) {
  if (severity === 'critical') return { bg: C.dangerDim, fg: C.danger };
  if (severity === 'high') return { bg: C.warnDim, fg: C.warn };
  if (severity === 'medium') return { bg: C.accentDim, fg: C.accent };
  return { bg: C.surface, fg: C.textSec };
}

function iconForIssue(issueType: string) {
  if (issueType === 'image/manual review') return <ImageIcon size={14} />;
  if (issueType === 'structural manual review' || issueType === 'numbering/data repair') return <Wrench size={14} />;
  if (issueType === 'explanation regeneration') return <RefreshCw size={14} />;
  return <ShieldAlert size={14} />;
}

export function AdminAuditPanel({
  questions,
  examName,
  year,
  expectedCount = 150,
  onAddPlaceholder,
  onEditQuestion,
}: AdminAuditPanelProps) {
  const [queue, setQueue] = useState<RepairQueueItem[]>([]);
  const [paper, setPaper] = useState<RepairQueuePaper | null>(null);
  const [queueLoading, setQueueLoading] = useState(false);
  const [queueError, setQueueError] = useState<string | null>(null);
  const [uploadIntent, setUploadIntent] = useState<'repair' | 'replace' | null>(null);

  const stats = useMemo(() => {
    const loadedNumbers = new Set(
      questions
        .map(q => q.question_number)
        .filter((n): n is number => typeof n === 'number')
    );
    const queueMissingNumbers = Array.from(
      new Set(
        queue
          .filter(item => item.issue_type === 'numbering/data repair' && !item.question_id && typeof item.question_number === 'number')
          .map(item => item.question_number as number)
      )
    ).sort((a, b) => a - b);

    const gaps =
      loadedNumbers.size > 0
        ? Array.from({ length: expectedCount }, (_, idx) => idx + 1).filter(num => !loadedNumbers.has(num))
        : queueMissingNumbers;

    const suspicious = questions.length > 0
      ? questions.filter(q =>
          (q.question.length < 50) ||
          q.needs_review ||
          q.question.toLowerCase().includes('space for rough work') ||
          q.question.toLowerCase().includes('missing number in the given table')
        )
      : queue.filter(item => item.publish_blocker !== 'none');

    const coverage = ((expectedCount - gaps.length) / expectedCount) * 100;
    const paperPenalty = (paper?.paper_blocker_count || 0) * 12;
    const rowPenalty = (paper?.row_blocker_count || suspicious.length) * 2;
    const health = Math.max(0, coverage - paperPenalty - rowPenalty);
    return { gaps, suspicious, health };
  }, [questions, queue, paper, expectedCount]);

  const repairSig = `${questions.length}:${questions.filter(q => q.needs_review).length}`;

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    const run = async () => {
      setQueueLoading(true);
      setQueueError(null);
      const timeout = window.setTimeout(() => controller.abort(), 15000);
      try {
        const params = new URLSearchParams({ exam_name: examName, exam_year: String(year) });
        const res = await fetch(`${API_BASE}/admin/repair-queue?${params.toString()}`, {
          headers: adminHeaders(),
          signal: controller.signal,
        });
        if (!res.ok) {
          const detail = await res.text().catch(() => '');
          throw new Error(detail || `Failed to load repair queue (${res.status})`);
        }
        const data = await res.json();
        if (cancelled) return;
        setQueue(data.items || []);
        const foundPaper = (data.papers || []).find((p: RepairQueuePaper) => p.exam_name === examName && p.exam_year === year) || null;
        setPaper(foundPaper);
      } catch (e: any) {
        if (!cancelled) {
          const message = e?.name === 'AbortError'
            ? 'Repair queue is taking too long to load. The backend may still be on an older deploy or temporarily stuck.'
            : (e?.message || 'Failed to load repair queue');
          setQueueError(message);
        }
      } finally {
        window.clearTimeout(timeout);
        if (!cancelled) setQueueLoading(false);
      }
    };
    run();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [examName, year, repairSig]);

  const groupedByIssue = useMemo(() => {
    const map = new Map<string, RepairQueueItem[]>();
    for (const item of queue) {
      const list = map.get(item.issue_type) || [];
      list.push(item);
      map.set(item.issue_type, list);
    }
    return Array.from(map.entries());
  }, [queue]);

  const mapQueueItemToQuestion = (item: RepairQueueItem): Question | null => {
    if (!item.question_id) return null;
    const canonical = questions.find(q => q.id === item.question_id);
    if (canonical) return canonical;
    if (typeof item.question_number === 'number') {
      const visibleByNumber = questions.find(q => q.question_number === item.question_number);
      if (visibleByNumber) return visibleByNumber;
    }
    return {
      id: item.question_id,
      question: item.question_text || '',
      question_number: item.question_number ?? undefined,
      options: {
        A: item.option_a || '',
        B: item.option_b || '',
        C: item.option_c || '',
        D: item.option_d || '',
      },
      answer: item.correct_answer || '',
      explanation: '',
      subject: item.subject || 'General Knowledge',
      topic: item.topic || 'General',
      subtopic: item.subtopic || '',
      difficulty: item.difficulty || 'Medium',
      concept: item.concept || '',
      type: item.question_type || 'mcq',
      year: item.exam_year,
      exam: item.exam_name,
      passage: item.passage || undefined,
      needs_review: item.needs_review ?? true,
      has_image: item.has_image ?? false,
      image_url: item.image_url || undefined,
    };
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="glass-panel"
      style={{ padding: 24, borderRadius: 24, marginBottom: 32, border: `1px solid ${C.accent}20` }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24, gap: 16, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ width: 40, height: 40, borderRadius: 12, background: C.accentDim, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <LayoutGrid size={20} color={C.accent} />
          </div>
          <div>
            <h2 style={{ fontSize: 18, fontFamily: "'Fraunces', serif", color: C.text }}>Admin Repair Queue</h2>
            <p style={{ fontSize: 12, color: C.textSec, fontFamily: "'DM Mono', monospace" }}>{examName} · {year}</p>
          </div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div style={{ fontSize: 24, fontWeight: 800, color: stats.health > 80 ? C.success : stats.health > 50 ? C.warn : C.danger, fontFamily: "'DM Mono', monospace" }}>
            {Math.round(stats.health)}%
          </div>
          <div style={{ fontSize: 10, color: C.textSec, textTransform: 'uppercase', letterSpacing: 1 }}>Health Score</div>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12, marginBottom: 20 }}>
        <div style={{ background: 'rgba(255,255,255,0.03)', borderRadius: 16, padding: 16, border: `1px solid ${C.border}` }}>
          <div style={{ fontSize: 11, color: C.textSec, textTransform: 'uppercase', letterSpacing: 1, marginBottom: 8 }}>Paper Status</div>
          <div style={{ fontSize: 16, fontWeight: 800, color: (paper?.blocked || paper?.reupload_needed) ? C.danger : paper?.likely_publishable_with_hidden_rows ? C.warn : C.success }}>
            {paper?.reupload_needed ? 'Reupload Needed' : paper?.blocked ? 'Blocked' : paper?.likely_publishable_with_hidden_rows ? 'Publishable With Hidden Rows' : 'Clean'}
          </div>
          <div style={{ fontSize: 12, color: C.textSec, marginTop: 6 }}>
            {paper ? `${paper.visible_question_count} visible · ${paper.hidden_question_count} hidden` : 'Loading status...'}
          </div>
          {paper && (paper.row_blocker_count > 0 || paper.reupload_needed || paper.blocked) && (
            <div style={{ display: 'flex', gap: 6, marginTop: 12, flexWrap: 'wrap' }}>
              {paper.row_blocker_count > 0 && (
                <button
                  onClick={() => setUploadIntent('repair')}
                  style={{ display: 'flex', alignItems: 'center', gap: 5, padding: '6px 10px', background: 'rgba(34,197,94,0.12)', border: '1px solid rgba(34,197,94,0.3)', borderRadius: 8, fontSize: 11, fontWeight: 700, color: '#22c55e', cursor: 'pointer' }}
                  className="hover-lift"
                >
                  <Wrench size={12} /> Repair Questions
                </button>
              )}
              {(paper.reupload_needed || paper.blocked || paper.visible_question_count === 0) && (
                <button
                  onClick={() => setUploadIntent('replace')}
                  style={{ display: 'flex', alignItems: 'center', gap: 5, padding: '6px 10px', background: 'rgba(251,191,36,0.12)', border: '1px solid rgba(251,191,36,0.3)', borderRadius: 8, fontSize: 11, fontWeight: 700, color: '#FBBF24', cursor: 'pointer' }}
                  className="hover-lift"
                >
                  <UploadCloud size={12} /> Replace Paper
                </button>
              )}
            </div>
          )}
        </div>
        <div style={{ background: 'rgba(255,255,255,0.03)', borderRadius: 16, padding: 16, border: `1px solid ${C.border}` }}>
          <div style={{ fontSize: 11, color: C.textSec, textTransform: 'uppercase', letterSpacing: 1, marginBottom: 8 }}>Repair Rows</div>
          <div style={{ fontSize: 16, fontWeight: 800, color: C.text }}>{queue.length}</div>
          <div style={{ fontSize: 12, color: C.textSec, marginTop: 6 }}>
            {paper ? `${paper.paper_blocker_count} paper blockers · ${paper.row_blocker_count} row blockers` : 'Classifying...'}
          </div>
        </div>
        <div style={{ background: 'rgba(255,255,255,0.03)', borderRadius: 16, padding: 16, border: `1px solid ${stats.gaps.length > 0 ? C.warn + '30' : C.border}` }}>
          <div style={{ fontSize: 11, color: C.textSec, textTransform: 'uppercase', letterSpacing: 1, marginBottom: 8 }}>Missing Numbers</div>
          <div style={{ fontSize: 16, fontWeight: 800, color: stats.gaps.length > 0 ? C.warn : C.success }}>{stats.gaps.length}</div>
          <div style={{ fontSize: 12, color: C.textSec, marginTop: 6 }}>
            {stats.gaps.length > 0 ? stats.gaps.slice(0, 6).map(n => `Q${n}`).join(', ') : 'No numbering gaps'}
          </div>
        </div>
      </div>

      {stats.gaps.length > 0 && (
        <div style={{ marginBottom: 20, display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {stats.gaps.slice(0, 20).map(num => (
            <button
              key={num}
              onClick={() => onAddPlaceholder?.(num)}
              style={{ padding: '4px 8px', background: C.surface, border: `1px solid ${C.border}`, borderRadius: 6, fontSize: 11, color: C.text, cursor: 'pointer' }}
              className="hover-lift"
            >
              Add Q{num}
            </button>
          ))}
        </div>
      )}

      {queueError && (
        <div style={{ padding: 14, borderRadius: 12, background: C.dangerDim, border: `1px solid ${C.danger}30`, color: C.danger, fontSize: 12, marginBottom: 20 }}>
          {queueError}
        </div>
      )}

      {queueLoading ? (
        <div style={{ fontSize: 13, color: C.textSec }}>Loading repair queue…</div>
      ) : queue.length === 0 ? (
        <div style={{ fontSize: 13, color: C.successDim, display: 'flex', alignItems: 'center', gap: 8 }}>
          <CheckCircle2 size={14} /> No repair items detected for this paper.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          {groupedByIssue.map(([issueType, items]) => (
            <div key={issueType} style={{ background: 'rgba(255,255,255,0.03)', borderRadius: 16, padding: 16, border: `1px solid ${C.border}` }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
                <div style={{ ...badgeStyle(C.surface, C.textSec) }}>
                  {iconForIssue(issueType)}
                  {issueType}
                </div>
                <span style={{ fontSize: 12, color: C.textSec }}>{items.length} row{items.length === 1 ? '' : 's'}</span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {items.slice(0, 40).map(item => {
                  const tone = toneForSeverity(item.severity);
                  const preview = item.question_text?.trim()
                    ? item.question_text.trim()
                    : item.question_id
                      ? 'Question row exists but content is broken or incomplete.'
                      : 'Missing numbered question. Add a repair draft and fill the content manually if extraction cannot recover it.';
                  return (
                    <div key={`${item.question_id || 'paper'}-${item.question_number || 'na'}-${item.issue_type}`} style={{ display: 'grid', gridTemplateColumns: '120px 1fr auto', gap: 10, alignItems: 'center', background: 'rgba(0,0,0,0.18)', padding: 10, borderRadius: 10 }}>
                      <div style={{ fontSize: 12, fontWeight: 700, color: C.text }}>
                        Q{item.question_number ?? '?'}
                      </div>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <span style={badgeStyle(tone.bg, tone.fg)}>{item.severity}</span>
                        <span style={badgeStyle(item.publish_blocker === 'paper' ? C.dangerDim : C.accentDim, item.publish_blocker === 'paper' ? C.danger : C.accent)}>
                          {item.publish_blocker === 'paper' ? 'Blocks paper' : item.publish_blocker === 'row' ? 'Hide row' : 'No block'}
                        </span>
                        {item.safe_to_hide && (
                          <span style={badgeStyle(C.surface, C.textSec)}>
                            <EyeOff size={12} /> safe to hide
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: 11, color: C.textSec, fontFamily: "'DM Mono', monospace" }}>{item.priority}</div>
                      <div style={{ gridColumn: '1 / -1', fontSize: 12, color: C.text, lineHeight: 1.55, background: 'rgba(255,255,255,0.02)', border: `1px solid ${C.border}`, borderRadius: 10, padding: '10px 12px' }}>
                        {item.passage && (
                          <div style={{ marginBottom: 12, paddingBottom: 12, borderBottom: `1px dashed ${C.border}` }}>
                            <span style={{ display: 'block', fontSize: 9, fontWeight: 800, color: C.textTert, textTransform: 'uppercase', letterSpacing: 1, marginBottom: 4 }}>Passage</span>
                            <span style={{ color: C.textSec, fontFamily: "'Fraunces', Georgia, serif" }}>{item.passage}</span>
                          </div>
                        )}
                        {preview}
                        {(item.option_a || item.option_b || item.option_c || item.option_d) && (
                          <div style={{ display: 'grid', gap: 4, marginTop: 10, fontSize: 11, color: C.textSec }}>
                            {item.option_a && <div><span style={{ color: C.text, fontWeight: 700 }}>A.</span> {item.option_a}</div>}
                            {item.option_b && <div><span style={{ color: C.text, fontWeight: 700 }}>B.</span> {item.option_b}</div>}
                            {item.option_c && <div><span style={{ color: C.text, fontWeight: 700 }}>C.</span> {item.option_c}</div>}
                            {item.option_d && <div><span style={{ color: C.text, fontWeight: 700 }}>D.</span> {item.option_d}</div>}
                          </div>
                        )}
                      </div>
                      <div style={{ gridColumn: '1 / -1', fontSize: 11, color: C.textSec, lineHeight: 1.5 }}>
                        {item.reasons.join(' · ')}
                      </div>
                      <div style={{ gridColumn: '1 / -1', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        {item.question_id ? (
                          <button
                            onClick={() => {
                              const question = mapQueueItemToQuestion(item);
                              if (question) onEditQuestion?.(question);
                            }}
                            style={{ padding: '6px 10px', background: C.accentDim, border: `1px solid ${C.accent}40`, borderRadius: 8, fontSize: 11, color: C.accentText, cursor: 'pointer' }}
                            className="hover-lift"
                          >
                            Edit Repair Row
                          </button>
                        ) : (
                          <button
                            onClick={() => item.question_number && onAddPlaceholder?.(item.question_number)}
                            style={{ padding: '6px 10px', background: C.surface, border: `1px solid ${C.border}`, borderRadius: 8, fontSize: 11, color: C.text, cursor: 'pointer' }}
                            className="hover-lift"
                          >
                            Add Repair Draft
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
                {items.length > 40 && (
                  <div style={{ fontSize: 11, color: C.textSec, textAlign: 'center' }}>
                    + {items.length - 40} more {issueType} rows
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <div style={{ marginTop: 24, padding: '12px 16px', background: C.accentDim + '20', borderRadius: 12, border: `1px solid ${C.accent}20`, display: 'flex', gap: 12, alignItems: 'flex-start' }}>
        <Info size={16} color={C.accent} style={{ marginTop: 2 }} />
        <p style={{ fontSize: 12, color: C.textSec, lineHeight: 1.5 }}>
          This queue is driven by the backend repair audit. Rows marked <span style={{ color: C.accent }}>Hide row</span> are safe to keep out of the public paper without blocking the whole exam. Rows marked <span style={{ color: C.danger }}>Blocks paper</span> need structural or numbering repair first.
        </p>
      </div>

      <PatternTagPanel />
      <FixStaleExplanationsPanel examName={examName} year={year} />
      <CurrentAffairsPanel />

      <AnimatePresence>
        {uploadIntent && (
          <UploadPaperModal
            prefill={{ examName, year, intent: uploadIntent }}
            onClose={() => setUploadIntent(null)}
            onComplete={() => setUploadIntent(null)}
          />
        )}
      </AnimatePresence>
    </motion.div>
  );
}
