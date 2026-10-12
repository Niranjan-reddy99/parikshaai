import { C } from '../../lib/tokens';
import { Spinner } from '../../components/ui/Spinner';
import { Check } from 'lucide-react';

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
}

const REVIEW_COLOR = '#a855f7';
const REVIEW_BG = 'rgba(168,85,247,0.14)';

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
}: MockQuestionPaletteProps) {
  return (
    <div className="glass-panel mock-palette-panel" style={{ borderRadius: 18, padding: '22px 18px' }}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 4 }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: C.textSec, textTransform: 'uppercase', letterSpacing: '0.06em' }}>Questions</div>
        <div style={{ fontSize: 11, fontFamily: 'var(--font-mono)', color: C.textTert, fontWeight: 600 }}>
          {answered}/{total}
        </div>
      </div>

      {hasMore && (
        <div style={{ fontSize: 10.5, color: C.textTert, marginBottom: 10 }}>
          Q1–Q{loadedCount} loaded · tap grey to load more
          {loadingMore && <Spinner size={11} style={{ marginLeft: 6 }} />}
        </div>
      )}

      <div style={{ maxHeight: '300px', overflowY: 'auto', paddingRight: 4, marginBottom: 14 }} className="app-scrollbar mock-palette-scroll">
        <div className="mock-palette-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 5 }}>
          {Array.from({ length: total }).map((_, index) => {
            const isLoaded = index < loadedCount;
            const isCurrent = currentIndex === index;
            const isAnswered = !!answers[index];
            const isMarked = !!markedForReview?.[index];

            if (!isLoaded) {
              return (
                <button
                  key={index}
                  title={`Q${index + 1} — tap to load`}
                  onClick={loadingMore ? undefined : onLoadMore}
                  disabled={loadingMore}
                  style={{
                    aspectRatio: '1',
                    borderRadius: 8,
                    fontSize: 11,
                    fontWeight: 600,
                    cursor: loadingMore ? 'default' : 'pointer',
                    border: '1px dashed rgba(148,163,184,0.35)',
                    background: 'transparent',
                    color: 'rgba(148,163,184,0.5)',
                    fontFamily: 'var(--font-mono)',
                    opacity: 0.7,
                  }}
                >
                  {index + 1}
                </button>
              );
            }

            return (
              <button
                key={index}
                className="mock-palette-button"
                data-current={isCurrent ? 'true' : 'false'}
                data-answered={isAnswered ? 'true' : 'false'}
                data-marked={isMarked ? 'true' : 'false'}
                aria-current={isCurrent ? 'step' : undefined}
                aria-label={`Question ${index + 1}, ${isAnswered ? 'answered' : 'unanswered'}${isMarked ? ', marked for review' : ''}`}
                onClick={() => onGoTo(index)}
                style={{
                  position: 'relative',
                  aspectRatio: '1',
                  borderRadius: 8,
                  fontSize: 11,
                  fontWeight: 700,
                  cursor: 'pointer',
                  border: isCurrent ? `2px solid ${C.blue}` : '1px solid transparent',
                  transition: 'all 0.1s',
                  background: isMarked ? REVIEW_BG : isCurrent ? C.blueDim : isAnswered ? 'rgba(52,211,153,0.12)' : C.surface3,
                  color: isMarked ? REVIEW_COLOR : isCurrent ? C.blue : isAnswered ? '#34D399' : C.textTert,
                  fontFamily: 'var(--font-mono)',
                }}
              >
                {index + 1}
                {isMarked && isAnswered && (
                  <Check
                    aria-hidden="true"
                    size={11}
                    strokeWidth={3}
                    style={{
                      position: 'absolute', top: 2, right: 2, color: '#34D399',
                    }}
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className="mock-palette-legend" style={{ borderTop: `1px solid ${C.border}`, paddingTop: 10, display: 'flex', flexDirection: 'column', gap: 6 }}>
        {[
          { color: '#34d399', bg: 'rgba(52,211,153,0.12)', label: `Answered (${answered})` },
          { color: C.textTert, bg: 'var(--c-surface3)', label: `Unanswered (${loadedCount - answered})` },
          { color: REVIEW_COLOR, bg: REVIEW_BG, label: `Marked for Review (${marked})` },
          ...(hasMore ? [{ color: 'rgba(148,163,184,0.5)', bg: 'transparent', label: `Not loaded (${total - loadedCount})`, dashed: true }] : []),
        ].map(({ color, bg, label, dashed }) => (
          <div key={label} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 10, fontWeight: 600, color: C.textTert }}>
            <div style={{ width: 12, height: 12, borderRadius: 3, background: bg, border: `1px ${dashed ? 'dashed' : 'solid'} ${color}60`, flexShrink: 0 }} />
            {label}
          </div>
        ))}
      </div>
    </div>
  );
}
