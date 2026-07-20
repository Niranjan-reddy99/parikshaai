import { useEffect, useState } from 'react';
import { Calendar, Clock, Award, ArrowRight, Loader2, RefreshCw, X } from 'lucide-react';
import { C, accuracyColor } from '../../lib/tokens';
import { useAuth } from '../../contexts/AuthContext';
import { getDb } from '../../firebase';
import { type ExamSession, type Question, type View } from '../../types';

interface ExamAttemptSummary {
  id: string;
  examName: string;
  year: number;
  paperId?: string | null;
  shiftLabel?: string | null;
  submittedAt?: string;
  score?: number;
  totalCount?: number;
  duration?: number;
  startTime?: number;
}

interface StoredExamSession extends ExamAttemptSummary {
  answers?: Record<string, string>;
  questions?: Question[];
}

function formatDate(isoString: string) {
  const d = new Date(isoString);
  if (isNaN(d.getTime())) return 'Unknown Date';
  return d.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatDuration(startTime: number, submittedAtStr: string) {
  const start = startTime;
  const end = new Date(submittedAtStr).getTime();
  if (isNaN(end) || !start) return '—';
  const diffMs = end - start;
  const diffSec = Math.max(0, Math.floor(diffMs / 1000));
  const mins = Math.floor(diffSec / 60);
  const secs = diffSec % 60;
  if (mins === 0) return `${secs}s`;
  return `${mins}m ${secs}s`;
}

function getElapsedSeconds(startTime?: number, submittedAtStr?: string, duration?: number) {
  const end = submittedAtStr ? new Date(submittedAtStr).getTime() : NaN;
  if (!startTime || isNaN(end)) return duration || 0;
  return Math.max(0, Math.floor((end - startTime) / 1000));
}

function attemptHistoryErrorMessage(error: unknown) {
  const message = error instanceof Error ? error.message : String(error || '');
  if (message.toLowerCase().includes('failed to fetch')) {
    return 'Could not reach the backend. Check that the API server is running and reload this page.';
  }
  return message || 'Failed to load attempts';
}

function normalizeStoredSession(id: string, data: any): StoredExamSession {
  return {
    id,
    examName: data.examName,
    year: data.year,
    paperId: data.paperId ?? null,
    shiftLabel: data.shiftLabel ?? null,
    submittedAt: typeof data.submittedAt === 'string'
      ? data.submittedAt
      : data.submittedAt?.toDate?.()?.toISOString?.(),
    score: data.score,
    totalCount: data.totalCount,
    duration: data.duration,
    startTime: data.startTime,
    answers: data.answers,
    questions: data.questions,
  };
}

interface ExamDetailAttemptHistoryProps {
  examName: string;
  year: number;
  paperId?: string | null;
  shiftLabel?: string | null;
  setExamSession: (s: ExamSession | null) => void;
  setExamTimer: (seconds: number) => void;
  setView: (v: View) => void;
}

export function ExamDetailAttemptHistory({
  examName,
  year,
  paperId,
  shiftLabel,
  setExamSession,
  setExamTimer,
  setView,
}: ExamDetailAttemptHistoryProps) {
  const { user } = useAuth();
  const [attempts, setAttempts] = useState<ExamAttemptSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadingSessionId, setLoadingSessionId] = useState<string | null>(null);
  const [restoreError, setRestoreError] = useState<string | null>(null);

  const loadAttemptsFromClientFirestore = async () => {
    if (!user) return [];
    const [{ collection, getDocs, query, where }, db] = await Promise.all([
      import('firebase/firestore'),
      getDb(),
    ]);
    const snap = await getDocs(query(collection(db, 'exam_sessions'), where('userId', '==', user.uid)));
    const rows = snap.docs
      .map((item) => normalizeStoredSession(item.id, item.data()))
      .filter((item) => {
        if (examName && item.examName !== examName) return false;
        if (year !== undefined && item.year !== year) return false;
        if (paperId && item.paperId !== paperId) return false;
        if (shiftLabel && item.shiftLabel !== shiftLabel) return false;
        return true;
      });
    rows.sort((a, b) => String(b.submittedAt || '').localeCompare(String(a.submittedAt || '')));
    return rows.slice(0, 1);
  };

  const loadAttempts = async () => {
    if (!user) {
      setAttempts([]);
      setError(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      setAttempts(await loadAttemptsFromClientFirestore());
    } catch (err: any) {
      try {
        setAttempts(await loadAttemptsFromClientFirestore());
      } catch {
        setError(attemptHistoryErrorMessage(err));
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAttempts();
  }, [examName, year, paperId, shiftLabel, user?.uid]);

  const handleAnalyze = async (sessionId: string) => {
    setLoadingSessionId(sessionId);
    try {
      const [{ doc, getDoc }, db] = await Promise.all([
        import('firebase/firestore'),
        getDb(),
      ]);
      const snap = await getDoc(doc(db, 'exam_sessions', sessionId));
      if (!snap.exists()) throw new Error('Failed to load session details (404: Not found)');
      if (!user || snap.data()?.userId !== user.uid) throw new Error('Failed to load session details (403: Forbidden)');
      const data = normalizeStoredSession(snap.id, snap.data());
      const duration = data.duration || 0;
      const elapsedSeconds = Math.min(duration, getElapsedSeconds(data.startTime, data.submittedAt, duration));
      setExamTimer(Math.max(0, duration - elapsedSeconds));
      setExamSession({
        questions: data.questions || [],
        currentIndex: 0,
        answers: data.answers || {},
        startTime: data.startTime || Date.now(),
        duration,
        isFinished: true,
        examName: data.examName || examName,
        year: data.year || year,
        paperId: data.paperId ?? null,
        shiftLabel: data.shiftLabel ?? null,
        totalCount: data.totalCount || data.questions?.length || 0,
        hasMore: false,
        nextCursor: null,
      });
      setView('results');
    } catch (err: any) {
      setRestoreError(attemptHistoryErrorMessage(err));
    } finally {
      setLoadingSessionId(null);
    }
  };

  return (
    <div className="glass-panel attempt-history-panel" style={{ padding: '24px 28px', borderRadius: 22, marginTop: 24, position: 'relative' }}>
      {restoreError && (
        <div className="attempt-history-error">
          <span>{restoreError}</span>
          <button type="button" onClick={() => setRestoreError(null)} aria-label="Dismiss restore error">
            <X size={14} />
          </button>
        </div>
      )}
      <div className="attempt-history-head" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18 }}>
        <div>
          <h3 style={{ fontSize: 16, fontWeight: 800, color: C.text, margin: 0 }}>Past Attempts</h3>
          <p style={{ fontSize: 12, color: C.textSec, margin: '4px 0 0' }}>Your progress and mistargets on this exam paper</p>
        </div>
        <button
          className="app-button"
          onClick={loadAttempts}
          disabled={loading}
          style={{ minHeight: 34, background: 'none', border: '1px solid transparent', cursor: 'pointer', color: C.textTert, display: 'flex', alignItems: 'center', gap: 4, fontSize: 12, padding: '0 10px' }}
        >
          <RefreshCw size={12} className={loading ? 'animate-spin' : ''} /> Refresh
        </button>
      </div>

      {loading && attempts.length === 0 ? (
        <div className="attempt-history-skeleton">
          <div />
          <div />
          <div />
        </div>
      ) : error ? (
        <div className="app-error-state" style={{ padding: 14, borderRadius: 12, background: C.dangerDim, border: `1px solid ${C.danger}30`, color: C.danger, fontSize: 13 }}>
          {error}
        </div>
      ) : attempts.length === 0 ? (
        <div className="app-empty-state" style={{ padding: '30px 20px', textAlign: 'center', border: `1px dashed ${C.border}`, borderRadius: 14 }}>
          <Award size={28} style={{ color: C.textTert, marginBottom: 8, opacity: 0.6 }} />
          <div style={{ fontSize: 13.5, fontWeight: 700, color: C.textSec }}>No attempts logged yet</div>
          <div style={{ fontSize: 11.5, color: C.textTert, marginTop: 4 }}>Complete this paper in Exam Mode to save and analyze your attempts.</div>
        </div>
      ) : (
        <div className="attempt-history-list" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {attempts.map((attempt) => {
            const totalCount = attempt.totalCount || 0;
            const score = attempt.score || 0;
            const acc = totalCount > 0 ? Math.round((score / totalCount) * 100) : 0;
            const accColorVal = accuracyColor(acc);
            const isAnalyzing = loadingSessionId === attempt.id;

            return (
              <div
                className="attempt-history-card"
                key={attempt.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '14px 18px',
                  background: C.surface2,
                  border: `1px solid ${C.border}`,
                  borderRadius: 14,
                  gap: 12,
                  flexWrap: 'wrap',
                }}
              >
                <div className="attempt-history-summary" style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                  <div style={{
                    width: 38,
                    height: 38,
                    borderRadius: '50%',
                    background: acc >= 75 ? 'rgba(0, 175, 155, 0.1)' : acc >= 50 ? 'rgba(255, 161, 22, 0.1)' : 'rgba(239, 68, 68, 0.1)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}>
                    <Award size={18} style={{ color: accColorVal }} />
                  </div>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <span style={{ fontSize: 13, fontWeight: 700, color: C.text }}>
                        {acc}% Correct
                      </span>
                      <span style={{ fontSize: 11, color: C.textTert, fontFamily: "var(--font-mono)" }}>
                        ({score}/{totalCount} Qs)
                      </span>
                    </div>
                    <div className="attempt-history-meta" style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 3, fontSize: 11.5, color: C.textSec }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        <Calendar size={11} /> {formatDate(attempt.submittedAt || '')}
                      </span>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        <Clock size={11} /> {formatDuration(attempt.startTime || 0, attempt.submittedAt || '')}
                      </span>
                    </div>
                  </div>
                </div>

                <button
                  className="app-button app-button-soft attempt-review-button"
                  onClick={() => handleAnalyze(attempt.id)}
                  disabled={!!loadingSessionId}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '8px 16px',
                    borderRadius: 9,
                    background: isAnalyzing ? C.surface2 : 'var(--blue-soft)',
                    border: isAnalyzing ? `1px solid ${C.border}` : '1px solid rgba(37, 99, 235, 0.15)',
                    color: isAnalyzing ? C.textTert : '#2563eb',
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: isAnalyzing ? 'not-allowed' : 'pointer',
                    fontFamily: 'inherit',
                    transition: 'all 0.15s ease',
                  }}
                >
                  {isAnalyzing ? (
                    <>
                      <Loader2 size={12} className="animate-spin" style={{ marginRight: 4 }} /> Analyzing...
                    </>
                  ) : (
                    <>
                      Analyze Mistakes <ArrowRight size={13} />
                    </>
                  )}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
