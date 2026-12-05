import { ArrowLeft, ArrowRight, Bookmark, ChevronRight, Download, Send } from 'lucide-react';
import { QuestionText } from '../../lib/QuestionText';
import { OptionContent } from '../../lib/DiagramBlock';
import { type Question } from '../../types';
import { Spinner } from '../../components/ui/Spinner';
import '../../styles/play/practice-chrome.css';
import '../../styles/play/exam.css';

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
  onLoadMoreQuestions: () => void;
  /** Shown on the last question in place of Next. */
  onSubmit?: () => void;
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
  onLoadMoreQuestions,
  onSubmit,
}: MockQuestionPanelProps) {
  const questionText = stripEmbeddedOptions(question.question, question.options);
  const difficultyLevel = (question.difficulty || '').toLowerCase();
  const isLast = currentIndex >= loadedCount - 1;

  return (
    <article className="pq-card mk-card" aria-label={`Question ${currentIndex + 1}`}>
      <div className="pq-card-head">
        <div className="pq-tags">
          <span className="pq-qno">Q{currentIndex + 1}</span>
          {question.subject && <span className="pq-tag pq-tag-subject">{question.subject}</span>}
          {question.difficulty && (
            <span className="pq-tag pq-tag-level" data-level={difficultyLevel}><i aria-hidden="true" />{question.difficulty}</span>
          )}
        </div>
        <button
          type="button"
          className="mk-mark"
          data-on={isMarkedForReview || undefined}
          aria-label={isMarkedForReview ? 'Unmark question for review' : 'Mark question for review'}
          aria-pressed={isMarkedForReview}
          onClick={onToggleMarkForReview}
        >
          <Bookmark size={15} fill={isMarkedForReview ? 'currentColor' : 'none'} aria-hidden="true" />
          <span>{isMarkedForReview ? 'Marked' : 'Mark for review'}</span>
        </button>
      </div>

      {question.topic && (
        <div className="pq-meta">
          <p className="pq-topic">
            {question.topic}{question.subtopic ? <><ChevronRight size={13} aria-hidden="true" />{question.subtopic}</> : null}
          </p>
        </div>
      )}

      {question.passage && (
        <div className="pq-passage">
          <small>Read the passage</small>
          <p>{question.passage}</p>
        </div>
      )}

      <div className="pq-question">
        <QuestionText
          text={questionText}
          hasImage={question.has_image}
          imageUrl={question.image_url}
          style={{ fontSize: 'inherit', fontWeight: 'inherit', lineHeight: 'inherit' }}
        />
      </div>

      <div className="mk-options" role="radiogroup" aria-label="Answer options">
        {Object.entries(question.options).map(([optionKey, optionValue]) => {
          const isSelected = selectedAnswer === optionKey;
          return (
            <button
              type="button"
              key={optionKey}
              role="radio"
              aria-checked={isSelected}
              className="mk-option"
              data-selected={isSelected || undefined}
              onClick={() => onSelectAnswer(optionKey)}
            >
              <span className="mk-option-key">{optionKey}</span>
              <span className="mk-option-copy"><OptionContent value={optionValue} /></span>
            </button>
          );
        })}
      </div>

      <div className="mk-nav">
        <button type="button" className="mk-btn mk-btn-ghost" disabled={currentIndex === 0} onClick={onPrevious}>
          <ArrowLeft size={16} aria-hidden="true" /> Previous
        </button>
        {!isLast ? (
          <button type="button" className="mk-btn" onClick={onNext}>
            Next <ArrowRight size={16} aria-hidden="true" />
          </button>
        ) : hasMore ? (
          <button type="button" className="mk-btn mk-btn-ghost" onClick={onLoadMoreQuestions} disabled={loadingMoreQuestions}>
            {loadingMoreQuestions ? <><Spinner size={15} /> Loading…</> : <><Download size={16} aria-hidden="true" /> Load next 20</>}
          </button>
        ) : onSubmit ? (
          <button type="button" className="mk-btn" onClick={onSubmit}>
            <Send size={15} aria-hidden="true" /> Submit exam
          </button>
        ) : (
          <button type="button" className="mk-btn" disabled>
            Next <ArrowRight size={16} aria-hidden="true" />
          </button>
        )}
      </div>
    </article>
  );
}
