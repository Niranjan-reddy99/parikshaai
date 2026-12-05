import { describe, expect, it } from 'vitest';
import { computeParikshaScore, SCORE_MAX, SCORE_MIN } from './parikshaScore';
import { localDateStr } from './stats';

const NOW = new Date('2026-12-05T10:00:00');

function daysAgo(n: number) {
  const d = new Date(NOW);
  d.setDate(d.getDate() - n);
  return localDateStr(d);
}

describe('computeParikshaScore', () => {
  it('gives the minimum score to a student with no practice', () => {
    const result = computeParikshaScore({ bySubject: {}, dailyActivity: {} }, NOW);
    expect(result.score).toBe(SCORE_MIN);
    expect(result.band).toBe('Just starting');
    expect(result.parts.find(p => p.key === 'accuracy')?.detail).toBe('No answers yet');
  });

  it('handles missing stats', () => {
    expect(computeParikshaScore(null, NOW).score).toBe(SCORE_MIN);
  });

  it('gives the maximum score for perfect, broad, daily, high-volume practice', () => {
    const subjects = ['History', 'Polity', 'Geography', 'Economy', 'Science', 'Environment', 'Current Affairs'];
    const bySubject = Object.fromEntries(subjects.map(name => [name, { correct: 150, total: 150 }]));
    const dailyActivity = Object.fromEntries(Array.from({ length: 14 }, (_, i) => [daysAgo(i), 20]));
    const result = computeParikshaScore({ bySubject, dailyActivity }, NOW);
    expect(result.score).toBe(SCORE_MAX);
    expect(result.band).toBe('Exam-ready');
  });

  it('only partly counts accuracy until 20 answers', () => {
    const few = computeParikshaScore({ bySubject: { Polity: { correct: 5, total: 5 } }, dailyActivity: {} }, NOW);
    expect(few.parts.find(p => p.key === 'accuracy')?.value).toBe(25);
    expect(few.tip).toMatch(/Answer 20 questions/);
  });

  it('counts a subject as covered at 10 answers, matching names loosely', () => {
    const result = computeParikshaScore({
      bySubject: { 'Indian Polity & Governance': { correct: 6, total: 10 }, 'Art and Culture': { correct: 4, total: 9 } },
      dailyActivity: {},
    }, NOW);
    expect(result.parts.find(p => p.key === 'coverage')?.detail).toBe('1 of 7 subjects');
  });

  it('counts practice days in the last 14 days only', () => {
    const result = computeParikshaScore({
      bySubject: { Polity: { correct: 10, total: 20 } },
      dailyActivity: { [daysAgo(0)]: 5, [daysAgo(13)]: 3, [daysAgo(14)]: 9 },
    }, NOW);
    expect(result.parts.find(p => p.key === 'consistency')?.detail).toBe('2 of last 14 days');
  });

  it('scores higher with more accuracy, all else equal', () => {
    const base = { dailyActivity: { [daysAgo(0)]: 5 } };
    const low = computeParikshaScore({ ...base, bySubject: { Polity: { correct: 10, total: 40 } } }, NOW);
    const high = computeParikshaScore({ ...base, bySubject: { Polity: { correct: 35, total: 40 } } }, NOW);
    expect(high.score).toBeGreaterThan(low.score);
  });
});
