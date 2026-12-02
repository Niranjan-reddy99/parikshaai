import { ArrowLeft, ArrowRight, Grid3X3, Trophy } from 'lucide-react';
import { Spinner } from '../../components/ui/Spinner';

interface PracticeBottomDockProps {
  currentIndex: number;
  totalCount: number;
  hasMoreQuestions: boolean;
  loadingMoreQuestions: boolean;
  onPrevious: () => void;
  onNext: () => void;
  onToggleNavigator: () => void;
  /** Every question is answered and nothing more can load: Next becomes Results. */
  canFinish?: boolean;
}

export function PracticeBottomDock({
  currentIndex,
  totalCount,
  hasMoreQuestions,
  loadingMoreQuestions,
  onPrevious,
  onNext,
  onToggleNavigator,
  canFinish = false,
}: PracticeBottomDockProps) {
  const isAtStart = currentIndex === 0;
  const isAtLoadedEnd = currentIndex >= totalCount - 1;
  const showResults = isAtLoadedEnd && !hasMoreQuestions && canFinish;

  return (
    <div className="practice-bottom-dock">
      <button
        type="button"
        className="practice-bottom-action"
        disabled={isAtStart}
        onClick={onPrevious}
      >
        <span><ArrowLeft /></span>
        <strong>Previous</strong>
      </button>
      <button
        type="button"
        className="practice-bottom-action practice-bottom-action-center"
        onClick={onToggleNavigator}
      >
        <span><Grid3X3 /></span>
        <strong>Questions</strong>
      </button>
      <button
        type="button"
        className="practice-bottom-action"
        disabled={isAtLoadedEnd && !hasMoreQuestions && !loadingMoreQuestions && !showResults}
        onClick={onNext}
      >
        <span>{loadingMoreQuestions && isAtLoadedEnd ? <Spinner size={18} /> : showResults ? <Trophy /> : <ArrowRight />}</span>
        <strong>{showResults ? 'Results' : isAtLoadedEnd && hasMoreQuestions ? 'Load' : 'Next'}</strong>
      </button>
    </div>
  );
}
