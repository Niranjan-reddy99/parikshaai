import { useEffect, useRef, useState } from 'react';
import { Confetti } from '../../components/ui/Confetti';
import { markCelebratedToday } from '../../lib/useDailyOpenCelebration';
import { ArrowRight, Flame, RotateCcw, Home, Target } from 'lucide-react';
import { type Question } from '../../types';
import { phCapture } from '../../lib/posthog';
import { completeDailyTen } from '../../lib/daily';
import { getPracticeSessionStats, getSubjectResults } from './practiceUtils';
import './practice-summary.css';

export type PracticeSessionKind = 'standard' | 'quick-test' | 'daily';

interface PracticeSessionSummaryProps {
  kind: PracticeSessionKind;
  questions: Pick<Question, 'subject'>[];
  sessionAnswers: (null | { selected: string; correct: boolean; ignored?: boolean })[];
  streak: number;
  onPracticeMore?: () => void;
  onReview: () => void;
  onDone: () => void;
  doneLabel: string;
}

function headline(accuracy: number, kind: PracticeSessionKind) {
  if (kind === 'daily') {
    if (accuracy >= 80) return "Today's 10 done, and done well.";
    if (accuracy >= 50) return "Today's 10 done. Nice and steady.";
    return "Today's 10 done. These mistakes come back for revision.";
  }
  if (accuracy >= 80) return kind === 'quick-test' ? 'Strong start. You already know a lot.' : 'Excellent session.';
  if (accuracy >= 50) return kind === 'quick-test' ? 'A solid base to build on.' : 'Good work. Keep going.';
  return kind === 'quick-test'
    ? 'Now you know exactly where to start.'
    : 'Tough set. These are the gaps worth closing.';
}

export function PracticeSessionSummary({
  kind,
  questions,
  sessionAnswers,
  streak,
  onPracticeMore,
  onReview,
  onDone,
  doneLabel,
}: PracticeSessionSummaryProps) {
  const stats = getPracticeSessionStats(sessionAnswers);
  const subjects = getSubjectResults(questions, sessionAnswers);
  const weakest = subjects.find((s) => s.accuracy < 100) ?? null;
  const headingRef = useRef<HTMLHeadingElement>(null);
  // Finishing the first quick test or today's 10 is an achievement whatever the
  // score; other sessions earn it with 80% or more.
  const [celebrate, setCelebrate] = useState(
    kind === 'quick-test' || kind === 'daily' || (stats.answered >= 5 && stats.accuracy >= 80),
  );
  // For Daily 10 the server's streak is the one that counts (same on every device).
  const [serverStreak, setServerStreak] = useState<number | null>(null);
  const shownStreak = serverStreak ?? streak;

  useEffect(() => {
    if (kind !== 'daily') return;
    let cancelled = false;
    completeDailyTen()
      .then((result) => { if (!cancelled) setServerStreak(result.streak); })
      .catch(() => { /* keep the local streak if the server is unreachable */ });
    return () => { cancelled = true; };
  }, [kind]);

  // Move focus to the result so keyboard and screen-reader users land on it, and
  // record the completion once so first-session activation can be measured.
  useEffect(() => {
    headingRef.current?.focus();
    if (celebrate) markCelebratedToday();
    phCapture('practice_session_completed', {
      kind,
      answered: stats.answered,
      correct: stats.correct,
      accuracy: stats.accuracy,
      weakest_subject: weakest?.subject ?? null,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <section className="practice-summary" aria-labelledby="practice-summary-title">
      {celebrate && <Confetti onDone={() => setCelebrate(false)} />}
      <div className="practice-summary-card">
        <p className="practice-summary-eyebrow">
          {kind === 'quick-test' ? 'Your starting point' : kind === 'daily' ? "Today's 10 complete" : 'Session complete'}
        </p>

        <div className="practice-summary-score">
          <div
            className="practice-summary-ring"
            style={{ ['--pct' as string]: `${stats.accuracy}` }}
            role="img"
            aria-label={`${stats.accuracy} percent correct`}
          >
            <span>{stats.accuracy}%</span>
          </div>
          <div>
            <h2 id="practice-summary-title" ref={headingRef} tabIndex={-1}>
              {headline(stats.accuracy, kind)}
            </h2>
            <p className="practice-summary-count">
              <strong>{stats.correct}</strong> of {stats.answered} correct
            </p>
          </div>
        </div>

        {subjects.length > 0 && (
          <div className="practice-summary-subjects">
            <h3>By subject</h3>
            <ul>
              {subjects.slice(0, 6).map((s) => (
                <li key={s.subject}>
                  <div className="practice-summary-subject-row">
                    <span>{s.subject}</span>
                    <span className="practice-summary-subject-score">{s.correct}/{s.total}</span>
                  </div>
                  <div className="practice-summary-bar" aria-hidden="true">
                    <div
                      className={`practice-summary-bar-fill${s.accuracy < 50 ? ' is-weak' : s.accuracy < 80 ? ' is-mid' : ''}`}
                      style={{ width: `${Math.max(s.accuracy, 4)}%` }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}

        {weakest && (
          <div className="practice-summary-focus">
            <Target size={18} aria-hidden="true" />
            <p>
              <strong>Focus next: {weakest.subject}.</strong>{' '}
              {weakest.correct} of {weakest.total} right here, so this is where extra practice pays off most.
            </p>
          </div>
        )}

        <div className="practice-summary-streak">
          <Flame size={18} aria-hidden="true" />
          <p>
            {shownStreak > 1
              ? <><strong>{shownStreak}-day streak.</strong> Come back tomorrow to keep it going.</>
              : <><strong>Your streak starts today.</strong> A few questions each day adds up fast.</>}
          </p>
        </div>

        <div className="practice-summary-actions">
          {onPracticeMore && (
            <button type="button" className="practice-summary-primary" onClick={onPracticeMore}>
              Practise 20 more questions <ArrowRight size={18} aria-hidden="true" />
            </button>
          )}
          <button type="button" className="practice-summary-secondary" onClick={onReview}>
            <RotateCcw size={16} aria-hidden="true" /> Review my answers
          </button>
          <button type="button" className="practice-summary-tertiary" onClick={onDone}>
            <Home size={16} aria-hidden="true" /> {doneLabel}
          </button>
        </div>
      </div>
    </section>
  );
}
