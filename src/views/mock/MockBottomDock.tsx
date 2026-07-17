import { ArrowLeft, ArrowRight, Grid3X3 } from 'lucide-react';

interface MockBottomDockProps {
  currentIndex: number;
  loadedCount: number;
  hasMore: boolean;
  onPrevious: () => void;
  onNext: () => void;
  onToggleNavigator: () => void;
}

export function MockBottomDock({
  currentIndex,
  loadedCount,
  hasMore,
  onPrevious,
  onNext,
  onToggleNavigator,
}: MockBottomDockProps) {
  const isAtStart = currentIndex === 0;
  const isAtLoadedEnd = currentIndex >= loadedCount - 1;

  return (
    <div className="mock-bottom-dock">
      <button
        type="button"
        className="mock-bottom-action"
        disabled={isAtStart}
        onClick={onPrevious}
      >
        <span><ArrowLeft /></span>
        <strong>Previous</strong>
      </button>
      <button
        type="button"
        className="mock-bottom-action mock-bottom-action-center"
        onClick={onToggleNavigator}
      >
        <span><Grid3X3 /></span>
        <strong>Question<br />Navigator</strong>
      </button>
      <button
        type="button"
        className="mock-bottom-action"
        disabled={isAtLoadedEnd && !hasMore}
        onClick={onNext}
      >
        <span><ArrowRight /></span>
        <strong>{isAtLoadedEnd && hasMore ? 'Load' : 'Next'}</strong>
      </button>
    </div>
  );
}
