import { describe, expect, it } from 'vitest';
import { preparationSummary } from './preparation';
import { getStats, localDateStr } from './stats';

describe('preparationSummary', () => {
  const now = new Date(2026, 9, 9, 0, 15);
  it('uses local calendar dates at midnight and crosses month boundaries', () => {
    const stats = getStats('preparation-calendar-test');
    const date = new Date(2026, 9, 1, 0, 15);
    stats.dailyActivity = { [localDateStr(date)]: 18, '2026-09-30': 10 };
    const result = preparationSummary(stats, 20, date);
    expect(result.answered).toBe(18);
    expect(result.sessionSize).toBe(2);
    expect(result.activeDays).toBe(2);
    expect(result.week[0].key).toBe('2026-09-25');
    expect(result.week[6].key).toBe('2026-10-01');
  });
  it('caps completed progress and handles corrupt saved goals', () => {
    const stats = getStats('preparation-goal-test');
    stats.dailyActivity = { [localDateStr(now)]: 30 };
    const result = preparationSummary(stats, NaN, now);
    expect(result.target).toBe(20);
    expect(result.remaining).toBe(0);
    expect(result.percent).toBe(100);
  });
  it('does not recommend weakness from tiny samples or already strong topics', () => {
    const stats = getStats('preparation-focus-test');
    stats.byTopic = {
      tiny: { subject: 'History', topic: 'Tiny', subtopic: '', correct: 0, total: 1 },
      strong: { subject: 'History', topic: 'Strong', subtopic: '', correct: 9, total: 10 },
    };
    expect(preparationSummary(stats, 20, now).focus).toBeUndefined();
    stats.byTopic.eligible = { subject: 'Polity', topic: 'Parliament', subtopic: '', correct: 2, total: 6 };
    expect(preparationSummary(stats, 20, now).focus?.topic).toBe('Parliament');
  });
});
