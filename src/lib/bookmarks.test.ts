import { describe, it, expect, beforeEach } from 'vitest';
import { toggleBookmark, toggleBookmarkWithLimit, removeBookmark, clearBookmarks, loadBookmarkMap, FREE_BOOKMARK_LIMIT } from './bookmarks';
import type { Question } from '../types';

const UID = 'test-uid';

function makeQuestion(id: string): Question {
  return {
    id,
    question: `Question ${id}`,
    options: { A: 'a', B: 'b', C: 'c', D: 'd' },
    subject: 'Polity', topic: 'T', subtopic: '', difficulty: 'Easy',
    concept: '', type: 'mcq', year: 2023, exam: 'UPSC CSE',
  } as Question;
}

beforeEach(() => {
  localStorage.clear();
});

describe('toggleBookmark', () => {
  it('adds a question that is not yet bookmarked', () => {
    const { map, added } = toggleBookmark(UID, makeQuestion('q1'));
    expect(added).toBe(true);
    expect(map['q1']).toBeTruthy();
  });

  it('removes a question that is already bookmarked', () => {
    toggleBookmark(UID, makeQuestion('q1'));
    const { map, added } = toggleBookmark(UID, makeQuestion('q1'));
    expect(added).toBe(false);
    expect(map['q1']).toBeUndefined();
  });

  it('persists across calls via localStorage', () => {
    toggleBookmark(UID, makeQuestion('q1'));
    expect(loadBookmarkMap(UID)['q1']).toBeTruthy();
  });
});

describe('toggleBookmarkWithLimit', () => {
  it('allows bookmarking under the limit', () => {
    const { added, limitReached } = toggleBookmarkWithLimit(UID, makeQuestion('q1'), 2);
    expect(added).toBe(true);
    expect(limitReached).toBe(false);
  });

  it('blocks a new bookmark once the limit is reached', () => {
    toggleBookmarkWithLimit(UID, makeQuestion('q1'), 1);
    const { added, limitReached, map } = toggleBookmarkWithLimit(UID, makeQuestion('q2'), 1);
    expect(added).toBe(false);
    expect(limitReached).toBe(true);
    expect(map['q2']).toBeUndefined();
  });

  it('still allows un-bookmarking an existing item even at the limit', () => {
    toggleBookmarkWithLimit(UID, makeQuestion('q1'), 1);
    const { added, limitReached, map } = toggleBookmarkWithLimit(UID, makeQuestion('q1'), 1);
    expect(added).toBe(false);
    expect(limitReached).toBe(false);
    expect(map['q1']).toBeUndefined();
  });

  it('defaults to FREE_BOOKMARK_LIMIT when no limit is passed', () => {
    for (let i = 0; i < FREE_BOOKMARK_LIMIT; i++) {
      toggleBookmarkWithLimit(UID, makeQuestion(`q${i}`));
    }
    const { limitReached } = toggleBookmarkWithLimit(UID, makeQuestion('one-too-many'));
    expect(limitReached).toBe(true);
  });
});

describe('removeBookmark', () => {
  it('removes a bookmark by id', () => {
    toggleBookmark(UID, makeQuestion('q1'));
    const map = removeBookmark(UID, 'q1');
    expect(map['q1']).toBeUndefined();
  });

  it('is a no-op for an id that was never bookmarked', () => {
    expect(() => removeBookmark(UID, 'missing')).not.toThrow();
  });
});

describe('clearBookmarks', () => {
  it('removes all bookmarks for the user', () => {
    toggleBookmark(UID, makeQuestion('q1'));
    toggleBookmark(UID, makeQuestion('q2'));
    clearBookmarks(UID);
    expect(loadBookmarkMap(UID)).toEqual({});
  });
});

describe('loadBookmarkMap', () => {
  it('returns an empty object when storage is corrupt', () => {
    localStorage.setItem(`pyq_bookmarks_${UID}`, 'not-json');
    expect(loadBookmarkMap(UID)).toEqual({});
  });
});

it.each(['null', '[]', '"invalid"', '42'])('recovers from malformed persisted bookmark data %s', (raw) => {
  localStorage.setItem(`pyq_bookmarks_${UID}`, raw);
  expect(loadBookmarkMap(UID)).toEqual({});
  expect(toggleBookmark(UID, makeQuestion('q1')).added).toBe(true);
  expect(loadBookmarkMap(UID).q1.id).toBe('q1');
});
