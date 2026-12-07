import { useEffect, useState } from 'react';
import { askForReview } from '../lib/reviews';
import { ArrowLeft, ChevronRight, Clock3, ListChecks } from 'lucide-react';
import { displayPaperName } from '../components/papers/paperUtils';
import {
  isAcceptedAnswer,
  isDeletedQuestion,
} from '../lib/questionAnswers';
import { type ExamSession, type View } from '../types';
import { ResultsBreakdown } from './results/ResultsBreakdown';
import { ResultsScoreHero } from './results/ResultsScoreHero';
import { type SubjectRow } from './results/resultsTypes';
import { Confetti } from '../components/ui/Confetti';
import '../styles/play/results.css';

interface ResultsViewProps {
  examSession: ExamSession;
  examTimer: number;
  setExamSession: (s: ExamSession | null) => void;
  setView: (v: View) => void;
}

// Module-scoped, not state: ResultsView remounts every time you navigate back
// to it (e.g. from the question-review page), and re-bursting confetti on
// every one of those visits for the same finished exam would get old fast.
// Keyed off `startTime`, which is unique per attempt, so a genuinely new
// exam submission still celebrates.
let lastCelebratedExamStartTime: number | null = null;

export function ResultsView({ examSession, examTimer, setExamSession, setView }: ResultsViewProps) {
  const { questions: qs, answers, examName, year, duration } = examSession;
  const [expandedSubjects, setExpandedSubjects] = useState<Set<string>>(new Set());
  const [celebrate, setCelebrate] = useState(() => {
    if (examSession.startTime !== lastCelebratedExamStartTime) {
      lastCelebratedExamStartTime = examSession.startTime;
      return true;
    }
    return false;
  });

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

  // A finished mock with a decent score is a good moment to ask for a real review.
  useEffect(() => {
    if (!celebrate || attempted < 10) return;
    if (accuracy >= 70) askForReview('good_score');
    else if (accuracy >= 50) askForReview('mock_done');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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

  // The weakest subject worth naming: at least two questions and under 60%.
  const focusSubject = sortedSubjects.length > 1
    ? [...sortedSubjects]
        .filter(row => row.total >= 2 && row.correct / row.total < 0.6)
        .sort((a, b) => a.correct / a.total - b.correct / b.total)[0]?.subject ?? null
    : null;
  const backLabel = examName && !examName.includes('::') ? displayPaperName(examName) : 'paper';

  const toggleSubject = (sub: string) => {
    setExpandedSubjects(prev => {
      const n = new Set(prev);
      if (n.has(sub)) n.delete(sub); else n.add(sub);
      return n;
    });
  };

  return (
    <div className="rs">
      {celebrate && scorePct >= 55 && <Confetti durationMs={2600} particleCount={90} onDone={() => setCelebrate(false)} />}

      <button
        type="button"
        className="rs-back"
        onClick={() => { setExamSession(null); setView('exam-detail'); }}
      >
        <ArrowLeft size={16} aria-hidden="true" />
        Back to {backLabel}
      </button>

      {examTimer === 0 && (
        <p className="rs-timeup" role="status">
          <Clock3 size={16} aria-hidden="true" />
          <span>Time's up — exam auto-submitted</span>
        </p>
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
        focusSubject={focusSubject}
      />

      <div className="rs-grid">
        <ResultsBreakdown
          subjects={sortedSubjects}
          expandedSubjects={expandedSubjects}
          onToggleSubject={toggleSubject}
        />

        {/* The question review is its own page, so this summary never loads
            or renders every question up front. */}
        <button type="button" className="rs-review-cta ph-rise" onClick={() => setView('results-review')}>
          <span className="rs-review-icon" aria-hidden="true"><ListChecks size={22} /></span>
          <span className="rs-review-copy">
            <b>View full question review</b>
            <small>Every question with your answer, the right answer and an explanation.</small>
          </span>
          <ChevronRight size={20} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
