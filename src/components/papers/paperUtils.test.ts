import { describe, expect, it } from 'vitest';
import { difficultyShares, displayPaperName, durationLabel, paperBadge } from './paperUtils';

describe('displayPaperName', () => {
  it('tidies names written in capitals and keeps short forms', () => {
    expect(displayPaperName('APPSC AGRICULTURE OFFICER EXAM')).toBe('APPSC Agriculture Officer Exam');
    expect(displayPaperName('APPSC FSO PRELIMS')).toBe('APPSC FSO Prelims');
    expect(displayPaperName('APPSC DEPUTY EDUCATIONAL OFFICER PAPER 2')).toBe('APPSC Deputy Educational Officer Paper 2');
  });

  it('keeps small joining words lower case except at the start', () => {
    expect(displayPaperName('BOARD OF SECONDARY EDUCATION AND TRAINING')).toBe('Board of Secondary Education and Training');
  });

  it('leaves mixed names alone apart from stray capital words', () => {
    expect(displayPaperName('APPSC Assistant Tribal Welfare Officer GS-1')).toBe('APPSC Assistant Tribal Welfare Officer GS-1');
    expect(displayPaperName('APPSC Assistant Tribal Welfare Officer PAPER - 3')).toBe('APPSC Assistant Tribal Welfare Officer Paper 3');
    expect(displayPaperName('APPSC Assistant Tribal Welfare Officer PAPER -2')).toBe('APPSC Assistant Tribal Welfare Officer Paper 2');
    expect(displayPaperName('TSPSC Group 2 NCERT based')).toBe('TSPSC Group 2 NCERT based');
  });

  it('handles punctuation and roman numerals', () => {
    expect(displayPaperName('DRAUGHTSMAN GRADE-II (TECHNICAL ASSISTANT)')).toBe('Draughtsman Grade-II (Technical Assistant)');
  });
});

describe('paperBadge', () => {
  it('skips the board name', () => {
    expect(paperBadge('APPSC FSO PRELIMS', 'APPSC')).toBe('FP');
    expect(paperBadge('Group 2', 'TSPSC')).toBe('G2');
  });
  it('falls back to the first letters when only the board name is there', () => {
    expect(paperBadge('UPSC', 'UPSC')).toBe('U');
  });
});

describe('difficultyShares', () => {
  it('returns shares that add up to 100', () => {
    expect(difficultyShares({ Easy: 30, Medium: 100, Hard: 20 }, 150)).toEqual({ easy: 20, medium: 67, hard: 13 });
  });
  it('returns null without data', () => {
    expect(difficultyShares(undefined, 100)).toBeNull();
    expect(difficultyShares({ Easy: 1 }, 0)).toBeNull();
  });
});

describe('durationLabel', () => {
  it('formats minutes and hours', () => {
    expect(durationLabel(45 * 60)).toBe('45 min');
    expect(durationLabel(150 * 72)).toBe('3h');
    expect(durationLabel(100 * 72)).toBe('2h');
    expect(durationLabel(90 * 60)).toBe('1h 30m');
    expect(durationLabel(0)).toBe('');
  });
});
