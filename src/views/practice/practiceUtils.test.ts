import { describe, it, expect } from 'vitest';
import {
  getAvailablePracticeSubjects,
  getAvailablePracticeTopics,
  getPracticeProgress,
  getPracticeOptionState,
  getPracticeAnswerSummary,
  getPracticeSessionStats,
  DELETED_QUESTION_NOTE,
} from './practiceUtils';
import type { ExamOutline, Question } from '../../types';

const OUTLINE: ExamOutline = {
  exam_name: 'UPSC CSE', exam_year: 2023, total_count: 10,
  subjects: [
    { subject: 'Polity', count: 5, topics: [
      { topic: 'Fundamental Rights', count: 3, subtopics: [] },
      { topic: 'Parliament', count: 2, subtopics: [] },
    ] },
    { subject: 'History', count: 5, topics: [
      { topic: 'Ancient India', count: 5, subtopics: [] },
    ] },
  ],
};

function makeQuestion(overrides: Partial<Question> = {}): Question {
  return {
    id: 'q1', question: 'Q?', options: { A: 'a', B: 'b', C: 'c', D: 'd' },
    subject: 'Polity', topic: 'T', subtopic: '', difficulty: 'Easy',
    concept: '', type: 'mcq', year: 2023, exam: 'UPSC CSE',
    ...overrides,
  } as Question;
}

describe('getAvailablePracticeSubjects', () => {
  it('returns sorted subject names from the outline', () => {
    expect(getAvailablePracticeSubjects(OUTLINE)).toEqual(['History', 'Polity']);
  });

  it('returns an empty array for a null outline', () => {
    expect(getAvailablePracticeSubjects(null)).toEqual([]);
  });
});

describe('getAvailablePracticeTopics', () => {
  it('returns sorted topics for a specific subject', () => {
    expect(getAvailablePracticeTopics(OUTLINE, 'Polity')).toEqual(['Fundamental Rights', 'Parliament']);
  });

  it('returns all topics across subjects, sorted, for "All"', () => {
    expect(getAvailablePracticeTopics(OUTLINE, 'All')).toEqual(['Ancient India', 'Fundamental Rights', 'Parliament']);
  });

  it('returns an empty array for an unknown subject', () => {
    expect(getAvailablePracticeTopics(OUTLINE, 'Economy')).toEqual([]);
  });
});

describe('getPracticeProgress', () => {
  it('computes percentage complete as 1-indexed', () => {
    expect(getPracticeProgress(0, 10)).toBe(10);
    expect(getPracticeProgress(9, 10)).toBe(100);
  });

  it('prefers the real known total over the loaded batch size when larger', () => {
    // 20 loaded so far, but the real total for this filter is 92 — progress
    // should reflect the true total, not jump backward each time more loads.
    expect(getPracticeProgress(0, 20, 92)).toBeCloseTo((1 / 92) * 100);
    expect(getPracticeProgress(19, 20, 92)).toBeCloseTo((20 / 92) * 100);
  });

  it('falls back to the loaded batch size when the total is unknown or not larger', () => {
    expect(getPracticeProgress(0, 10, null)).toBe(10);
    expect(getPracticeProgress(0, 10, 10)).toBe(10);
    expect(getPracticeProgress(0, 10, 5)).toBe(10);
  });

  it('never exceeds 100%', () => {
    expect(getPracticeProgress(20, 20, 10)).toBe(100);
  });
});

describe('getPracticeOptionState', () => {
  const question = makeQuestion({ answer: 'B' });

  it('marks the selected option before answering', () => {
    expect(getPracticeOptionState(question, 'B', false, 'B')).toBe('selected');
    expect(getPracticeOptionState(question, 'A', false, 'B')).toBe('idle');
  });

  it('marks the correct option after answering', () => {
    expect(getPracticeOptionState(question, 'B', true, 'A')).toBe('correct');
  });

  it('marks the wrongly-selected option after answering', () => {
    expect(getPracticeOptionState(question, 'A', true, 'A')).toBe('wrong');
  });

  it('dims unrelated options after answering', () => {
    expect(getPracticeOptionState(question, 'C', true, 'A')).toBe('dim');
  });

  it('dims all but the selected option for a deleted question', () => {
    const deleted = makeQuestion({ answerStatus: 'deleted' });
    expect(getPracticeOptionState(deleted, 'A', true, 'A')).toBe('selected');
    expect(getPracticeOptionState(deleted, 'B', true, 'A')).toBe('dim');
  });
});

describe('getPracticeAnswerSummary', () => {
  it('shows the deleted-question note for a deleted question', () => {
    expect(getPracticeAnswerSummary(makeQuestion({ answerStatus: 'deleted' }))).toBe(DELETED_QUESTION_NOTE);
  });

  it('shows the accepted answer labels otherwise', () => {
    expect(getPracticeAnswerSummary(makeQuestion({ answer: 'B' }))).toBe('B');
  });

  it('shows an em dash when there is no accepted answer at all', () => {
    expect(getPracticeAnswerSummary(makeQuestion({ answer: undefined }))).toBe('—');
  });
});

describe('getPracticeSessionStats', () => {
  it('computes correct/incorrect/accuracy/xp from a session', () => {
    const stats = getPracticeSessionStats([
      { selected: 'A', correct: true },
      { selected: 'B', correct: false },
      { selected: 'C', correct: true },
      null,
    ]);
    expect(stats).toEqual({ correct: 2, incorrect: 1, answered: 3, accuracy: 67, xpEarned: 22 });
  });

  it('ignores answers flagged as ignored', () => {
    const stats = getPracticeSessionStats([
      { selected: 'A', correct: true },
      { selected: 'B', correct: false, ignored: true },
    ]);
    expect(stats).toEqual({ correct: 1, incorrect: 0, answered: 1, accuracy: 100, xpEarned: 10 });
  });

  it('is all zero for an empty session', () => {
    expect(getPracticeSessionStats([])).toEqual({ correct: 0, incorrect: 0, answered: 0, accuracy: 0, xpEarned: 0 });
  });
});

describe('getSubjectResults', () => {
  it('groups answers by subject, weakest first, skipping unanswered and deleted questions', async () => {
    const { getSubjectResults } = await import('./practiceUtils');
    const questions = [
      { subject: 'Polity' }, { subject: 'Polity' }, { subject: 'Economy' },
      { subject: 'Economy' }, { subject: 'History' }, { subject: '' },
    ];
    const answers = [
      { selected: 'A', correct: true }, { selected: 'B', correct: true },
      { selected: 'A', correct: false }, { selected: 'C', correct: true },
      null, { selected: 'D', correct: false, ignored: true },
    ];
    expect(getSubjectResults(questions, answers)).toEqual([
      { subject: 'Economy', correct: 1, total: 2, accuracy: 50 },
      { subject: 'Polity', correct: 2, total: 2, accuracy: 100 },
    ]);
  });
});

describe('isPracticeSessionComplete', () => {
  it('is complete only when every loaded question is answered and nothing more can load', async () => {
    const { isPracticeSessionComplete } = await import('./practiceUtils');
    const done = [{ selected: 'A', correct: true }, { selected: 'B', correct: false }];
    expect(isPracticeSessionComplete(2, done, false)).toBe(true);
    expect(isPracticeSessionComplete(2, done, true)).toBe(false);
    expect(isPracticeSessionComplete(2, [done[0], null], false)).toBe(false);
    expect(isPracticeSessionComplete(0, [], false)).toBe(false);
  });
});
