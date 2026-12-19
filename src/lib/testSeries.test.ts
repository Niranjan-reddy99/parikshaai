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

import { calendarFile, formatCountdownLong, seriesForExam, spotlight, type TestListItem } from './testSeries';

function item(changes: Partial<TestListItem>): TestListItem {
  return {
    slug: 'g2-mock-1', series: 'appsc-group-2', title: 'APPSC Group 2 Mock 1', exam_name: 'APPSC Group 2', description: '',
    start_opens_at: '2027-01-04T04:30:00Z', start_closes_at: '2027-01-04T05:00:00Z', duration_minutes: 150,
    results_at: '2027-01-04T12:30:00Z', question_count: 150, marking: { correct: 1, wrong: 0.33 }, phase: 'upcoming',
    ends_by: '2027-01-04T07:30:00Z', pdf_url: null, pdf_url_te: null,
    me: { registered: false, attempt: null, deadline_at: null },
    ...changes,
  };
}

describe('test series: which test to show', () => {
  const now = Date.parse('2027-01-02T00:00:00Z');

  it('puts a live test first, then a fresh result, then the next upcoming', () => {
    const later = item({ slug: 'later', start_opens_at: '2027-01-11T04:30:00Z' });
    const next = item({ slug: 'next' });
    expect(spotlight([later, next], now)).toEqual({ kind: 'upcoming', test: next });

    const done = item({ slug: 'done', phase: 'results', results_at: '2027-01-01T12:00:00Z', me: { registered: true, attempt: 'submitted', deadline_at: null } });
    expect(spotlight([later, next, done], now)?.kind).toBe('result');

    const live = item({ slug: 'live', phase: 'live' });
    expect(spotlight([later, next, done, live], now)).toEqual({ kind: 'live', test: live });
  });

  it('skips a live test already submitted and old results', () => {
    const submitted = item({ phase: 'live', me: { registered: true, attempt: 'submitted', deadline_at: null } });
    const old = item({ slug: 'old', phase: 'results', results_at: '2026-12-01T12:00:00Z', me: { registered: true, attempt: 'submitted', deadline_at: null } });
    expect(spotlight([submitted, old], now)).toBeNull();
  });

  it('keeps one series when asked', () => {
    const g1 = item({ slug: 'g1', series: 'appsc-group-1' });
    expect(spotlight([g1], now, 'appsc-group-2')).toBeNull();
    expect(spotlight([g1], now, 'appsc-group-1')?.test.slug).toBe('g1');
  });

  it('maps bank exams to a series', () => {
    expect(seriesForExam('APPSC GROUP 1 PRELIMS')).toBe('appsc-group-1');
    expect(seriesForExam('APPSC GROUP 2 PRELIMS')).toBe('appsc-group-2');
    expect(seriesForExam('APPSC Group II Mains Paper I')).toBe('appsc-group-2');
    expect(seriesForExam('APPSC Group-IV Services Paper 1')).toBeNull();
    expect(seriesForExam('TSPSC GROUP 1 PRELIMS')).toBeNull();
  });

  it('formats a long countdown', () => {
    expect(formatCountdownLong((15 * 1440 + 4 * 60 + 22) * 60_000)).toBe('15d 04h 22m');
    expect(formatCountdownLong(185 * 60_000)).toBe('3h 05m');
    expect(formatCountdownLong(20_000)).toBe('1m');
  });

  it('writes a calendar file in UTC with a reminder', () => {
    const ics = calendarFile(item({}));
    expect(ics).toContain('DTSTART:20270104T043000Z');
    expect(ics).toContain('DTEND:20270104T070000Z');
    expect(ics).toContain('TRIGGER:-PT30M');
    expect(ics).toContain('URL:https://parikshagpt.in/test-series/g2-mock-1');
    expect(ics.split('\r\n')[0]).toBe('BEGIN:VCALENDAR');
  });
});
