import React from 'react';
import { CheckCircle2, Download, Target, X, XCircle, Zap } from 'lucide-react';
import { getPracticeSessionStats } from './practiceUtils';
import '../../styles/play/practice-chrome.css';

interface PracticeSessionSidebarProps {
  practiceIndex: number;
  practiceQueueLength: number;
  totalQuestionCount: number;
  sessionAnswers: (null | { selected: string; correct: boolean })[];
  activeQuestionRef: React.RefObject<HTMLButtonElement | null>;
  jumpToPracticeQuestion: (index: number) => void;
  hasMoreQuestions?: boolean;
  loadingMoreQuestions?: boolean;
  onLoadMore?: () => void;
  /** Explicit, discoverable way to dismiss the panel — outside-tap still works
   * via the backdrop, but shouldn't be the only way out. */
  onClose?: () => void;
}

type CellState = 'current' | 'correct' | 'wrong' | 'open' | 'unloaded';

export function PracticeSessionSidebar({
  practiceIndex,
  practiceQueueLength,
  totalQuestionCount,
  sessionAnswers,
  activeQuestionRef,
  jumpToPracticeQuestion,
  hasMoreQuestions,
  loadingMoreQuestions,
  onLoadMore,
  onClose,
}: PracticeSessionSidebarProps) {
  const stats = getPracticeSessionStats(sessionAnswers);
  const totalCells = Math.max(totalQuestionCount, practiceQueueLength);
  const showMoreBanner = Boolean(hasMoreQuestions) && totalCells > practiceQueueLength;
  const showPlusSuffix = Boolean(hasMoreQuestions) && totalQuestionCount <= practiceQueueLength;
  const answeredCount = sessionAnswers.filter(Boolean).length;

  const statCards = [
    { label: 'Correct', value: String(stats.correct), Icon: CheckCircle2, tone: 'green' },
    { label: 'Wrong', value: String(stats.incorrect), Icon: XCircle, tone: 'coral' },
    { label: 'Accuracy', value: stats.answered > 0 ? `${stats.accuracy}%` : '—', Icon: Target, tone: 'sky' },
    { label: 'XP earned', value: `+${stats.xpEarned}`, Icon: Zap, tone: 'amber' },
  ];

  return (
    <div className="pq-nav">
      <div className="pq-nav-head">
        <div>
          <h2>Questions</h2>
          <p>
            {answeredCount} answered · on {practiceIndex + 1} of {totalCells}{showPlusSuffix ? '+' : ''}
          </p>
        </div>
        {onClose && (
          <button type="button" className="pq-nav-close" onClick={onClose} aria-label="Close question list">
            <X size={16} />
          </button>
        )}
      </div>

      <div className="pq-nav-scroll">
        {showMoreBanner && (
          <div className="pq-nav-more">
            <p>{practiceQueueLength} of {totalCells} questions ready. Grey boxes are still available to load.</p>
            {onLoadMore && (
              <button type="button" onClick={onLoadMore} disabled={loadingMoreQuestions}>
                <Download size={14} aria-hidden="true" />
                {loadingMoreQuestions
                  ? 'Loading questions…'
                  : `Load next questions (${practiceQueueLength + 1}–${Math.min(practiceQueueLength + 20, totalCells)})`}
              </button>
            )}
          </div>
        )}

        <div className="pq-nav-grid">
          {Array.from({ length: totalCells }).map((_, index) => {
            const isLoaded = index < practiceQueueLength;
            const answer = sessionAnswers[index];
            const isCurrent = index === practiceIndex;
            const state: CellState = !isLoaded
              ? 'unloaded'
              : isCurrent
                ? 'current'
                : answer?.correct
                  ? 'correct'
                  : answer
                    ? 'wrong'
                    : 'open';
            // the current question still shows how it was answered
            const ring = isCurrent && answer ? (answer.correct ? 'correct' : 'wrong') : undefined;

            return (
              <button
                type="button"
                key={index}
                ref={isCurrent ? activeQuestionRef : undefined}
                className="pq-cell"
                data-state={state}
                data-ring={ring}
                aria-current={isCurrent ? 'step' : undefined}
                title={!isLoaded ? `Q${index + 1} — tap to load` : undefined}
                disabled={!isLoaded && (loadingMoreQuestions || !onLoadMore)}
                onClick={() => {
                  if (isLoaded) jumpToPracticeQuestion(index);
                  else if (!loadingMoreQuestions && onLoadMore) onLoadMore();
                }}
              >
                {index + 1}
              </button>
            );
          })}
        </div>

        <ul className="pq-nav-legend" aria-label="Colour key">
          <li><i data-state="correct" /> Correct</li>
          <li><i data-state="wrong" /> Wrong</li>
          <li><i data-state="open" /> Not answered</li>
          {showMoreBanner && <li><i data-state="unloaded" /> Not loaded</li>}
        </ul>

        <h3 className="pq-nav-sub">This session</h3>
        <div className="pq-nav-stats">
          {statCards.map(({ label, value, Icon, tone }) => (
            <div key={label} className="pq-stat" data-tone={tone}>
              <span aria-hidden="true"><Icon size={15} /></span>
              <div>
                <b>{value}</b>
                <small>{label}</small>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
