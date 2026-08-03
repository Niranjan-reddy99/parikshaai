import { describe, it, expect } from 'vitest';
import { parseExamName, KNOWN_COMMISSIONS, COMMISSION_FULL_NAMES } from './examUtils';

describe('parseExamName', () => {
  it('splits a known commission prefix from the exam type', () => {
    expect(parseExamName('UPSC CSE Prelims 2023')).toEqual({ commission: 'UPSC', examType: 'CSE Prelims 2023' });
  });

  it('matches commission case-insensitively but returns it uppercased', () => {
    expect(parseExamName('upsc cse prelims')).toEqual({ commission: 'UPSC', examType: 'cse prelims' });
  });

  it('defaults examType to General when nothing follows the commission', () => {
    expect(parseExamName('SSC')).toEqual({ commission: 'SSC', examType: 'General' });
  });

  it('falls back to the first word as commission when no known prefix matches', () => {
    expect(parseExamName('Random Exam Name')).toEqual({ commission: 'RANDOM', examType: 'Exam Name' });
  });

  it('falls back to the whole trimmed string when there is only one word', () => {
    expect(parseExamName('SomeExam')).toEqual({ commission: 'SOMEEXAM', examType: 'General' });
  });

  it('handles empty input', () => {
    expect(parseExamName('')).toEqual({ commission: '', examType: 'General' });
  });
});

describe('exam metadata tables', () => {
  it('every known commission has a full name entry', () => {
    for (const commission of KNOWN_COMMISSIONS) {
      expect(COMMISSION_FULL_NAMES[commission], `missing full name for ${commission}`).toBeTruthy();
    }
  });
});
