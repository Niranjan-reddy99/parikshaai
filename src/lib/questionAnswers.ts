import { type Question } from '../types';

const VALID_ANSWER = new Set(['A', 'B', 'C', 'D']);

function normalizeAnswerArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return Array.from(
    new Set(
      value
        .map((item) => String(item || '').trim().toUpperCase())
        .filter((item) => VALID_ANSWER.has(item))
    )
  );
}

export function getAcceptedAnswers(question: Partial<Question> | null | undefined): string[] {
  const fromArray = normalizeAnswerArray(question?.answers);
  if (fromArray.length) return fromArray;
  const single = String(question?.answer || '').trim().toUpperCase();
  return VALID_ANSWER.has(single) ? [single] : [];
}

export function getPrimaryAcceptedAnswer(question: Partial<Question> | null | undefined): string {
  return getAcceptedAnswers(question)[0] || '';
}

export function hasMultipleAcceptedAnswers(question: Partial<Question> | null | undefined): boolean {
  return getAcceptedAnswers(question).length > 1;
}

export function isDeletedQuestion(question: Partial<Question> | null | undefined): boolean {
  return String(question?.answerStatus || '').trim().toLowerCase() === 'deleted';
}

/**
 * A caution shown with the answer when it was not checked against an official key:
 * 'ai_inferred' answers were worked out by AI, 'unknown' ones came from an
 * unofficial source. Returns null for officially verified answers.
 */
export function getUnverifiedAnswerNote(question: Partial<Question> | null | undefined): string | null {
  const status = String(question?.answerStatus || '').trim().toLowerCase();
  if (status === 'ai_inferred') {
    return 'AI-worked answer. No official key is available for this paper, so please double-check before relying on it.';
  }
  if (status === 'unknown') {
    return 'Answer from an unofficial source. It has not been checked against the official key yet, so please double-check before relying on it.';
  }
  return null;
}

export function isAcceptedAnswer(question: Partial<Question> | null | undefined, optionKey: string): boolean {
  return getAcceptedAnswers(question).includes(String(optionKey || '').trim().toUpperCase());
}

export function formatAcceptedAnswerLabels(question: Partial<Question> | null | undefined): string {
  return getAcceptedAnswers(question).join(', ');
}

export function formatAcceptedAnswerDetails(question: Partial<Question> | null | undefined): string {
  const answers = getAcceptedAnswers(question);
  if (!answers.length) return '—';
  const options = question?.options || { A: '', B: '', C: '', D: '' };
  return answers
    .map((key) => `${key}: ${options[key as keyof typeof options] || ''}`.trim())
    .join('  |  ');
}
