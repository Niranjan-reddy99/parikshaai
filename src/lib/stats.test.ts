import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { getStats, updateStats, xpToLevel } from './stats';

const UID = 'test-uid';

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('getStats', () => {
  it('returns an empty stats object when nothing is stored', () => {
    const stats = getStats(UID);
    expect(stats.totalAnswered).toBe(0);
    expect(stats.bySubject).toEqual({});
    expect(stats.recentAttempts).toEqual([]);
  });

  it('returns empty defaults when the stored value is corrupt JSON', () => {
    localStorage.setItem(`pyq_stats_${UID}`, 'not-json');
    const stats = getStats(UID);
    expect(stats.totalAnswered).toBe(0);
  });
});

describe('updateStats', () => {
  it('increments subject and total counters and awards XP', () => {
    const stats = updateStats(UID, 'Polity', 'Fundamental Rights', 'Some question text', true, Date.now());
    expect(stats.totalAnswered).toBe(1);
    expect(stats.bySubject['Polity']).toEqual({ correct: 1, total: 1 });
    expect(stats.xp).toBe(10);
  });

  it('awards fewer XP for a wrong answer', () => {
    const stats = updateStats(UID, 'Polity', 'Fundamental Rights', 'Q', false, Date.now());
    expect(stats.xp).toBe(2);
    expect(stats.bySubject['Polity']).toEqual({ correct: 0, total: 1 });
  });

  it('tracks per-topic accuracy keyed by subject::topic', () => {
    updateStats(UID, 'Polity', 'Fundamental Rights', 'Q1', true, Date.now());
    const stats = updateStats(UID, 'Polity', 'Fundamental Rights', 'Q2', false, Date.now());
    expect(stats.byTopic['Polity::Fundamental Rights']).toEqual({
      subject: 'Polity', topic: 'Fundamental Rights', subtopic: '', correct: 1, total: 2,
    });
  });

  it('tracks pattern accuracy only when a pattern_tag is provided', () => {
    const stats = updateStats(UID, 'Polity', 'T', 'Q', true, Date.now(), undefined, 'trap-elimination');
    expect(stats.byPattern['trap-elimination']).toEqual({ correct: 1, total: 1 });
  });

  it('persists to localStorage so a later getStats call sees it', () => {
    updateStats(UID, 'Polity', 'T', 'Q', true, Date.now());
    const reloaded = getStats(UID);
    expect(reloaded.totalAnswered).toBe(1);
  });

  it('keeps only the last 20 recent attempts, most recent first', () => {
    for (let i = 0; i < 25; i++) {
      updateStats(UID, 'Polity', 'T', `Question number ${i}`, true, Date.now());
    }
    const stats = getStats(UID);
    expect(stats.recentAttempts).toHaveLength(20);
    expect(stats.recentAttempts[0].q).toBe('Question number 24');
  });

  it('truncates the recorded question text to 90 characters', () => {
    const longText = 'x'.repeat(200);
    const stats = updateStats(UID, 'Polity', 'T', longText, true, Date.now());
    expect(stats.recentAttempts[0].q).toHaveLength(90);
  });

  describe('streak counting', () => {
    it('starts a streak at 1 on the first attempt', () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2024-01-10T10:00:00Z'));
      const stats = updateStats(UID, 'Polity', 'T', 'Q', true, Date.now());
      expect(stats.streak).toBe(1);
    });

    it('increments the streak on a consecutive day', () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2024-01-10T10:00:00Z'));
      updateStats(UID, 'Polity', 'T', 'Q1', true, Date.now());

      vi.setSystemTime(new Date('2024-01-11T09:00:00Z'));
      const stats = updateStats(UID, 'Polity', 'T', 'Q2', true, Date.now());
      expect(stats.streak).toBe(2);
    });

    it('resets the streak to 1 after a missed day', () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2024-01-10T10:00:00Z'));
      updateStats(UID, 'Polity', 'T', 'Q1', true, Date.now());

      vi.setSystemTime(new Date('2024-01-13T09:00:00Z')); // skipped the 11th and 12th
      const stats = updateStats(UID, 'Polity', 'T', 'Q2', true, Date.now());
      expect(stats.streak).toBe(1);
    });

    it('does not double-count the streak for a second attempt on the same day', () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2024-01-10T10:00:00Z'));
      updateStats(UID, 'Polity', 'T', 'Q1', true, Date.now());
      const stats = updateStats(UID, 'Polity', 'T', 'Q2', true, Date.now());
      expect(stats.streak).toBe(1);
    });
  });

  it('records daily activity counts keyed by ISO date', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2024-01-10T10:00:00Z'));
    updateStats(UID, 'Polity', 'T', 'Q1', true, Date.now());
    const stats = updateStats(UID, 'Polity', 'T', 'Q2', true, Date.now());
    expect(stats.dailyActivity['2024-01-10']).toBe(2);
  });
});

describe('xpToLevel', () => {
  it('starts at level 1 (Novice) for zero XP', () => {
    expect(xpToLevel(0)).toEqual({ level: 1, levelName: 'Novice', xpNext: 500 });
  });

  it('advances a level exactly at each threshold', () => {
    expect(xpToLevel(500).levelName).toBe('Aspirant');
    expect(xpToLevel(1200).levelName).toBe('Scholar');
    expect(xpToLevel(2500).levelName).toBe('Expert');
  });

  it('stays just below a threshold at the previous level', () => {
    expect(xpToLevel(499).levelName).toBe('Novice');
  });

  it('reaches Champion at the top threshold and keeps extending xpNext beyond it', () => {
    // Regression test: the loop that picks `level` used to stop one index
    // short (`i < thresholds.length - 1`), so the last threshold (20000,
    // "Champion") was never actually checked — anyone at or above 10,000 XP
    // was permanently stuck reporting "Legend" with xpNext frozen at 20000,
    // even past 20,000 XP. Fixed to check every threshold.
    expect(xpToLevel(20000)).toEqual({ level: 7, levelName: 'Champion', xpNext: 21000 });
    expect(xpToLevel(25000)).toEqual({ level: 7, levelName: 'Champion', xpNext: 26000 });
  });
});
