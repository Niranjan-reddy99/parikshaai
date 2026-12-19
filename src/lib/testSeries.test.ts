import { afterEach, describe, expect, it } from 'vitest';
import {
  clearLocalAnswers, formatClock, formatCountdown, formatDuration, formatMarks, formatTime,
  readLocalAnswers, seriesLabel, slugFromPath, writeLocalAnswers,
} from './testSeries';

describe('test series helpers', () => {
  afterEach(() => localStorage.clear());

  it('formats times in India time', () => {
    expect(formatTime('2027-01-04T03:30:00Z')).toBe('9:00 AM');
    expect(formatTime('2027-01-04T15:30:00Z')).toBe('9:00 PM');
  });

  it('formats durations, countdowns and the exam clock', () => {
    expect(formatDuration(150)).toBe('2 h 30 min');
    expect(formatDuration(120)).toBe('2 h');
    expect(formatDuration(45)).toBe('45 min');
    expect(formatCountdown(2 * 86400_000 + 4 * 3600_000)).toBe('2 d 4 h');
    expect(formatCountdown(3 * 3600_000 + 5 * 60_000)).toBe('3 h 05 min');
    expect(formatCountdown(12 * 60_000 + 4000)).toBe('12:04');
    expect(formatCountdown(-5)).toBe('00:00');
    expect(formatClock(7170_000)).toBe('1:59:30');
    expect(formatClock(570_000)).toBe('09:30');
  });

  it('shows marks without trailing zeros', () => {
    expect(formatMarks(2)).toBe('2');
    expect(formatMarks(1.34)).toBe('1.34');
    expect(formatMarks(0.5)).toBe('0.5');
  });

  it('reads a test slug from the address', () => {
    expect(slugFromPath('/test-series/appsc-group-2-mock-1')).toBe('appsc-group-2-mock-1');
    expect(slugFromPath('/test-series')).toBeNull();
    expect(slugFromPath('/test-series/Bad Slug')).toBeNull();
  });

  it('names the series', () => {
    expect(seriesLabel('appsc-group-1')).toBe('APPSC Group 1');
    expect(seriesLabel('nope')).toBe('');
  });

  it('keeps answers on the phone only for the same attempt', () => {
    writeLocalAnswers('m1', { deadline: 'D1', answers: { q1: 'A' }, marked: ['q2'], tabSwitches: 2 });
    expect(readLocalAnswers('m1', 'D1')).toEqual({ deadline: 'D1', answers: { q1: 'A' }, marked: ['q2'], tabSwitches: 2 });
    expect(readLocalAnswers('m1', 'D2')).toBeNull();
    clearLocalAnswers('m1');
    expect(readLocalAnswers('m1', 'D1')).toBeNull();
  });
});
