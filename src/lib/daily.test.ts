import { describe, it, expect, vi } from 'vitest';

vi.mock('../supabase', () => ({ supabase: { auth: { getSession: vi.fn(async () => ({ data: { session: null } })) } } }));

import { summariseDailyTen, type DailyTenResponse } from './daily';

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
