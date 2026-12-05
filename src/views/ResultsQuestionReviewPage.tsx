import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Download } from 'lucide-react';
import { Spinner } from '../components/ui/Spinner';
import { displayPaperName } from '../components/papers/paperUtils';
import { API_BASE } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { type ExamSession, type View } from '../types';
import { ResultsQuestionReview } from './results/ResultsQuestionReview';
import { reviewOutcome, type ReviewFilter } from './results/resultsTypes';
import '../styles/play/results.css';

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
  const [filter, setFilter] = useState<ReviewFilter>('all');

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
  const counts = qs.reduce(
    (acc, question, index) => {
      const outcome = reviewOutcome(question, answers[index]);
      if (outcome !== 'deleted') acc[outcome] += 1;
      return acc;
    },
    { correct: 0, wrong: 0, skipped: 0 },
  );
  const filters: { key: ReviewFilter; label: string; count: number }[] = [
    { key: 'all', label: 'All', count: qs.length },
    { key: 'wrong', label: 'Wrong', count: counts.wrong },
    { key: 'skipped', label: 'Skipped', count: counts.skipped },
    { key: 'correct', label: 'Correct', count: counts.correct },
  ];
  // Filters look at every loaded question; "All" pages through them 20 at a time.
  const showingAll = filter === 'all';
  const canShowMore = showingAll && visibleCount < qs.length;
  const canLoadMore = Boolean(examSession.hasMore) && (!showingAll || visibleCount >= qs.length);
  const title = examName && !examName.includes('::') ? displayPaperName(examName) : '';

  const showMore = async () => {
    if (canShowMore) {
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
  };

  return (
    <div className="rs rs-review-page">
      <button type="button" className="rs-back" onClick={() => setView('results')}>
        <ArrowLeft size={16} aria-hidden="true" />
        Back to results
      </button>

      <header className="rs-review-head ph-rise">
        <div>
          <h1>Answer review</h1>
          {title && <p>{title}{examSession.year ? ` · ${examSession.year}` : ''}</p>}
        </div>
        <div className="rs-filters" role="tablist" aria-label="Show">
          {filters.map(({ key, label, count }) => (
            <button
              type="button"
              role="tab"
              key={key}
              aria-selected={filter === key}
              data-kind={key}
              className="rs-filter"
              onClick={() => setFilter(key)}
            >
              {label} <b>{count}</b>
            </button>
          ))}
        </div>
      </header>

      <ResultsQuestionReview
        questions={showingAll ? visibleQs : qs}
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
        filter={filter}
      />

      {(canShowMore || canLoadMore) && (
        <div className="rs-more">
          <button type="button" className="rs-more-btn" onClick={showMore} disabled={loadingMoreResults}>
            {loadingMoreResults ? <Spinner size={14} /> : <Download size={15} aria-hidden="true" />}
            {canShowMore ? 'Show next 20 questions' : 'Load next 20 questions'}
          </button>
          {!showingAll && <small>Filters cover the questions loaded so far.</small>}
        </div>
      )}
    </div>
  );
}
