import { Download, X } from 'lucide-react';
import { Spinner } from '../../components/ui/Spinner';
import '../../styles/play/practice-chrome.css';
import '../../styles/play/exam.css';

interface MockQuestionPaletteProps {
  loadedCount: number;
  currentIndex: number;
  answered: number;
  marked: number;
  total: number;
  answers: Record<number, string>;
  markedForReview?: Record<number, boolean>;
  hasMore: boolean;
  loadingMore: boolean;
  onGoTo: (index: number) => void;
  onLoadMore: () => void;
  onClose?: () => void;
}

/** Question list for Exam mode. No right / wrong colours here: only answered, marked and not answered. */
export function MockQuestionPalette({
  loadedCount,
  currentIndex,
  answered,
  marked,
  total,
  answers,
  markedForReview,
  hasMore,
  loadingMore,
  onGoTo,
  onLoadMore,
  onClose,
}: MockQuestionPaletteProps) {
  const notAnswered = Math.max(0, total - answered);

  return (
    <div className="pq-nav mk-pal">
      <div className="pq-nav-head">
        <div>
          <h2>Questions</h2>
          <p>{answered} of {total} answered</p>
        </div>
        {onClose && (
          <button type="button" className="pq-nav-close" onClick={onClose} aria-label="Close question list">
            <X size={16} />
          </button>
        )}
      </div>

      <div className="pq-nav-scroll">
        {hasMore && (
          <div className="pq-nav-more">
            <p>Questions 1–{loadedCount} are ready. Tap a grey box to load more.</p>
            <button type="button" onClick={onLoadMore} disabled={loadingMore}>
              {loadingMore ? <Spinner size={13} /> : <Download size={14} aria-hidden="true" />}
              {loadingMore ? 'Loading…' : 'Load next 20'}
            </button>
          </div>
        )}

        <div className="pq-nav-grid">
          {Array.from({ length: total }).map((_, index) => {
            const isLoaded = index < loadedCount;
            if (!isLoaded) {
              return (
                <button
                  type="button"
                  key={index}
                  className="pq-cell"
                  data-state="unloaded"
                  title={`Q${index + 1} — tap to load`}
                  onClick={loadingMore ? undefined : onLoadMore}
                  disabled={loadingMore}
                >
                  {index + 1}
                </button>
              );
            }
            const isCurrent = currentIndex === index;
            const isAnswered = Boolean(answers[index]);
            const isMarked = Boolean(markedForReview?.[index]);
            const state = isCurrent ? 'current' : isMarked ? 'marked' : isAnswered ? 'answered' : 'open';
            return (
              <button
                type="button"
                key={index}
                className="pq-cell"
                data-state={state}
                data-dot={isMarked && isAnswered ? 'answered' : isCurrent && isMarked ? 'marked' : undefined}
                aria-current={isCurrent ? 'step' : undefined}
                aria-label={`Question ${index + 1}${isAnswered ? ', answered' : ''}${isMarked ? ', marked for review' : ''}`}
                onClick={() => onGoTo(index)}
              >
                {index + 1}
              </button>
            );
          })}
        </div>

        <ul className="pq-nav-legend" aria-label="Colour key">
          <li><i data-state="answered" /> Answered ({answered})</li>
          <li><i data-state="marked" /> Marked ({marked})</li>
          <li><i data-state="open" /> Not answered ({notAnswered})</li>
          {hasMore && <li><i data-state="unloaded" /> Not loaded ({total - loadedCount})</li>}
        </ul>
      </div>
    </div>
  );
}
