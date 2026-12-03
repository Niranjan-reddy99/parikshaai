import { describe, it, expect, vi } from 'vitest';

vi.mock('../supabase', () => ({ supabase: { auth: { getSession: vi.fn(async () => ({ data: { session: null } })) } } }));

import { readDailyInsight, saveDailyInsight, summariseDailyTen, type DailyInsight, type DailyTenResponse } from './daily';

function response(overrides: Partial<DailyTenResponse> = {}): DailyTenResponse {
  return {
    date: '2026-12-02', commission: 'APPSC', size: 10,
    questions: Array.from({ length: 10 }, (_, i) => ({ id: `q${i}` })),
    answered_ids: [], completed: false, streak: 0, ...overrides,
  };
}

describe('summariseDailyTen', () => {
  it('returns null while nothing has loaded', () => {
    expect(summariseDailyTen(null)).toBeNull();
  });

  it('counts answered and remaining questions', () => {
    expect(summariseDailyTen(response({ answered_ids: ['q0', 'q1', 'q2'], streak: 4 }))).toEqual({
      answered: 3, size: 10, remaining: 7, completed: false, streak: 4,
    });
  });

  it('treats a fully answered set as complete even before the server marks it', () => {
    const all = Array.from({ length: 10 }, (_, i) => `q${i}`);
    expect(summariseDailyTen(response({ answered_ids: all }))?.completed).toBe(true);
    expect(summariseDailyTen(response({ completed: true }))?.completed).toBe(true);
  });
});

describe('daily insight cache', () => {
  const insight: DailyInsight = {
    commission: 'APPSC', basis: 'today', answered_total: 10, today: [], subjects: [],
    weakest: { subject: 'Economy', correct: 0, total: 2, accuracy: 0 }, weakest_bank_count: 349,
  };

  it("returns today's insight for the same exam only", () => {
    localStorage.clear();
    saveDailyInsight('u1', insight);
    expect(readDailyInsight('u1', 'APPSC')?.weakest?.subject).toBe('Economy');
    expect(readDailyInsight('u1', 'TSPSC')).toBeNull();
    expect(readDailyInsight('u2', 'APPSC')).toBeNull();
  });

  it('ignores an insight saved on an earlier day', () => {
    localStorage.clear();
    localStorage.setItem('pyq_daily_insight:u1', JSON.stringify({ date: '2000-01-01', insight }));
    expect(readDailyInsight('u1', 'APPSC')).toBeNull();
  });
});
