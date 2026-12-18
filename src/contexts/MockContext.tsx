import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { type ExamSession, type Question } from '../types/index';
import { useExam } from './ExamContext';

// ── Context type ──────────────────────────────────────────────────────────────

interface MockContextValue {
  examSession: ExamSession | null;
  setExamSession: React.Dispatch<React.SetStateAction<ExamSession | null>>;
  examTimer: number;
  setExamTimer: React.Dispatch<React.SetStateAction<number>>;
  mockBatchLoading: boolean;
  setMockBatchLoading: React.Dispatch<React.SetStateAction<boolean>>;
  /** Set when loading the next questions failed (e.g. the connection dropped); null otherwise. */
  mockLoadMoreError: string | null;
  setMockLoadMoreError: React.Dispatch<React.SetStateAction<string | null>>;
  updateExamSessionQuestion: (questionId: string, patch: Partial<Question>) => void;
  loadMoreMockQuestions: () => Promise<void>;
  loadMoreResultQuestions: () => Promise<void>;
}

const MockContext = createContext<MockContextValue | null>(null);

// ── Provider ──────────────────────────────────────────────────────────────────

export function MockProvider({ children }: { children: ReactNode }) {
  const { requestExamPage, loadMoreExamQuestions, buildQuestionSetKey, getExamPageEntry } = useExam();

  const [examSession, setExamSession] = useState<ExamSession | null>(null);
  const [examTimer, setExamTimer] = useState(0);
  const [mockBatchLoading, setMockBatchLoading] = useState(false);
  const [mockLoadMoreError, setMockLoadMoreError] = useState<string | null>(null);

  // A new (or retaken) exam starts without the previous exam's load error.
  useEffect(() => {
    setMockLoadMoreError(null);
  }, [examSession?.startTime, examSession?.examName, examSession?.year]);

  const updateExamSessionQuestion = (questionId: string, patch: Partial<Question>) => {
    setExamSession((prev) =>
      prev
        ? {
            ...prev,
            questions: prev.questions.map((item) =>
              item.id === questionId ? { ...item, ...patch } : item
            ),
          }
        : prev
    );
  };

  const loadMoreMockQuestions = async () => {
    if (!examSession || mockBatchLoading) return;
    setMockBatchLoading(true);
    setMockLoadMoreError(null);
    try {
      const page = await requestExamPage(examSession.examName, examSession.year, {
        pageSize: 20,
        cursor: examSession.nextCursor,
        paperId: examSession.paperId,
        shiftLabel: examSession.shiftLabel,
      });
      setExamSession((prev) =>
        prev
          ? {
              ...prev,
              questions: (() => {
                const seen = new Set(prev.questions.map((q) => q.id));
                const fresh = page.rows.filter((q) => !seen.has(q.id));
                return fresh.length ? [...prev.questions, ...fresh] : prev.questions;
              })(),
              hasMore: page.hasMore,
              nextCursor: page.nextCursor,
              totalCount: page.totalCount || prev.totalCount,
            }
          : prev
      );
    } catch (e: unknown) {
      // A dropped connection must not become an unhandled error or a silent spinner:
      // keep the answers, tell the student, and let them (or the reconnect) retry.
      setMockLoadMoreError(e instanceof Error && e.message ? e.message : 'Failed to load more questions');
    } finally {
      setMockBatchLoading(false);
    }
  };

  const loadMoreResultQuestions = async () => {
    if (!examSession) return;
    const rows = await loadMoreExamQuestions(examSession.examName, examSession.year, 20, {
      paperId: examSession.paperId,
      shiftLabel: examSession.shiftLabel,
    });
    const key = buildQuestionSetKey(examSession.examName, examSession.year, {
      paperId: examSession.paperId,
      shiftLabel: examSession.shiftLabel,
    });
    setExamSession((prev) =>
      prev
        ? {
            ...prev,
            questions: rows,
            hasMore: getExamPageEntry(key)?.hasMore,
            nextCursor: getExamPageEntry(key)?.nextCursor,
            totalCount: getExamPageEntry(key)?.totalCount || prev.totalCount,
          }
        : prev
    );
  };

  return (
    <MockContext.Provider value={{
      examSession, setExamSession,
      examTimer, setExamTimer,
      mockBatchLoading, setMockBatchLoading,
      mockLoadMoreError, setMockLoadMoreError,
      updateExamSessionQuestion,
      loadMoreMockQuestions,
      loadMoreResultQuestions,
    }}>
      {children}
    </MockContext.Provider>
  );
}

// ── Hook ──────────────────────────────────────────────────────────────────────

export function useMock(): MockContextValue {
  const ctx = useContext(MockContext);
  if (!ctx) throw new Error('useMock must be used within MockProvider');
  return ctx;
}
