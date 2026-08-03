import React, { useState } from 'react';
import {
  RotateCcw, ArrowLeft, ArrowRight,
} from 'lucide-react';
import { motion } from 'motion/react';
import { C } from '../lib/tokens';
import {
  isAcceptedAnswer,
  isDeletedQuestion,
} from '../lib/questionAnswers';
import { type ExamSession, type View } from '../types';
import { ResultsBreakdown } from './results/ResultsBreakdown';
import { ResultsScoreHero } from './results/ResultsScoreHero';
import { type SubjectRow } from './results/resultsTypes';

interface ResultsViewProps {
  examSession: ExamSession;
  examTimer: number;
  startMockExam: (examName: string, year: number) => void;
  setExamSession: (s: ExamSession | null) => void;
  setView: (v: View) => void;
}

export function ResultsView({ examSession, examTimer, startMockExam, setExamSession, setView }: ResultsViewProps) {
  const { questions: qs, answers, examName, year, duration } = examSession;
  const [expandedSubjects, setExpandedSubjects] = useState<Set<string>>(new Set());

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

      {/* ── Question review lives on its own page — nothing below loads or
          renders every question up front on this summary screen. ────────── */}
      <button
        type="button"
        onClick={() => setView('results-review')}
        style={{
          display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
          width: '100%', padding: '14px 18px', marginTop: 18,
          background: C.surface, border: `1px solid ${C.border}`, borderRadius: 12,
          fontSize: 14, fontWeight: 700, color: '#2563eb', fontFamily: 'inherit', cursor: 'pointer',
        }}
      >
        View Full Question Review
        <ArrowRight style={{ width: 15, height: 15 }} />
      </button>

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
