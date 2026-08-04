import { ArrowLeft, ArrowRight, Grid3X3 } from 'lucide-react';
import { Spinner } from '../../components/ui/Spinner';

interface PracticeBottomDockProps {
  currentIndex: number;
  totalCount: number;
  hasMoreQuestions: boolean;
  loadingMoreQuestions: boolean;
  onPrevious: () => void;
  onNext: () => void;
  onToggleNavigator: () => void;
}

export function PracticeBottomDock({
  currentIndex,
  totalCount,
  hasMoreQuestions,
  loadingMoreQuestions,
  onPrevious,
  onNext,
  onToggleNavigator,
}: PracticeBottomDockProps) {
  const isAtStart = currentIndex === 0;
  const isAtLoadedEnd = currentIndex >= totalCount - 1;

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
        disabled={isAtLoadedEnd && !hasMoreQuestions && !loadingMoreQuestions}
        onClick={onNext}
      >
        <span>{loadingMoreQuestions && isAtLoadedEnd ? <Spinner size={18} /> : <ArrowRight />}</span>
        <strong>{isAtLoadedEnd && hasMoreQuestions ? 'Load' : 'Next'}</strong>
      </button>
    </div>
  );
}
