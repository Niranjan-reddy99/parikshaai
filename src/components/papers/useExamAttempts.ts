import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { API_BASE, apiFetch, readApiError } from '../../lib/api';
import { type ExamSession, type Question, type View } from '../../types';

/* Loads the student's saved Exam-mode attempts for one paper and opens a past
   attempt in the results screen. Same API calls as before the redesign. */

export interface ExamAttemptSummary {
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

export function attemptErrorMessage(error: unknown) {
  const message = error instanceof Error ? error.message : String(error || '');
  if (message.toLowerCase().includes('failed to fetch')) return 'Could not reach the server. Check your connection and try again.';
  return message || 'Could not load your attempts.';
}

export function attemptSeconds(startTime?: number, submittedAt?: string): number | null {
  const end = submittedAt ? new Date(submittedAt).getTime() : NaN;
  if (!startTime || Number.isNaN(end)) return null;
  return Math.max(0, Math.floor((end - startTime) / 1000));
}

export function useExamAttempts({ examName, year, paperId, shiftLabel, setExamSession, setExamTimer, setView }: {
  examName: string;
  year: number;
  paperId?: string | null;
  shiftLabel?: string | null;
  setExamSession: (session: ExamSession | null) => void;
  setExamTimer: (seconds: number) => void;
  setView: (view: View) => void;
}) {
  const { user } = useAuth();
  const [attempts, setAttempts] = useState<ExamAttemptSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [openError, setOpenError] = useState<string | null>(null);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async () => {
    if (!user || !examName || !year) {
      setAttempts([]);
      setError(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ exam_name: examName, year: String(year) });
      if (paperId) params.set('paperId', paperId);
      if (shiftLabel) params.set('shiftLabel', shiftLabel);
      const res = await apiFetch(`${API_BASE}/exam-sessions?${params.toString()}`);
      if (!res.ok) throw new Error(await readApiError(res, 'Could not load your attempts.'));
      const rows: ExamAttemptSummary[] = await res.json();
      setAttempts(Array.isArray(rows) ? rows : []);
    } catch (err) {
      setError(attemptErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [user, examName, year, paperId, shiftLabel]);

  useEffect(() => {
    if (debounce.current) clearTimeout(debounce.current);
    debounce.current = setTimeout(() => { void load(); }, 300);
    return () => { if (debounce.current) clearTimeout(debounce.current); };
  }, [load]);

  const openAttempt = async (sessionId: string) => {
    setOpeningId(sessionId);
    setOpenError(null);
    try {
      const res = await apiFetch(`${API_BASE}/exam-sessions/${sessionId}`);
      if (!res.ok) throw new Error(await readApiError(res, 'Could not open this attempt.'));
      const data: StoredExamSession = await res.json();
      const duration = data.duration || 0;
      const elapsed = Math.min(duration, attemptSeconds(data.startTime, data.submittedAt) ?? duration);
      setExamTimer(Math.max(0, duration - elapsed));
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
    } catch (err) {
      setOpenError(attemptErrorMessage(err));
    } finally {
      setOpeningId(null);
    }
  };

  return { attempts, loading, error, openError, clearOpenError: () => setOpenError(null), openingId, reload: load, openAttempt };
}
