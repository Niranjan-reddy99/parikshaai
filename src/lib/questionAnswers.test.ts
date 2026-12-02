import { describe, it, expect } from 'vitest';
import {
  getAcceptedAnswers,
  getPrimaryAcceptedAnswer,
  hasMultipleAcceptedAnswers,
  isDeletedQuestion,
  isAcceptedAnswer,
  formatAcceptedAnswerLabels,
  formatAcceptedAnswerDetails,
} from './questionAnswers';

describe('getAcceptedAnswers', () => {
  it('prefers the answers array when present', () => {
    expect(getAcceptedAnswers({ answers: ['A', 'C'], answer: 'B' })).toEqual(['A', 'C']);
  });

  it('falls back to the single answer field', () => {
    expect(getAcceptedAnswers({ answer: 'b' })).toEqual(['B']);
  });

  it('normalizes case and dedupes the answers array', () => {
    expect(getAcceptedAnswers({ answers: ['a', 'A', 'c'] })).toEqual(['A', 'C']);
  });

  it('filters out invalid entries from the answers array', () => {
    expect(getAcceptedAnswers({ answers: ['A', 'Z', '', 'E'] })).toEqual(['A']);
  });

  it('returns empty for a null/undefined question', () => {
    expect(getAcceptedAnswers(null)).toEqual([]);
    expect(getAcceptedAnswers(undefined)).toEqual([]);
  });

  it('returns empty when neither field has a valid answer', () => {
    expect(getAcceptedAnswers({ answer: 'Z' })).toEqual([]);
    expect(getAcceptedAnswers({})).toEqual([]);
  });
});

describe('getPrimaryAcceptedAnswer', () => {
  it('returns the first accepted answer', () => {
    expect(getPrimaryAcceptedAnswer({ answers: ['B', 'C'] })).toBe('B');
  });

  it('returns empty string when there is no accepted answer', () => {
    expect(getPrimaryAcceptedAnswer({})).toBe('');
  });
});

describe('hasMultipleAcceptedAnswers', () => {
  it('is true for 2+ accepted answers', () => {
    expect(hasMultipleAcceptedAnswers({ answers: ['A', 'B'] })).toBe(true);
  });

  it('is false for a single accepted answer', () => {
    expect(hasMultipleAcceptedAnswers({ answer: 'A' })).toBe(false);
  });

  it('is false for no accepted answers', () => {
    expect(hasMultipleAcceptedAnswers({})).toBe(false);
  });
});

describe('isDeletedQuestion', () => {
  it('matches answerStatus "deleted" case-insensitively', () => {
    expect(isDeletedQuestion({ answerStatus: 'Deleted' })).toBe(true);
    expect(isDeletedQuestion({ answerStatus: 'DELETED' })).toBe(true);
  });

  it('is false for any other status', () => {
    expect(isDeletedQuestion({ answerStatus: 'verified' })).toBe(false);
    expect(isDeletedQuestion({})).toBe(false);
  });
});

describe('isAcceptedAnswer', () => {
  it('checks membership against the accepted answers, case-insensitively', () => {
    const q = { answers: ['A', 'C'] };
    expect(isAcceptedAnswer(q, 'a')).toBe(true);
    expect(isAcceptedAnswer(q, 'B')).toBe(false);
  });
});

describe('formatAcceptedAnswerLabels', () => {
  it('joins multiple accepted answers with a comma', () => {
    expect(formatAcceptedAnswerLabels({ answers: ['A', 'C'] })).toBe('A, C');
  });

  it('returns an empty string when there are none', () => {
    expect(formatAcceptedAnswerLabels({})).toBe('');
  });
});

describe('formatAcceptedAnswerDetails', () => {
  const options = { A: 'Delhi', B: 'Mumbai', C: 'Chennai', D: 'Kolkata' };

  it('formats a single answer with its option text', () => {
    expect(formatAcceptedAnswerDetails({ answer: 'A', options })).toBe('A: Delhi');
  });

  it('formats multiple answers separated by a pipe', () => {
    expect(formatAcceptedAnswerDetails({ answers: ['A', 'C'], options })).toBe('A: Delhi  |  C: Chennai');
  });

  it('returns an em dash when there are no accepted answers', () => {
    expect(formatAcceptedAnswerDetails({})).toBe('—');
  });
});

describe('getUnverifiedAnswerNote', () => {
  it('cautions students about AI-worked and unofficial answers only', async () => {
    const { getUnverifiedAnswerNote } = await import('./questionAnswers');
    expect(getUnverifiedAnswerNote({ answerStatus: 'unknown' })).toMatch(/unofficial source/);
    expect(getUnverifiedAnswerNote({ answerStatus: 'ai_inferred' })).toMatch(/AI-worked/);
    expect(getUnverifiedAnswerNote({ answerStatus: 'verified' })).toBeNull();
    expect(getUnverifiedAnswerNote({ answerStatus: 'deleted' })).toBeNull();
    expect(getUnverifiedAnswerNote(null)).toBeNull();
  });
});
