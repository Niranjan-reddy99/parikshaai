import { BookOpen, CheckCircle2, MinusCircle, XCircle } from 'lucide-react';
import { motion } from 'motion/react';
import { C } from '../../lib/tokens';
import { Spinner } from '../../components/ui/Spinner';
import { QuestionText } from '../../lib/QuestionText';
import { StructuredExplanation } from '../../components/StructuredExplanation';
import { diagramPlainLabel } from '../../lib/DiagramBlock';
import {
  formatAcceptedAnswerDetails,
  getAcceptedAnswers,
  isAcceptedAnswer,
  isDeletedQuestion,
} from '../../lib/questionAnswers';
import {
  BLOCKED_EXPLANATION,
  DELETED_QUESTION_NOTE,
  MULTIPLE_ANSWERS_NOTE,
} from '../practice/practiceUtils';
import { type Question } from '../../types';

interface ResultsQuestionReviewProps {
  questions: Question[];
  answers: Record<number, string>;
  explanations: Record<string, string>;
  loadingExp: Set<string>;
  onLoadExplanation: (questionId: string) => void;
  onResetExplanation: (questionId: string) => void;
}

export function ResultsQuestionReview({
  questions,
  answers,
  explanations,
  loadingExp,
  onLoadExplanation,
  onResetExplanation,
}: ResultsQuestionReviewProps) {
  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }}>
      <div style={{ fontSize: 13, fontWeight: 700, color: C.text, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 12 }}>
        Question Review
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {questions.map((question, index) => {
          const deleted = isDeletedQuestion(question);
          const selectedAnswer = answers[index] || '';
          const acceptedAnswers = getAcceptedAnswers(question);
          const multipleAnswers = acceptedAnswers.length > 1;
          const isCorrect = !deleted && !!selectedAnswer && isAcceptedAnswer(question, selectedAnswer);
          const isAttempted = !!answers[index];
          const borderColor = deleted ? C.blue : isCorrect ? '#00af9b' : isAttempted ? C.danger : C.border;
          const Icon = deleted ? MinusCircle : isCorrect ? CheckCircle2 : isAttempted ? XCircle : MinusCircle;
          const expText = question.id ? explanations[question.id] : undefined;
          const isLoadingThisExp = question.id ? loadingExp.has(question.id) : false;
          const specialExplanation = deleted
            ? DELETED_QUESTION_NOTE
            : multipleAnswers
              ? MULTIPLE_ANSWERS_NOTE
              : null;
          const hasExplanationInline = !!(
            question.explanation &&
            question.explanation.length > 5 &&
            question.explanation !== BLOCKED_EXPLANATION &&
            question.explanation !== DELETED_QUESTION_NOTE &&
            question.explanation !== MULTIPLE_ANSWERS_NOTE
          );
          const answerStateLabel = deleted
            ? 'Deleted In Key'
            : isCorrect
              ? 'Correct'
              : isAttempted
                ? 'Wrong'
                : 'Skipped';

          return (
            <div className="results-review-card" key={index} style={{ background: C.surface, border: `1px solid ${C.border}`, borderLeft: `3px solid ${borderColor}`, borderRadius: 12, padding: '14px 16px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, marginBottom: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 11, color: C.textTert }}>
                    Q{index + 1} · {question.subject || 'Untagged'} · {question.topic || 'General'}
                  </span>
                  {multipleAnswers && !deleted ? (
                    <span style={{ padding: '2px 8px', borderRadius: 999, background: 'rgba(37,99,235,0.12)', color: C.blue, fontSize: 10, fontWeight: 700 }}>
                      Multi-answer
                    </span>
                  ) : null}
                  {deleted ? (
                    <span style={{ padding: '2px 8px', borderRadius: 999, background: 'rgba(37,99,235,0.12)', color: C.blue, fontSize: 10, fontWeight: 700 }}>
                      Deleted in key
                    </span>
                  ) : null}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0, fontSize: 11, fontWeight: 700, color: deleted ? C.blue : isCorrect ? '#00af9b' : isAttempted ? C.danger : C.textTert }}>
                  <Icon style={{ width: 13, height: 13 }} />
                  {answerStateLabel}
                </div>
              </div>

              <div className="results-question-text" style={{ fontSize: 13, color: C.text, marginBottom: 10, lineHeight: 1.6 }}>
                <QuestionText
                  text={question.question}
                  hasImage={question.has_image}
                  imageUrl={question.image_url}
                  style={{ fontSize: 13, color: C.text, lineHeight: 1.6 }}
                />
              </div>

              <div className="results-answer-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 8 }}>
                <div style={{
                  padding: '10px 12px',
                  borderRadius: 10,
                  background: deleted ? C.blueDim : isAttempted && !isCorrect ? C.dangerDim : C.bg,
                  border: `1px solid ${deleted ? C.blue + '30' : isAttempted && !isCorrect ? C.danger + '40' : C.border}`,
                }}>
                  <p style={{ fontSize: 9, fontWeight: 700, color: C.textTert, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 4 }}>Your Answer</p>
                  <p style={{ fontSize: 12, fontWeight: 700, color: deleted ? C.blue : isCorrect ? '#00af9b' : isAttempted ? C.danger : C.textTert }}>
                    {selectedAnswer ? `${selectedAnswer}: ${diagramPlainLabel(question.options[selectedAnswer as keyof typeof question.options])}` : 'Not attempted'}
                  </p>
                </div>
                <div style={{ padding: '10px 12px', borderRadius: 10, background: deleted ? C.blueDim : C.successDim, border: deleted ? '1px solid rgba(37,99,235,0.2)' : '1px solid rgba(0,175,155,0.25)' }}>
                  <p style={{ fontSize: 9, fontWeight: 700, color: deleted ? C.blue : '#00af9b', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 4 }}>
                    {deleted ? 'Official Status' : multipleAnswers ? 'Accepted Answers' : 'Correct Answer'}
                  </p>
                  <p style={{ fontSize: 12, fontWeight: 700, color: deleted ? C.blue : '#059669' }}>
                    {deleted
                      ? DELETED_QUESTION_NOTE
                      : multipleAnswers
                        ? formatAcceptedAnswerDetails(question)
                        : question.answer
                          ? `${question.answer}: ${diagramPlainLabel(question.options[question.answer as keyof typeof question.options])}`
                          : '—'}
                  </p>
                </div>
              </div>

              {!deleted && question.answerStatus === 'ai_inferred' && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '7px 10px', borderRadius: 8, background: 'var(--warn-soft)', border: '1px solid rgba(212,138,23,0.25)', marginBottom: 8 }}>
                  <span style={{ fontSize: 12 }}>⚠️</span>
                  <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--warn)' }}>AI-inferred answer — no official key available for this paper. Please verify with the official key before relying on this.</span>
                </div>
              )}

              {specialExplanation ? (
                <div style={{ padding: '10px 12px', borderRadius: 10, background: C.blueDim, border: `1px solid ${C.blue}20` }}>
                  <p style={{ fontSize: 11, color: C.textSec, lineHeight: 1.6 }}>
                    {specialExplanation}
                    {multipleAnswers && !deleted ? ` Accepted answers: ${formatAcceptedAnswerDetails(question)}.` : ''}
                  </p>
                </div>
              ) : hasExplanationInline ? (
                <div style={{ padding: '10px 12px', borderRadius: 10, background: C.blueDim, border: `1px solid ${C.blue}20` }}>
                  <StructuredExplanation text={question.explanation!} compact />
                </div>
              ) : expText !== undefined && expText !== 'failed' ? (
                <div style={{ padding: '10px 12px', borderRadius: 10, background: C.blueDim, border: `1px solid ${C.blue}20` }}>
                  <StructuredExplanation text={expText} compact />
                </div>
              ) : question.id ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <button
                    onClick={() => {
                      onResetExplanation(question.id);
                      onLoadExplanation(question.id);
                    }}
                    disabled={isLoadingThisExp}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      padding: '6px 12px',
                      background: C.bg,
                      border: `1px solid ${C.border}`,
                      borderRadius: 8,
                      fontSize: 11,
                      fontWeight: 600,
                      color: C.textSec,
                      cursor: isLoadingThisExp ? 'default' : 'pointer',
                      opacity: isLoadingThisExp ? 0.6 : 1,
                    }}
                  >
                    {isLoadingThisExp
                      ? <><Spinner size={11} /> Generating...</>
                      : <><BookOpen style={{ width: 11, height: 11 }} /> {expText === 'failed' ? 'Retry Explanation' : 'Show Explanation'}</>}
                  </button>
                  {expText === 'failed' && <span style={{ fontSize: 11, color: C.danger }}>Failed to load</span>}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </motion.div>
  );
}
