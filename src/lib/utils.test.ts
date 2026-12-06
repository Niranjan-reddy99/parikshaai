import { describe, it, expect } from 'vitest';
import { cn, formatTime, normalizeSubject, MAIN_SUBJECTS, subjectGroup, subjectGroupOrder, matchesSubjectFilter } from './utils';

describe('cn', () => {
  it('merges class names and resolves tailwind conflicts', () => {
    expect(cn('px-2', 'px-4')).toBe('px-4');
  });

  it('drops falsy values', () => {
    expect(cn('a', false, null, undefined, 'b')).toBe('a b');
  });
});

describe('formatTime', () => {
  it('formats seconds under a minute', () => {
    expect(formatTime(5)).toBe('00:05');
  });

  it('formats minutes and seconds', () => {
    expect(formatTime(125)).toBe('02:05');
  });

  it('formats hours when present', () => {
    expect(formatTime(3661)).toBe('1:01:01');
  });

  it('formats zero', () => {
    expect(formatTime(0)).toBe('00:00');
  });
});

describe('normalizeSubject', () => {
  it('keeps Agriculture and Education as their own subjects', () => {
    // 'agriculture' contains 'culture', which used to send it to History.
    expect(normalizeSubject('Agriculture')).toBe('Agriculture');
    expect(normalizeSubject('Education & Pedagogy')).toBe('Education & Pedagogy');
    expect(normalizeSubject('Art & Culture')).toBe('History');
  });

  it.each([
    ['Indian Polity', 'Polity'],
    ['Constitution of India', 'Polity'],
    ['Medieval History', 'History'],
    ['Environment & Ecology', 'Environment'],
    ['Geography of India', 'Geography'],
    ['Indian Economy', 'Economy'],
    ['Science & Technology', 'Science & Technology'],
    ['Current Affairs', 'Current Affairs'],
    ['English Grammar', 'English'],
    ['Logical Reasoning', 'Reasoning & Aptitude'],
    ['Social Issues', 'Social Issues'],
    ['General Knowledge', 'General Knowledge'],
  ])('maps %s -> %s', (input, expected) => {
    expect(normalizeSubject(input)).toBe(expected);
  });

  it('falls back to the text before a slash when nothing matches a known keyword', () => {
    expect(normalizeSubject('Telugu/Paper')).toBe('Telugu');
  });

  it('returns the trimmed input unchanged when there is no slash and no keyword match', () => {
    expect(normalizeSubject('Telugu Paper')).toBe('Telugu Paper');
  });

  it('falls back to General Knowledge for empty input', () => {
    expect(normalizeSubject('')).toBe('General Knowledge');
  });
});

describe('subjectGroup', () => {
  it('keeps the nine main subjects', () => {
    for (const s of MAIN_SUBJECTS) expect(subjectGroup(s)).toBe(s);
    expect(subjectGroup('polity')).toBe('Polity');
    expect(subjectGroup('Science & Tech')).toBe('Science & Technology');
  });
  it('puts every other or missing subject under Others', () => {
    for (const s of ['General Knowledge', 'Agriculture', 'Education & Pedagogy', 'Social Issues', '', null, undefined]) {
      expect(subjectGroup(s)).toBe('Others');
    }
  });
  it('orders main subjects first, Others last', () => {
    expect(subjectGroupOrder('Polity')).toBe(0);
    expect(subjectGroupOrder('Current Affairs')).toBe(6);
    expect(subjectGroupOrder('English Language')).toBe(9);
    expect(subjectGroupOrder('Others')).toBe(10);
  });
  it('matches a question to its chip', () => {
    expect(matchesSubjectFilter('Agriculture', 'Others')).toBe(true);
    expect(matchesSubjectFilter('Agriculture', 'Agriculture')).toBe(true);
    expect(matchesSubjectFilter('Polity', 'Others')).toBe(false);
    expect(matchesSubjectFilter('Polity', 'All')).toBe(true);
  });
});
