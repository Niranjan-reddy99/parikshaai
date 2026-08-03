import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Loader2 } from 'lucide-react';
import { C } from '../lib/tokens';
import { API_BASE } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { type ExamSession, type View } from '../types';
import { ResultsQuestionReview } from './results/ResultsQuestionReview';

interface ResultsQuestionReviewPageProps {
  examSession: ExamSession;
  loadMoreResults: () => Promise<void>;
  setView: (v: View) => void;
}

// Split out of ResultsView so the results summary page never has to load or
// render every question up front — this page is only fetched/mounted once
// someone actually asks to see the full review, and it owns its own
// pagination instead of growing the summary page unbounded.
export function ResultsQuestionReviewPage({ examSession, loadMoreResults, setView }: ResultsQuestionReviewPageProps) {
  const { questions: qs, answers, examName } = examSession;
  const { getApiToken } = useAuth();
  const [explanations, setExplanations] = useState<Record<string, string>>({});
  const [loadingExp, setLoadingExp] = useState<Set<string>>(new Set());
  const [visibleCount, setVisibleCount] = useState(20);
  const [loadingMoreResults, setLoadingMoreResults] = useState(false);

  useEffect(() => {
    setVisibleCount((prev) => Math.min(Math.max(prev, 20), qs.length || 20));
  }, [qs.length]);

  const fetchBatchExplanations = async (questionIds: string[], token: string | null) => {
    const merged: Record<string, string> = {};
    for (let i = 0; i < questionIds.length; i += 50) {
      const chunk = questionIds.slice(i, i + 50);
      if (!chunk.length) continue;
      const res = await fetch(`${API_BASE}/explanations/batch`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ question_ids: chunk }),
      });
      if (!res.ok) continue;
      const data: Record<string, string> = await res.json();
      Object.assign(merged, data || {});
    }
    return merged;
  };

  // Hydrate only already-generated explanations on mount — same lazy contract
  // as the results page had: never fan out paid AI calls for every question.
  const prefetchKeyRef = useRef('');
  useEffect(() => {
    const prefetchKey = `${examName}:${qs.length}`;
    if (prefetchKeyRef.current === prefetchKey) return;
    prefetchKeyRef.current = prefetchKey;
    const work = qs
      .filter(q => q.id && (!q.explanation || q.explanation.length <= 5))
      .map(q => q.id!);
    if (!work.length) return;
    void (async () => {
      const token = await getApiToken();
      try {
        const cached = await fetchBatchExplanations(work, token);
        if (Object.keys(cached).length) {
          setExplanations(prev => ({ ...prev, ...cached }));
        }
      } catch {
        // Missing explanations are loaded only when the user opens one.
      }
    })();
  }, [getApiToken, qs, examName]);

  const loadExplanation = async (qId: string) => {
    if (!qId || loadingExp.has(qId)) return;
    setLoadingExp(prev => new Set(prev).add(qId));
    try {
      const token = await getApiToken();
      const res = await fetch(`${API_BASE}/explanation/${qId}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.ok) {
        const d = await res.json();
        const expl = (d.explanation || '').trim();
        setExplanations(prev => ({ ...prev, [qId]: expl || 'Explanation unavailable.' }));
      } else {
        setExplanations(prev => ({ ...prev, [qId]: 'failed' }));
      }
    } catch {
      setExplanations(prev => ({ ...prev, [qId]: 'failed' }));
    } finally {
      setLoadingExp(prev => { const n = new Set(prev); n.delete(qId); return n; });
    }
  };

  const visibleQs = qs.slice(0, visibleCount);

  return (
    <div className="results-review-shell" style={{ maxWidth: 900, margin: '0 auto', paddingBottom: 60 }}>
      <button
        type="button"
        onClick={() => setView('results')}
        style={{
          display: 'inline-flex', alignItems: 'center', gap: 8,
          padding: '8px 14px', marginBottom: 14,
          background: 'transparent', border: `1px solid ${C.border}`, borderRadius: 10,
          color: C.textSec, fontSize: 13, fontWeight: 650, fontFamily: 'inherit', cursor: 'pointer',
        }}
      >
        <ArrowLeft style={{ width: 14, height: 14 }} />
        Back to Results
      </button>

      <ResultsQuestionReview
        questions={visibleQs}
        answers={answers}
        explanations={explanations}
        loadingExp={loadingExp}
        onLoadExplanation={loadExplanation}
        onResetExplanation={(questionId) => {
          setExplanations(prev => {
            const next = { ...prev };
            delete next[questionId];
            return next;
          });
        }}
      />

      {(visibleCount < qs.length || examSession.hasMore) && (
        <div style={{ display: 'flex', justifyContent: 'center', marginTop: 18 }}>
          <button
            onClick={async () => {
              if (visibleCount < qs.length) {
                setVisibleCount((prev) => Math.min(prev + 20, qs.length));
                return;
              }
              if (!examSession.hasMore || loadingMoreResults) return;
              setLoadingMoreResults(true);
              try {
                const before = qs.length;
                await loadMoreResults();
                setVisibleCount((prev) => Math.max(prev, before + 20));
              } finally {
                setLoadingMoreResults(false);
              }
            }}
            disabled={loadingMoreResults}
            style={{
              padding: '10px 18px', background: C.surface, border: `1px solid ${C.border}`, borderRadius: 10,
              fontSize: 13, fontWeight: 600, color: C.text,
              cursor: loadingMoreResults ? 'default' : 'pointer', opacity: loadingMoreResults ? 0.7 : 1,
              display: 'inline-flex', alignItems: 'center', gap: 8,
            }}
          >
            {loadingMoreResults ? <Loader2 style={{ width: 14, height: 14, animation: 'spin 1s linear infinite' }} /> : null}
            {visibleCount < qs.length ? 'Show Next 20 Questions' : 'Load Next 20 Questions'}
          </button>
        </div>
      )}
    </div>
  );
}
