import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  getCachedFirstPage, setCachedFirstPage,
  getCachedExamOutline, setCachedExamOutline,
  getCachedExamManifest, setCachedExamManifest,
  invalidateCachedExam,
  getCachedTopicPage, setCachedTopicPage,
} from './questionCache';

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('first-page cache', () => {
  it('returns null when nothing is cached', () => {
    expect(getCachedFirstPage('key1')).toBeNull();
  });

  it('round-trips a stored page', () => {
    setCachedFirstPage('key1', { questions: [], totalCount: 5, hasMore: false, nextCursor: null });
    const cached = getCachedFirstPage('key1');
    expect(cached?.totalCount).toBe(5);
  });

  it('returns null and clears the entry once the 2-hour TTL has passed', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2024-01-01T00:00:00Z'));
    setCachedFirstPage('key1', { questions: [], totalCount: 5, hasMore: false, nextCursor: null });

    vi.setSystemTime(new Date('2024-01-01T02:00:01Z')); // 2h + 1s later
    expect(getCachedFirstPage('key1')).toBeNull();
  });

  it('is still valid just under the TTL', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2024-01-01T00:00:00Z'));
    setCachedFirstPage('key1', { questions: [], totalCount: 5, hasMore: false, nextCursor: null });

    vi.setSystemTime(new Date('2024-01-01T01:59:59Z'));
    expect(getCachedFirstPage('key1')).not.toBeNull();
  });

  it('returns null for corrupt stored JSON', () => {
    localStorage.setItem('qsv5_key1', 'not-json');
    expect(getCachedFirstPage('key1')).toBeNull();
  });
});

describe('exam outline cache', () => {
  it('round-trips and respects its own (12h) TTL independently of the first-page cache', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2024-01-01T00:00:00Z'));
    setCachedExamOutline('key1', { subjects: [] } as any);

    vi.setSystemTime(new Date('2024-01-01T11:59:59Z'));
    expect(getCachedExamOutline('key1')).not.toBeNull();

    vi.setSystemTime(new Date('2024-01-01T12:00:01Z'));
    expect(getCachedExamOutline('key1')).toBeNull();
  });
});

describe('exam manifest cache', () => {
  it('is keyed by exam name + year', () => {
    setCachedExamManifest('UPSC CSE', 2023, { papers: [] } as any);
    expect(getCachedExamManifest('UPSC CSE', 2023)).not.toBeNull();
    expect(getCachedExamManifest('UPSC CSE', 2022)).toBeNull();
    expect(getCachedExamManifest('SSC CGL', 2023)).toBeNull();
  });
});

describe('invalidateCachedExam', () => {
  it('removes first-page, outline, and manifest entries for the given exam/year only', () => {
    setCachedFirstPage('UPSC CSE::2023::Polity::T1', { questions: [], totalCount: 1, hasMore: false, nextCursor: null });
    setCachedExamOutline('UPSC CSE::2023::Polity::T1', { subjects: [] } as any);
    setCachedExamManifest('UPSC CSE', 2023, { papers: [] } as any);
    // A different exam/year's cache entries must survive.
    setCachedExamManifest('UPSC CSE', 2022, { papers: [] } as any);

    invalidateCachedExam('UPSC CSE', 2023);

    expect(getCachedFirstPage('UPSC CSE::2023::Polity::T1')).toBeNull();
    expect(getCachedExamOutline('UPSC CSE::2023::Polity::T1')).toBeNull();
    expect(getCachedExamManifest('UPSC CSE', 2023)).toBeNull();
    expect(getCachedExamManifest('UPSC CSE', 2022)).not.toBeNull();
  });
});

describe('topic page cache', () => {
  it('round-trips and respects its own (30 min) TTL', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2024-01-01T00:00:00Z'));
    setCachedTopicPage('Polity', 'Fundamental Rights', { questions: [], total: 1, hasMore: false, nextOffset: null });

    vi.setSystemTime(new Date('2024-01-01T00:29:59Z'));
    expect(getCachedTopicPage('Polity', 'Fundamental Rights')).not.toBeNull();

    vi.setSystemTime(new Date('2024-01-01T00:30:01Z'));
    expect(getCachedTopicPage('Polity', 'Fundamental Rights')).toBeNull();
  });

  it('is keyed by subject + topic independently', () => {
    setCachedTopicPage('Polity', 'Fundamental Rights', { questions: [], total: 1, hasMore: false, nextOffset: null });
    expect(getCachedTopicPage('Polity', 'Directive Principles')).toBeNull();
  });
});
