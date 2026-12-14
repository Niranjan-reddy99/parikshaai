import { useEffect, useRef, useState } from 'react';
import { askForReview } from '../../lib/reviews';
import { Confetti } from '../../components/ui/Confetti';
import { markCelebratedToday } from '../../lib/useDailyOpenCelebration';
import { ArrowRight, Check, Flame, Lock, RotateCcw, Home, Target } from 'lucide-react';
import { type FreeTopicSample, type Question } from '../../types';
import { phCapture } from '../../lib/posthog';
import { completeDailyTen, saveDailyInsight, type DailyInsight, type SubjectResult } from '../../lib/daily';
import { PREMIUM_PLANS } from '../../lib/pricing';
import { freeDayEndLabel } from '../../lib/freeDay';
import { FreeDayOffer } from '../../components/premium/FreeDayOffer';
import { getPracticeSessionStats, getSubjectResults } from './practiceUtils';
import { ReminderPrompt } from './ReminderPrompt';
import './practice-summary.css';

/**
 * 'daily' is Today's 10; 'quick-test' is a new student's first set, which is also
 * that day's Today's 10. Both end with the weak-subject result and next step.
 */
export type PracticeSessionKind = 'standard' | 'quick-test' | 'daily';

interface PracticeSessionSummaryProps {
  kind: PracticeSessionKind;
  questions: Pick<Question, 'subject'>[];
  sessionAnswers: (null | { selected: string; correct: boolean; ignored?: boolean })[];
  streak: number;
  /** The exam board of this set, shown before the server's result arrives. */
  commission?: string | null;
  userId?: string;
  isPremium?: boolean;
  /** Opens the upgrade screen (free students). */
  onUpgrade?: (subject: string | null) => void;
  /** Starts a practice set in one subject of the same exam (premium students). */
  onPracticeSubject?: (subject: string) => void;
  /** Starts another set from the same exam (ordinary sessions only). */
  onPracticeMore?: () => void;
  /** Set when a free student just finished the free questions of a topic. */
  freeSample?: FreeTopicSample | null;
  onReview: () => void;
  onDone: () => void;
  doneLabel: string;
}

function headline(accuracy: number, kind: PracticeSessionKind) {
  if (kind === 'daily') {
    if (accuracy >= 80) return "Today's 10 done, and done well.";
    if (accuracy >= 50) return "Today's 10 done. Nice and steady.";
    return "Today's 10 done. Now you know what to fix.";
  }
  if (accuracy >= 80) return kind === 'quick-test' ? 'Strong start. You already know a lot.' : 'Excellent session.';
  if (accuracy >= 50) return kind === 'quick-test' ? 'A solid base to build on.' : 'Good work. Keep going.';
  return kind === 'quick-test'
    ? 'Now you know exactly where to start.'
    : 'Tough set. These are the gaps worth closing.';
}

function weakCopy(weak: SubjectResult, insight: DailyInsight | null) {
  const basis = insight?.basis === 'history'
    ? `across the ${weak.total} ${weak.subject} questions you've answered`
    : `in today's set`;
  return `${weak.correct} of ${weak.total} right (${weak.accuracy}%) ${basis}.`;
}

export function PracticeSessionSummary({
  kind,
  questions,
  sessionAnswers,
  streak,
  commission: sessionCommission = null,
  userId = '',
  isPremium = false,
  onUpgrade,
  onPracticeSubject,
  onPracticeMore,
  freeSample = null,
  onReview,
  onDone,
  doneLabel,
}: PracticeSessionSummaryProps) {
  const isDailySet = kind === 'daily' || kind === 'quick-test';
  const stats = getPracticeSessionStats(sessionAnswers);
  const localSubjects = getSubjectResults(questions, sessionAnswers);
  const headingRef = useRef<HTMLHeadingElement>(null);
  // Finishing the first quick test or today's 10 is an achievement whatever the
  // score; other sessions earn it with 80% or more.
  const [celebrate, setCelebrate] = useState(
    isDailySet || (stats.answered >= 5 && stats.accuracy >= 80),
  );
  // For the daily set the server's streak and subject results are the ones that
  // count: they cover the whole day's set on every device, not just this sitting.
  const [serverStreak, setServerStreak] = useState<number | null>(null);
  const [insight, setInsight] = useState<DailyInsight | null>(null);
  // Set when the student turns on the free Premium day from this screen.
  const [freeDayUntil, setFreeDayUntil] = useState<string | null>(null);
  const shownStreak = serverStreak ?? streak;

  const subjects = insight?.subjects.length ? insight.subjects : localSubjects;
  const weakest = insight?.weakest ?? localSubjects.find((s) => s.accuracy < 100) ?? localSubjects[0] ?? null;
  const commission = insight?.commission || sessionCommission || '';
  const bankCount = insight?.weakest_bank_count ?? 0;
  const showUpsell = isDailySet && !isPremium && Boolean(onUpgrade);
  // A free student who used up a topic's free questions: offer the rest of that topic.
  const topicUpsell = !isDailySet && !isPremium && Boolean(onUpgrade) && freeSample !== null && freeSample.lockedCount > 0
    ? freeSample
    : null;
  const plan = PREMIUM_PLANS.yearly;

  useEffect(() => {
    if (!isDailySet) return;
    let cancelled = false;
    completeDailyTen()
      .then((result) => {
        if (cancelled) return;
        setServerStreak(result.streak);
        if (result.insight) {
          setInsight(result.insight);
          saveDailyInsight(userId, result.insight);
        }
      })
      .catch(() => { /* keep the local results if the server is unreachable */ });
    return () => { cancelled = true; };
  }, [isDailySet, userId]);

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
      is_premium: isPremium,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A 3+ day streak or a strong session is a good moment to ask for a real review.
  const reviewAsked = useRef(false);
  useEffect(() => {
    if (reviewAsked.current) return;
    if (isDailySet && serverStreak !== null && serverStreak >= 3) {
      reviewAsked.current = true;
      askForReview('streak');
    } else if (!isDailySet && stats.answered >= 10 && stats.accuracy >= 70) {
      reviewAsked.current = true;
      askForReview('good_score');
    }
  }, [isDailySet, serverStreak, stats.answered, stats.accuracy]);

  // One "shown" event per results screen, once the weak subject is known, so the
  // upgrade funnel (shown → clicked → paid) can be measured.
  const upsellLogged = useRef(false);
  useEffect(() => {
    if (!showUpsell || upsellLogged.current || !insight) return;
    upsellLogged.current = true;
    phCapture('daily_upsell_shown', { kind, commission, weakest_subject: weakest?.subject ?? null });
  }, [showUpsell, insight, kind, commission, weakest]);

  const upgrade = () => {
    phCapture('daily_upsell_clicked', { kind, commission, weakest_subject: weakest?.subject ?? null });
    onUpgrade?.(weakest?.subject ?? null);
  };

  const topicLogged = useRef(false);
  useEffect(() => {
    if (!topicUpsell || topicLogged.current) return;
    topicLogged.current = true;
    phCapture('free_topic_upsell_shown', {
      subject: topicUpsell.subject, topic: topicUpsell.topic,
      locked: topicUpsell.lockedCount, answered: stats.answered, accuracy: stats.accuracy,
    });
  }, [topicUpsell, stats.answered, stats.accuracy]);

  const upgradeTopic = () => {
    if (!topicUpsell) return;
    phCapture('free_topic_upsell_clicked', { subject: topicUpsell.subject, topic: topicUpsell.topic, locked: topicUpsell.lockedCount });
    onUpgrade?.(topicUpsell.subject);
  };

  const practiseWeak = () => {
    if (!weakest) return;
    phCapture('weak_subject_practice_started', { commission, subject: weakest.subject });
    onPracticeSubject?.(weakest.subject);
  };

  const subjectsTitle = isDailySet
    ? insight?.basis === 'history'
      ? `Your accuracy so far${commission ? ` in ${commission}` : ''}`
      : "Today's result by subject"
    : 'By subject';

  return (
    <section className="practice-summary" aria-labelledby="practice-summary-title">
      {celebrate && <Confetti onDone={() => setCelebrate(false)} />}
      <div className="practice-summary-card">
        <p className="practice-summary-eyebrow">
          {kind === 'quick-test' ? 'Your starting point' : kind === 'daily' ? "Today's 10 complete" : topicUpsell ? 'Free questions done' : 'Session complete'}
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

        {weakest && (
          <div className="practice-summary-weak" role="note">
            <div className="practice-summary-weak-head">
              <Target size={18} aria-hidden="true" />
              <span>{weakest.accuracy >= 80 ? 'Your lowest subject' : 'Your weak area'}</span>
            </div>
            <p className="practice-summary-weak-subject">{weakest.subject}</p>
            <p className="practice-summary-weak-detail">
              {weakCopy(weakest, insight)}{' '}
              {bankCount > 0
                ? <>{commission} has asked <strong>{bankCount.toLocaleString('en-IN')} {weakest.subject} questions</strong> in past papers. Practising them is the fastest way to lift this score.</>
                : <>Previous-year questions in {weakest.subject} are the fastest way to lift this score.</>}
            </p>
          </div>
        )}

        {subjects.length > 0 && (
          <div className="practice-summary-subjects">
            <h3>{subjectsTitle}</h3>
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

        {showUpsell && (
          <div className="practice-summary-upsell">
            <p className="practice-summary-upsell-title">
              <Lock size={16} aria-hidden="true" />
              Unlock every {commission || 'exam'} paper
            </p>
            <ul>
              <li><Check size={15} aria-hidden="true" />
                {bankCount > 0 && weakest
                  ? `All ${bankCount.toLocaleString('en-IN')} ${weakest.subject} questions, plus every other subject`
                  : 'Every previous-year question, subject by subject'}
              </li>
              <li><Check size={15} aria-hidden="true" />Every paper in Practice Mode and timed Exam Mode</li>
              <li><Check size={15} aria-hidden="true" />Your mistakes tracked across all papers</li>
            </ul>
            <p className="practice-summary-upsell-price">
              <strong>{plan.price}</strong> for 12 months · you pay once
            </p>
            <FreeDayOffer surface="summary" onStarted={setFreeDayUntil} />
          </div>
        )}

        {topicUpsell && (
          <div className="practice-summary-upsell">
            <p className="practice-summary-upsell-title">
              <Lock size={16} aria-hidden="true" />
              {topicUpsell.lockedCount.toLocaleString('en-IN')} more {topicUpsell.topic} questions are waiting
            </p>
            <ul>
              <li><Check size={15} aria-hidden="true" />All {topicUpsell.topicTotal.toLocaleString('en-IN')} {topicUpsell.topic} questions from past papers, with explanations</li>
              <li><Check size={15} aria-hidden="true" />Every other topic and every full paper</li>
              <li><Check size={15} aria-hidden="true" />Timed exam mode and your mistakes tracked</li>
            </ul>
            <p className="practice-summary-upsell-price">
              <strong>{plan.price}</strong> for 12 months · you pay once
            </p>
            <FreeDayOffer surface="summary" onStarted={setFreeDayUntil} />
          </div>
        )}

        {freeDayUntil && !showUpsell && !topicUpsell && (
          <div className="practice-summary-freeday" role="status">
            <Check size={18} aria-hidden="true" />
            <p><strong>Your free Premium day has started.</strong> Every paper is open until {freeDayEndLabel(freeDayUntil)}.</p>
          </div>
        )}

        <div className="practice-summary-streak">
          <Flame size={18} aria-hidden="true" />
          <p>
            {shownStreak > 1
              ? <><strong>{shownStreak}-day streak.</strong> A new set of 10 is ready tomorrow.</>
              : <><strong>Your streak starts today.</strong> A new set of 10 is ready tomorrow.</>}
          </p>
        </div>

        {isDailySet && userId && <ReminderPrompt commission={commission || null} />}

        <div className="practice-summary-actions">
          {topicUpsell ? (
            <button type="button" className="practice-summary-primary" onClick={upgradeTopic}>
              Unlock all {topicUpsell.topic} questions <ArrowRight size={18} aria-hidden="true" />
            </button>
          ) : showUpsell ? (
            <button type="button" className="practice-summary-primary" onClick={upgrade}>
              {commission ? `Unlock all ${commission} papers` : 'Unlock all papers'} <ArrowRight size={18} aria-hidden="true" />
            </button>
          ) : isDailySet && weakest && onPracticeSubject ? (
            <button type="button" className="practice-summary-primary" onClick={practiseWeak}>
              Practise 20 {weakest.subject} questions <ArrowRight size={18} aria-hidden="true" />
            </button>
          ) : !isDailySet && onPracticeMore ? (
            <button type="button" className="practice-summary-primary" onClick={onPracticeMore}>
              Practise 20 more questions <ArrowRight size={18} aria-hidden="true" />
            </button>
          ) : null}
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
