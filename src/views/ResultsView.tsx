import React, { useState, useEffect, useRef } from 'react';
import {
  RotateCcw, ArrowLeft, Loader2,
} from 'lucide-react';
import { motion } from 'motion/react';
import { C } from '../lib/tokens';
import {
  isAcceptedAnswer,
  isDeletedQuestion,
} from '../lib/questionAnswers';
import { API_BASE } from '../lib/api';
import {
  BLOCKED_EXPLANATION,
  UNAVAILABLE_EXPLANATION,
  DELETED_QUESTION_NOTE,
  MULTIPLE_ANSWERS_NOTE,
} from './practice/practiceUtils';
import { useAuth } from '../contexts/AuthContext';
import { type ExamSession, type View } from '../types';
import { ResultsBreakdown } from './results/ResultsBreakdown';
import { ResultsQuestionReview } from './results/ResultsQuestionReview';
import { ResultsScoreHero } from './results/ResultsScoreHero';
import { type SubjectRow } from './results/resultsTypes';

interface ResultsViewProps {
  examSession: ExamSession;
  examTimer: number;
  startMockExam: (examName: string, year: number) => void;
  setExamSession: (s: ExamSession | null) => void;
  loadMoreResults: () => Promise<void>;
  setView: (v: View) => void;
}

export function ResultsView({ examSession, examTimer, startMockExam, setExamSession, loadMoreResults, setView }: ResultsViewProps) {
  const { questions: qs, answers, examName, year, duration } = examSession;
  const { getApiToken } = useAuth();
  const [expandedSubjects, setExpandedSubjects] = useState<Set<string>>(new Set());
  const [explanations, setExplanations] = useState<Record<string, string>>({});
  const [loadingExp, setLoadingExp] = useState<Set<string>>(new Set());
  const [visibleCount, setVisibleCount] = useState(20);
  const [loadingMoreResults, setLoadingMoreResults] = useState(false);

  useEffect(() => {
    setVisibleCount((prev) => Math.min(Math.max(prev, 20), qs.length || 20));
  }, [qs.length, examName, year]);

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

  // Hydrate only already-generated explanations on mount.
  // Missing explanations stay lazy so a results screen never fans out paid AI
  // calls for every question in the background.
  const prefetchKeyRef = useRef('');
  useEffect(() => {
    const prefetchKey = `${examName}:${year}:${qs.length}`;
    if (prefetchKeyRef.current === prefetchKey) return;
    prefetchKeyRef.current = prefetchKey;
    const work = qs
      .filter(q => q.id && (!q.explanation || q.explanation.length <= 5))
      .map(q => q.id!);
    if (!work.length) return;
    void (async () => {
      const token = await getApiToken();
      let cached: Record<string, string> = {};
      try {
        cached = await fetchBatchExplanations(work, token);
        if (Object.keys(cached).length) {
          setExplanations(prev => ({ ...prev, ...cached }));
        }
      } catch {
        // Missing explanations are loaded only when the user opens one.
        return;
      }
    })();
  }, [getApiToken, qs]);

  // ── Core stats ──────────────────────────────────────────────────────────────
  const deletedQuestionCount = qs.filter((question) => isDeletedQuestion(question)).length;
  const totalQuestions = Math.max((examSession.totalCount || qs.length) - deletedQuestionCount, 0);
  const correct = qs.reduce((count, question, index) => {
    if (isDeletedQuestion(question) || !answers[index]) return count;
    return count + (isAcceptedAnswer(question, answers[index]) ? 1 : 0);
  }, 0);
  const attempted = qs.reduce((count, question, index) => {
    if (isDeletedQuestion(question) || !answers[index]) return count;
    return count + 1;
  }, 0);
  const wrong = attempted - correct;
  const skipped = Math.max(totalQuestions - attempted, 0);
  const accuracy = attempted > 0 ? Math.round((correct / attempted) * 100) : 0;
  const timeTaken = duration - examTimer;
  const scorePct = totalQuestions > 0 ? Math.round((correct / totalQuestions) * 100) : 0;
  const visibleQs = qs.slice(0, visibleCount);

  // ── Build subject → topic breakdown ─────────────────────────────────────────
  const subjectMap: Record<string, SubjectRow> = {};
  qs.forEach((q, i) => {
    if (isDeletedQuestion(q)) return;
    const isCorrect = !!answers[i] && isAcceptedAnswer(q, answers[i]);
    const isAttempted = !!answers[i];
    const sub = q.subject || 'Untagged';
    const top = q.topic || 'General';

    if (!subjectMap[sub]) subjectMap[sub] = { subject: sub, total: 0, correct: 0, wrong: 0, skipped: 0, topics: [] };
    const s = subjectMap[sub];
    s.total++;
    if (isCorrect) s.correct++; else if (isAttempted) s.wrong++; else s.skipped++;

    let t = s.topics.find(x => x.topic === top);
    if (!t) { t = { topic: top, total: 0, correct: 0, wrong: 0, skipped: 0 }; s.topics.push(t); }
    t.total++;
    if (isCorrect) t.correct++; else if (isAttempted) t.wrong++; else t.skipped++;
  });

  const sortedSubjects = Object.values(subjectMap).sort((a, b) => b.total - a.total);

  // ── Lazy explanation loader ──────────────────────────────────────────────────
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
        const source = (d.source || '').toString();
        const expl = (d.explanation || '').trim();
        setExplanations(prev => ({
          ...prev,
          [qId]:
            source === 'blocked-unverified-answer'
              ? BLOCKED_EXPLANATION
              : source === 'deleted-question'
              ? DELETED_QUESTION_NOTE
              : source === 'multiple-correct-answers'
              ? MULTIPLE_ANSWERS_NOTE
              : source === 'hidden-contradiction'
              ? UNAVAILABLE_EXPLANATION
              : expl || UNAVAILABLE_EXPLANATION,
        }));
      } else {
        setExplanations(prev => ({ ...prev, [qId]: 'failed' }));
      }
    } catch {
      setExplanations(prev => ({ ...prev, [qId]: 'failed' }));
    } finally {
      setLoadingExp(prev => { const n = new Set(prev); n.delete(qId); return n; });
    }
  };

  const toggleSubject = (sub: string) => {
    setExpandedSubjects(prev => {
      const n = new Set(prev);
      n.has(sub) ? n.delete(sub) : n.add(sub);
      return n;
    });
  };

  return (
    <div className="results-shell" style={{ maxWidth: 900, margin: '0 auto', paddingBottom: 60 }}>

      {/* ── Back to exam paper ─────────────────────────────────────────────── */}
      <button
        type="button"
        onClick={() => { setExamSession(null); setView('exam-detail'); }}
        className="results-back-button"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 8,
          padding: '8px 14px',
          marginBottom: 14,
          background: 'transparent',
          border: `1px solid ${C.border}`,
          borderRadius: 10,
          color: C.textSec,
          fontSize: 13,
          fontWeight: 650,
          fontFamily: 'inherit',
          cursor: 'pointer',
        }}
      >
        <ArrowLeft style={{ width: 14, height: 14 }} />
        Back to {examName}
      </button>

      {/* ── Time's up banner ────────────────────────────────────────────────── */}
      {examTimer === 0 && (
        <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }}
          style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '11px 16px', borderRadius: 10, marginBottom: 12,
            background: 'var(--warn-soft)', border: '1px solid rgba(212,138,23,0.25)', color: 'var(--warn)' }}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
            <circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>
          </svg>
          <span style={{ fontSize: 13, fontWeight: 600 }}>Time's up — exam auto-submitted</span>
        </motion.div>
      )}

      <ResultsScoreHero
        correct={correct}
        wrong={wrong}
        skipped={skipped}
        accuracy={accuracy}
        totalQuestions={totalQuestions}
        scorePct={scorePct}
        timeTaken={timeTaken}
        examName={examName}
        year={year}
      />

      <ResultsBreakdown
        subjects={sortedSubjects}
        expandedSubjects={expandedSubjects}
        onToggleSubject={toggleSubject}
      />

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
              padding: '10px 18px',
              background: C.surface,
              border: `1px solid ${C.border}`,
              borderRadius: 10,
              fontSize: 13,
              fontWeight: 600,
              color: C.text,
              cursor: loadingMoreResults ? 'default' : 'pointer',
              opacity: loadingMoreResults ? 0.7 : 1,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
            }}
          >
            {loadingMoreResults ? <Loader2 style={{ width: 14, height: 14, animation: 'spin 1s linear infinite' }} /> : null}
            {visibleCount < qs.length ? 'Show Next 20 Questions' : 'Load Next 20 Questions'}
          </button>
        </div>
      )}

      {/* ── Actions ─────────────────────────────────────────────────────────── */}
      <div className="results-actions" style={{ display: 'flex', gap: 10, justifyContent: 'center', marginTop: 24 }}>
        <button onClick={() => { setExamSession(null); startMockExam(examSession.examName, examSession.year); }}
          style={{ padding: '10px 22px', background: C.surface, border: `1px solid ${C.border}`, borderRadius: 10, fontSize: 13, fontWeight: 600, color: C.textSec, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 8 }}>
          <RotateCcw style={{ width: 14, height: 14 }} /> Retry
        </button>
        <button onClick={() => { setExamSession(null); setView('exam-detail'); }}
          style={{ padding: '10px 22px', background: '#2563eb', border: 'none', borderRadius: 10, fontSize: 13, fontWeight: 700, color: 'white', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 8 }}>
          <ArrowLeft style={{ width: 14, height: 14 }} /> Back to Exam
        </button>
      </div>
    </div>
  );
}
