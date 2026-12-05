import { ArrowLeft, ArrowRight, Download, Grid3X3 } from 'lucide-react';
import { Spinner } from '../../components/ui/Spinner';
import '../../styles/play/exam.css';

interface MockBottomDockProps {
  currentIndex: number;
  loadedCount: number;
  hasMore: boolean;
  loadingMore?: boolean;
  onPrevious: () => void;
  onNext: () => void;
  onToggleNavigator: () => void;
}

/** Phone-only bar under the exam: Previous, the question list, Next. */
export function MockBottomDock({
  currentIndex,
  loadedCount,
  hasMore,
  loadingMore = false,
  onPrevious,
  onNext,
  onToggleNavigator,
}: MockBottomDockProps) {
  const isAtStart = currentIndex === 0;
  const isAtLoadedEnd = currentIndex >= loadedCount - 1;
  const loadNext = isAtLoadedEnd && hasMore;

  return (
    <nav className="mk-dock" aria-label="Exam navigation">
      <button type="button" className="mk-dock-btn" disabled={isAtStart} onClick={onPrevious}>
        <span><ArrowLeft size={20} /></span>
        <strong>Previous</strong>
      </button>
      <button type="button" className="mk-dock-btn" data-kind="list" onClick={onToggleNavigator}>
        <span><Grid3X3 size={20} /></span>
        <strong>Questions</strong>
      </button>
      <button type="button" className="mk-dock-btn" data-kind="next" disabled={(isAtLoadedEnd && !hasMore) || loadingMore} onClick={onNext}>
        <span>{loadingMore && isAtLoadedEnd ? <Spinner size={18} /> : loadNext ? <Download size={20} /> : <ArrowRight size={20} />}</span>
        <strong>{loadNext ? 'Load more' : 'Next'}</strong>
      </button>
    </nav>
  );
}
