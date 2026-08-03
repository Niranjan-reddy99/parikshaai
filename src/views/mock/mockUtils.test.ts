import { describe, it, expect } from 'vitest';
import { getMockAnsweredCount, getMockMarkedCount, getMockTotalCount, getMockTimerState } from './mockUtils';

describe('getMockAnsweredCount', () => {
  it('counts the number of answered questions', () => {
    expect(getMockAnsweredCount({ 0: 'A', 1: 'B', 5: 'C' })).toBe(3);
  });

  it('is zero for no answers', () => {
    expect(getMockAnsweredCount({})).toBe(0);
  });
});

describe('getMockMarkedCount', () => {
  it('counts only truthy marked entries', () => {
    expect(getMockMarkedCount({ 0: true, 1: false, 3: true })).toBe(2);
  });

  it('is zero when undefined or empty', () => {
    expect(getMockMarkedCount(undefined)).toBe(0);
    expect(getMockMarkedCount({})).toBe(0);
  });
});

describe('getMockTotalCount', () => {
  it('prefers the server-reported total when present', () => {
    expect(getMockTotalCount(100, 20)).toBe(100);
  });

  it('falls back to the loaded count when totalCount is falsy', () => {
    expect(getMockTotalCount(undefined, 20)).toBe(20);
    expect(getMockTotalCount(0, 20)).toBe(20);
  });
});

describe('getMockTimerState', () => {
  it('is critical under 5 minutes', () => {
    const state = getMockTimerState(299);
    expect(state.timerCritical).toBe(true);
    expect(state.timerWarn).toBe(true);
  });

  it('is warn (not critical) between 5 and 10 minutes', () => {
    const state = getMockTimerState(599);
    expect(state.timerCritical).toBe(false);
    expect(state.timerWarn).toBe(true);
  });

  it('is neither warn nor critical at 10+ minutes', () => {
    const state = getMockTimerState(600);
    expect(state.timerCritical).toBe(false);
    expect(state.timerWarn).toBe(false);
  });
});
