import { ArrowLeft, ArrowRight, Grid3X3, Loader2 } from 'lucide-react';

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
        <span>{loadingMoreQuestions && isAtLoadedEnd ? <Loader2 style={{ width: 18, height: 18, animation: 'spin 1s linear infinite' }} /> : <ArrowRight />}</span>
        <strong>{isAtLoadedEnd && hasMoreQuestions ? 'Load' : 'Next'}</strong>
      </button>
    </div>
  );
}
