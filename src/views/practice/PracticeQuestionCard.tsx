import React from 'react';
import { AlertTriangle, Bookmark, ChevronRight, Clock3, FileText, Flag, Info, ScanSearch, Sparkles } from 'lucide-react';
import { motion } from 'motion/react';
import { ExplanationSkeleton } from '../../components/skeletons/ExplanationSkeleton';
import { Spinner } from '../../components/ui/Spinner';
import {
  formatAcceptedAnswerDetails,
  hasMultipleAcceptedAnswers,
  isAcceptedAnswer,
  isDeletedQuestion,
  getUnverifiedAnswerNote,
} from '../../lib/questionAnswers';
import { C } from '../../lib/tokens';
import { QuestionText } from '../../lib/QuestionText';
import { OptionContent } from '../../lib/DiagramBlock';
import { displayPaperName } from '../../components/papers/paperUtils';
import { ExplanationSteps } from '../../components/play/ExplanationSteps';
import { type Question, type View } from '../../types';
import '../../styles/play/practice.css';
import '../../styles/play/practice-chrome.css';
import { Chiluka } from '../../components/mascot/Chiluka';
import {
  BLOCKED_EXPLANATION,
  DELETED_QUESTION_NOTE,
  MULTIPLE_ANSWERS_NOTE,
  UNAVAILABLE_EXPLANATION,
  getPracticeOptionState,
  getPracticeOptionStyles,
} from './practiceUtils';

interface PracticeQuestionCardProps {
  question: Question;
  practiceIndex: number;
  practiceQueueLength: number;
  practiceAnswered: boolean;
  practiceSelectedOption: string | null;
  practiceAnswerLoading: boolean;
  practiceExplanationLoading: boolean;
  bookmarkedIds: Set<string>;
  onToggleBookmark: (question: Question) => void;
  onFlagQuestion: (question: Question) => void;
  handleAnswerSelect: (key: string) => void;
  selectedExamName: string;
  selectedYear: number;
}

export function PracticeQuestionCard({
  question,
  practiceIndex,
  practiceQueueLength,
  practiceAnswered,
  practiceSelectedOption,
  practiceAnswerLoading,
  practiceExplanationLoading,
  bookmarkedIds,
  onToggleBookmark,
  onFlagQuestion,
  handleAnswerSelect,
  selectedExamName,
  selectedYear,
}: PracticeQuestionCardProps) {
  const optionStyles = getPracticeOptionStyles();
  const isBookmarked = bookmarkedIds.has(question.id);
  const deletedQuestion = isDeletedQuestion(question);
  const multiAnswerQuestion = hasMultipleAcceptedAnswers(question);
  const selectedIsAccepted = isAcceptedAnswer(question, practiceSelectedOption || '');
  const sourceLabel =
    (question.source ? displayPaperName(question.source) : '') ||
    (question.exam
      ? `${displayPaperName(question.exam)}${question.year ? ` · ${question.year}` : ''}${question.shift ? ` · ${question.shift}` : ''}`
      : '');
  const showQuestionSource =
    Boolean(sourceLabel) &&
    (
      selectedYear === 0 ||
      selectedExamName.includes('::') ||
      question.exam !== selectedExamName ||
      question.year !== selectedYear
    );

  const difficultyLevel = (question.difficulty || '').toLowerCase();
  const unverifiedNote = getUnverifiedAnswerNote(question);
  const hasLens = Boolean(question.pattern_tag || question.trap_tag || question.solve_hint || question.pattern_reason);

  return (
    <article className="pq-card" aria-label={`Question ${practiceIndex + 1}`}>
      <div className="pq-card-head">
        <div className="pq-tags">
          <span className="pq-qno">Q{practiceIndex + 1}</span>
          {question.subject && <span className="pq-tag pq-tag-subject">{question.subject}</span>}
          {question.difficulty && (
            <span className="pq-tag pq-tag-level" data-level={difficultyLevel}>
              <i aria-hidden="true" />{question.difficulty}
            </span>
          )}
          {deletedQuestion && <span className="pq-tag" data-tone="amber">Deleted in key</span>}
          {multiAnswerQuestion && <span className="pq-tag" data-tone="sky">More than one answer accepted</span>}
        </div>
        <div className="pq-actions">
          <button
            type="button"
            className="pq-icon-btn"
            data-on={isBookmarked || undefined}
            onClick={() => onToggleBookmark(question)}
            title={isBookmarked ? 'Remove bookmark' : 'Bookmark this question'}
            aria-label={isBookmarked ? 'Remove bookmark' : 'Bookmark this question'}
            aria-pressed={isBookmarked}
          >
            <Bookmark size={16} fill={isBookmarked ? 'currentColor' : 'none'} />
          </button>
          <button
            type="button"
            className="pq-icon-btn pq-icon-btn-flag"
            onClick={() => onFlagQuestion(question)}
            title="Report a problem with this question"
            aria-label="Report a problem with this question"
          >
            <Flag size={16} />
          </button>
        </div>
      </div>

      {(question.topic || showQuestionSource) && (
        <div className="pq-meta">
          {question.topic && (
            <p className="pq-topic">
              {question.topic}{question.subtopic ? <><ChevronRight size={13} aria-hidden="true" />{question.subtopic}</> : null}
            </p>
          )}
          {showQuestionSource && (
            <p className="pq-source"><FileText size={13} aria-hidden="true" /><span>From {sourceLabel}</span></p>
          )}
        </div>
      )}

      {question.passage && (
        <div className="pq-passage">
          <small>Read the passage</small>
          <p>{question.passage}</p>
        </div>
      )}

      <div className="pq-question">
        <QuestionText text={question.question} hasImage={question.has_image} imageUrl={question.image_url} style={{ fontSize: 'inherit', fontWeight: 'inherit', lineHeight: 'inherit' }} />
      </div>

      <div className="practice-option-list">
        {Object.entries(question.options).map(([optionKey, optionValue]) => {
          const state = getPracticeOptionState(question, optionKey, practiceAnswered, practiceSelectedOption);
          const styles = optionStyles[state];
          const isAnswerKey = practiceAnswered && !deletedQuestion && isAcceptedAnswer(question, optionKey);
          const isWrongKey = practiceAnswered && !deletedQuestion && practiceSelectedOption === optionKey && !isAcceptedAnswer(question, optionKey);

          return (
            <button
              className="practice-option-button"
              data-state={state}
              key={optionKey}
              disabled={practiceAnswered || practiceAnswerLoading}
              onClick={() => handleAnswerSelect(optionKey)}
              style={{
                width: '100%',
                padding: '12px 14px',
                borderRadius: 10,
                border: styles.border,
                background: styles.background,
                cursor: practiceAnswered ? 'default' : 'pointer',
                display: 'flex',
                alignItems: 'flex-start',
                gap: 14,
                textAlign: 'left',
                transition: 'all 0.15s',
                userSelect: 'none',
              }}
              onMouseEnter={(event) => {
                if (!practiceAnswered && state === 'idle') event.currentTarget.style.borderColor = 'var(--c-border-l)';
              }}
              onMouseLeave={(event) => {
                if (!practiceAnswered && state === 'idle') event.currentTarget.style.borderColor = C.border;
              }}
            >
              <div
                style={{
                  width: 26,
                  height: 26,
                  borderRadius: 6,
                  background: styles.keyBg,
                  border: `1px solid ${C.border}`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontWeight: 500,
                  fontSize: 11,
                  fontFamily: "var(--font-mono)",
                  color: styles.keyColor,
                  flexShrink: 0,
                  marginTop: 1,
                  transition: 'all 0.15s',
                }}
              >
                <span className="practice-option-key">{optionKey}</span>
              </div>
              <span className="practice-option-copy" style={{ flex: 1, fontSize: 14, fontWeight: 300, color: styles.textColor, lineHeight: 1.6, paddingTop: 2 }}><OptionContent value={optionValue} /></span>
              {isAnswerKey && <span style={{ fontSize: 14, flexShrink: 0, paddingTop: 2 }}>✓</span>}
              {isWrongKey && <span style={{ fontSize: 14, flexShrink: 0, paddingTop: 2 }}>✗</span>}
            </button>
          );
        })}
      </div>

      {practiceAnswerLoading && (
        <div className="pq-checking" role="status">
          <Spinner size={16} /> Checking your answer…
        </div>
      )}

      {practiceAnswered && (
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="pq-after">
          <div
            className="pl-feedback"
            role="status"
            data-result={deletedQuestion ? 'note' : selectedIsAccepted ? 'correct' : 'wrong'}
          >
            {deletedQuestion ? (
              <><Info size={20} aria-hidden="true" /> {DELETED_QUESTION_NOTE}</>
            ) : selectedIsAccepted ? (
              <>
                <Chiluka mood="cheer" size={46} className="pl-feedback-mascot" />
                <span>{multiAnswerQuestion ? `Accepted — the official key allows ${formatAcceptedAnswerDetails(question)}` : 'Correct!'}</span>
              </>
            ) : (
              <>
                <Chiluka mood="sad" size={46} className="pl-feedback-mascot" />
                <span>Not quite — the answer is <strong>{multiAnswerQuestion ? formatAcceptedAnswerDetails(question) : question.answer}</strong></span>
              </>
            )}
          </div>

          {question.source && !showQuestionSource && (
            <p className="pq-source pq-source-after"><FileText size={13} aria-hidden="true" /><span>From {displayPaperName(question.source)}</span></p>
          )}

          {hasLens && (
            <section className="pq-lens" aria-label="Pattern lens">
              <div className="pq-lens-head">
                <h4><ScanSearch size={15} aria-hidden="true" /> Pattern lens</h4>
                {question.pattern_tag && <span className="pq-tag" data-tone="violet">{question.pattern_tag}</span>}
                {question.trap_tag && <span className="pq-tag" data-tone="amber">Trap: {question.trap_tag}</span>}
                {question.skill_tag && <span className="pq-tag" data-tone="green">Skill: {question.skill_tag}</span>}
              </div>
              {question.pattern_reason && <p>{question.pattern_reason}</p>}
              {question.solve_hint && <p className="pq-lens-hint"><b>How to approach:</b> {question.solve_hint}</p>}
            </section>
          )}

          {practiceExplanationLoading ? (
            <section className="pq-expl" aria-busy="true">
              <h4><Sparkles size={15} aria-hidden="true" /> Explanation</h4>
              <ExplanationSkeleton />
            </section>
          ) : question.explanation === BLOCKED_EXPLANATION ? (
            <section className="pq-note" data-tone="amber">
              <h4><Clock3 size={15} aria-hidden="true" /> Explanation being checked</h4>
              <p>{BLOCKED_EXPLANATION}</p>
            </section>
          ) : question.explanation === UNAVAILABLE_EXPLANATION ? (
            <section className="pq-note">
              <h4><Info size={15} aria-hidden="true" /> No explanation yet</h4>
              <p>{UNAVAILABLE_EXPLANATION}</p>
            </section>
          ) : question.explanation && question.explanation.length > 5 ? (
            <section className="pq-expl">
              <h4><Sparkles size={15} aria-hidden="true" /> Explanation</h4>
              {unverifiedNote && (
                <p className="pq-expl-warn"><AlertTriangle size={14} aria-hidden="true" /> {unverifiedNote}</p>
              )}
              <ExplanationSteps text={question.explanation} />
            </section>
          ) : deletedQuestion ? (
            <section className="pq-note" data-tone="amber">
              <h4><Info size={15} aria-hidden="true" /> Official note</h4>
              <p>{DELETED_QUESTION_NOTE}</p>
            </section>
          ) : multiAnswerQuestion ? (
            <section className="pq-note" data-tone="sky">
              <h4><Info size={15} aria-hidden="true" /> Official note</h4>
              <p>{MULTIPLE_ANSWERS_NOTE}</p>
            </section>
          ) : (
            <section className="pq-note">
              <h4><Info size={15} aria-hidden="true" /> No explanation yet</h4>
              <p>{UNAVAILABLE_EXPLANATION}</p>
            </section>
          )}
        </motion.div>
      )}
    </article>
  );
}
