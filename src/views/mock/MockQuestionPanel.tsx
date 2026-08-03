import { ArrowLeft, Bookmark, ChevronRight } from 'lucide-react';
import { QuestionText } from '../../lib/QuestionText';
import { OptionContent } from '../../lib/DiagramBlock';
import { C, diffBg, diffColor } from '../../lib/tokens';
import { type Question } from '../../types';

interface MockQuestionPanelProps {
  question: Question;
  currentIndex: number;
  loadedCount: number;
  hasMore: boolean;
  loadingMoreQuestions: boolean;
  selectedAnswer: string | undefined;
  isMarkedForReview: boolean;
  onSelectAnswer: (answerKey: string) => void;
  onPrevious: () => void;
  onNext: () => void;
  onToggleMarkForReview: () => void;
  onMarkForReviewAndNext: () => void;
  onLoadMoreQuestions: () => void;
}

function normalizeOptionText(value: unknown) {
  return String(value || '').replace(/\s+/g, ' ').trim().toLowerCase();
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function stripEmbeddedOptions(text: string, options: Question['options']) {
  let cleaned = String(text || '');

  Object.entries(options || {}).forEach(([key, value]) => {
    const optionText = String(value || '').trim();
    if (!optionText) return;
    const flexibleOption = escapeRegExp(optionText).replace(/\s+/g, '\\s+');
    cleaned = cleaned.replace(new RegExp(`\\s*${escapeRegExp(key)}[\\).:-]\\s*${flexibleOption}\\s*`, 'gi'), '\n');
  });

  const optionValues = new Set(Object.values(options || {}).map(normalizeOptionText).filter(Boolean));
  const lines = cleaned.split(/\r?\n/);
  const kept = lines.filter((line) => {
    const trimmed = line.trim();
    const optionMatch = trimmed.match(/^([A-H])[\).:-]\s*(.+)$/i);
    if (!optionMatch) return true;
    return !optionValues.has(normalizeOptionText(optionMatch[2]));
  });
  return kept.join('\n').trim() || text;
}

export function MockQuestionPanel({
  question,
  currentIndex,
  loadedCount,
  hasMore,
  loadingMoreQuestions,
  selectedAnswer,
  isMarkedForReview,
  onSelectAnswer,
  onPrevious,
  onNext,
  onToggleMarkForReview,
  onMarkForReviewAndNext,
  onLoadMoreQuestions,
}: MockQuestionPanelProps) {
  const questionText = stripEmbeddedOptions(question.question, question.options);

  return (
    <div className="glass-panel mock-question-card" style={{ borderRadius: 24, padding: '24px 20px' }}>
      <div className="mock-question-tags" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 24 }}>
        <span className="mock-question-number-pill">Q{currentIndex + 1}</span>
        <span style={{ padding: '4px 12px', background: C.blueDim, color: C.blue, fontSize: 10, fontWeight: 700, borderRadius: 99, textTransform: 'uppercase' }}>{question.subject}</span>
        <span style={{ padding: '4px 12px', background: diffBg[question.difficulty] || C.bg, color: diffColor[question.difficulty] || C.textSec, fontSize: 10, fontWeight: 700, borderRadius: 99 }}>{question.difficulty}</span>
        {question.subtopic && <span style={{ padding: '4px 12px', background: C.bg, color: C.textTert, fontSize: 10, borderRadius: 99, border: `1px solid ${C.border}` }}>{question.subtopic}</span>}
        <button
          type="button"
          className="mock-question-mark"
          aria-label={isMarkedForReview ? 'Unmark question for review' : 'Mark question for review'}
          aria-pressed={isMarkedForReview}
          onClick={onToggleMarkForReview}
          style={{
            marginLeft: 'auto',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            width: 32, height: 32, borderRadius: 8, border: `1px solid ${isMarkedForReview ? '#a855f7' : C.border}`,
            background: isMarkedForReview ? 'rgba(168,85,247,0.14)' : 'transparent',
            color: isMarkedForReview ? '#a855f7' : C.textTert, cursor: 'pointer',
          }}
        >
          <Bookmark style={{ width: 16, height: 16 }} fill={isMarkedForReview ? 'currentColor' : 'none'} />
        </button>
      </div>

      {question.passage && (
        <div className="mock-question-passage" style={{ padding: '16px 20px', borderRadius: 12, background: C.surface3, border: `1px solid ${C.border}`, marginBottom: 20 }}>
          <p style={{ fontSize: 10, fontWeight: 700, color: C.textSec, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 8 }}>Passage</p>
          <p style={{ fontSize: 14, color: C.textSec, lineHeight: 1.8, whiteSpace: 'pre-wrap', fontFamily: "var(--font-sans)" }}>{question.passage}</p>
        </div>
      )}

      <div className="mock-question-text" style={{ fontSize: 18, fontWeight: 400, color: C.text, lineHeight: 1.7, marginBottom: 32, fontFamily: "var(--font-sans)" }}>
        <QuestionText
          text={questionText}
          hasImage={(question as any).has_image}
          imageUrl={(question as any).image_url}
          style={{ fontSize: 18, fontWeight: 400, fontFamily: "var(--font-sans)", lineHeight: 1.7 }}
        />
      </div>

      <div className="mock-option-list" style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 32 }}>
        {Object.entries(question.options).map(([optionKey, optionValue]) => {
          const isSelected = selectedAnswer === optionKey;

          return (
            <button
              key={optionKey}
              className="mock-option-button"
              data-selected={isSelected ? 'true' : 'false'}
              onClick={() => onSelectAnswer(optionKey)}
              style={{ width: '100%', padding: '16px 20px', borderRadius: 14, border: `1.5px solid ${isSelected ? C.blue : C.border}`, background: isSelected ? C.blueDim : 'transparent', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 14, textAlign: 'left', transition: 'all 0.15s' }}
              onMouseEnter={(event) => {
                if (!isSelected) event.currentTarget.style.borderColor = `${C.blue}60`;
              }}
              onMouseLeave={(event) => {
                if (!isSelected) event.currentTarget.style.borderColor = C.border;
              }}
            >
              <div className="mock-option-key" style={{ width: 32, height: 32, borderRadius: 8, background: isSelected ? `${C.blue}30` : C.surface3, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 600, fontSize: 12, color: isSelected ? C.blue : C.textSec, flexShrink: 0, fontFamily: "var(--font-mono)" }}>
                {optionKey}
              </div>
              <span className="mock-option-copy" style={{ flex: 1, fontSize: 14, fontWeight: 400, color: isSelected ? C.text : C.textSec, lineHeight: 1.5 }}><OptionContent value={optionValue} /></span>
            </button>
          );
        })}
      </div>

      <div className="mock-nav-row" style={{ paddingTop: 16, borderTop: `1px solid ${C.border}` }}>
        <button
          className="mock-nav-prev-btn"
          disabled={currentIndex === 0}
          onClick={onPrevious}
          style={{ padding: '9px 18px', background: C.bg, border: `1px solid ${C.border}`, borderRadius: 10, fontSize: 13, fontWeight: 600, color: C.textSec, cursor: currentIndex === 0 ? 'not-allowed' : 'pointer', opacity: currentIndex === 0 ? 0.4 : 1, display: 'flex', alignItems: 'center', gap: 8 }}
        >
          <ArrowLeft style={{ width: 14, height: 14 }} /> Previous
        </button>

        <button
          className="mock-nav-review-btn"
          onClick={onMarkForReviewAndNext}
          style={{ padding: '9px 18px', background: 'rgba(168,85,247,0.12)', border: '1px solid rgba(168,85,247,0.4)', borderRadius: 10, fontSize: 13, fontWeight: 700, color: '#a855f7', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 8 }}
        >
          <Bookmark style={{ width: 14, height: 14 }} /> Mark for Review &amp; Next
        </button>

        {currentIndex < loadedCount - 1 ? (
          <button
            className="mock-nav-next-btn"
            onClick={onNext}
            style={{ padding: '9px 18px', background: C.accent, border: 'none', borderRadius: 10, fontSize: 13, fontWeight: 700, color: '#0a1a18', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 8 }}
          >
            Next <ChevronRight style={{ width: 14, height: 14 }} />
          </button>
        ) : hasMore ? (
          <button
            className="mock-nav-next-btn"
            onClick={onLoadMoreQuestions}
            disabled={loadingMoreQuestions}
            style={{ padding: '9px 18px', background: C.surface, border: `1px solid ${C.border}`, borderRadius: 10, fontSize: 13, fontWeight: 700, color: C.text, cursor: loadingMoreQuestions ? 'default' : 'pointer', opacity: loadingMoreQuestions ? 0.6 : 1, display: 'flex', alignItems: 'center', gap: 8 }}
          >
            {loadingMoreQuestions ? 'Loading…' : 'Load Next 20'}
          </button>
        ) : (
          <button
            className="mock-nav-next-btn"
            disabled
            style={{ padding: '9px 18px', background: C.accent, border: 'none', borderRadius: 10, fontSize: 13, fontWeight: 700, color: '#0a1a18', cursor: 'not-allowed', opacity: 0.4, display: 'flex', alignItems: 'center', gap: 8 }}
          >
            Next <ChevronRight style={{ width: 14, height: 14 }} />
          </button>
        )}
      </div>
    </div>
  );
}
