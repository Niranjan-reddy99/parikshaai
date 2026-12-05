import { useState } from 'react';
import { AlertTriangle, Check, ChevronDown, ChevronRight, Info, RefreshCw, Sparkles, X } from 'lucide-react';
import { Spinner } from '../../components/ui/Spinner';
import { ExplanationSteps } from '../../components/play/ExplanationSteps';
import { QuestionText } from '../../lib/QuestionText';
import { OptionContent } from '../../lib/DiagramBlock';
import {
  formatAcceptedAnswerDetails,
  getAcceptedAnswers,
  isAcceptedAnswer,
  getUnverifiedAnswerNote,
} from '../../lib/questionAnswers';
import {
  BLOCKED_EXPLANATION,
  DELETED_QUESTION_NOTE,
  MULTIPLE_ANSWERS_NOTE,
} from '../practice/practiceUtils';
import { type Question } from '../../types';
import { reviewOutcome, type ReviewFilter, type ReviewOutcome } from './resultsTypes';
import '../../styles/play/results.css';

export { reviewOutcome, type ReviewFilter, type ReviewOutcome };


const OUTCOME_LABEL: Record<ReviewOutcome, string> = {
  correct: 'Correct',
  wrong: 'Wrong',
  skipped: 'Skipped',
  deleted: 'Deleted in key',
};

interface ResultsQuestionReviewProps {
  questions: Question[];
  answers: Record<number, string>;
  explanations: Record<string, string>;
  loadingExp: Set<string>;
  onLoadExplanation: (questionId: string) => void;
  onResetExplanation: (questionId: string) => void;
  /** Show only questions with this outcome. Deleted questions show under "all" only. */
  filter?: ReviewFilter;
}

export function ResultsQuestionReview({
  questions,
  answers,
  explanations,
  loadingExp,
  onLoadExplanation,
  onResetExplanation,
  filter = 'all',
}: ResultsQuestionReviewProps) {
  const [open, setOpen] = useState<Set<number>>(() => new Set());

  const cards = questions
    .map((question, index) => ({ question, index, outcome: reviewOutcome(question, answers[index]) }))
    .filter(({ outcome }) => filter === 'all' || outcome === filter);

  if (cards.length === 0) {
    return (
      <div className="rs-empty">
        <Check size={22} aria-hidden="true" />
        <p>{filter === 'wrong' ? 'No wrong answers in this set.' : filter === 'skipped' ? 'You answered every question in this set.' : 'Nothing to show in this set.'}</p>
      </div>
    );
  }

  return (
    <ol className="rs-review">
      {cards.map(({ question, index, outcome }) => {
        const deleted = outcome === 'deleted';
        const selected = answers[index] || '';
        const multipleAnswers = getAcceptedAnswers(question).length > 1;
        const unverified = !deleted ? getUnverifiedAnswerNote(question) : null;
        const fetched = question.id ? explanations[question.id] : undefined;
        const loading = question.id ? loadingExp.has(question.id) : false;
        const inline = question.explanation && question.explanation.length > 5
          && ![BLOCKED_EXPLANATION, DELETED_QUESTION_NOTE, MULTIPLE_ANSWERS_NOTE].includes(question.explanation)
          ? question.explanation
          : null;
        const explanationText = inline ?? (fetched && fetched !== 'failed' ? fetched : null);
        const specialNote = deleted ? DELETED_QUESTION_NOTE : multipleAnswers ? MULTIPLE_ANSWERS_NOTE : null;
        const isOpen = open.has(index);

        const toggle = () => {
          setOpen(prev => {
            const next = new Set(prev);
            if (next.has(index)) next.delete(index); else next.add(index);
            return next;
          });
          // fetch on first open only when nothing is stored yet
          if (!isOpen && !explanationText && !specialNote && question.id && !loading) {
            onResetExplanation(question.id);
            onLoadExplanation(question.id);
          }
        };
        const retry = () => {
          if (!question.id) return;
          onResetExplanation(question.id);
          onLoadExplanation(question.id);
        };

        return (
          <li key={question.id || index} className="rs-q" data-outcome={outcome}>
            <div className="rs-q-head">
              <span className="rs-q-no">Q{index + 1}</span>
              <span className="rs-q-status" data-outcome={outcome}>
                {outcome === 'correct' ? <Check size={13} aria-hidden="true" /> : outcome === 'wrong' ? <X size={13} aria-hidden="true" /> : null}
                {OUTCOME_LABEL[outcome]}
              </span>
              {multipleAnswers && !deleted && <span className="rs-q-flag">More than one answer accepted</span>}
              <span className="rs-q-topic">
                {question.subject || 'General'}
                {question.topic ? <><ChevronRight size={12} aria-hidden="true" />{question.topic}</> : null}
              </span>
            </div>

            <div className="rs-q-text">
              <QuestionText text={question.question} hasImage={question.has_image} imageUrl={question.image_url} style={{ fontSize: 'inherit', lineHeight: 'inherit' }} />
            </div>

            <ul className="rs-opts">
              {Object.entries(question.options).map(([key, value]) => {
                const isRight = !deleted && isAcceptedAnswer(question, key);
                const isPick = selected === key;
                const state = isRight ? 'ok' : isPick ? 'no' : undefined;
                return (
                  <li key={key} data-state={state}>
                    <span className="rs-opt-key">{key}</span>
                    <span className="rs-opt-text"><OptionContent value={value} /></span>
                    <span className="rs-opt-tags">
                      {isRight && <em data-tone="ok">{multipleAnswers ? 'Accepted' : 'Correct'}</em>}
                      {isPick && <em data-tone={isRight ? 'ok' : 'no'}>Your answer</em>}
                    </span>
                  </li>
                );
              })}
            </ul>
            {outcome === 'skipped' && <p className="rs-q-note">You did not answer this one.</p>}
            {unverified && (
              <p className="rs-q-warn"><AlertTriangle size={14} aria-hidden="true" /> {unverified}</p>
            )}

            {specialNote ? (
              <p className="rs-q-official">
                <Info size={14} aria-hidden="true" />
                <span>
                  {specialNote}
                  {multipleAnswers && !deleted ? ` Accepted answers: ${formatAcceptedAnswerDetails(question)}.` : ''}
                </span>
              </p>
            ) : (
              <div className="rs-q-expl" data-open={isOpen || undefined}>
                <button type="button" className="rs-expl-toggle" aria-expanded={isOpen} onClick={toggle} disabled={loading && !isOpen}>
                  <Sparkles size={15} aria-hidden="true" />
                  {isOpen ? 'Hide explanation' : 'Show explanation'}
                  <ChevronDown size={16} className="rs-expl-chev" aria-hidden="true" />
                </button>
                {isOpen && (
                  loading ? (
                    <p className="rs-expl-state" role="status"><Spinner size={14} /> Getting the explanation…</p>
                  ) : explanationText ? (
                    <div className="rs-expl-body"><ExplanationSteps text={explanationText} /></div>
                  ) : fetched === 'failed' ? (
                    <p className="rs-expl-state" data-tone="error">
                      Could not load the explanation.
                      <button type="button" onClick={retry}><RefreshCw size={13} aria-hidden="true" /> Try again</button>
                    </p>
                  ) : !question.id ? (
                    <p className="rs-expl-state">No explanation for this question yet.</p>
                  ) : null
                )}
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}
