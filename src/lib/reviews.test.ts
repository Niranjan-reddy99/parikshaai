import { beforeEach, describe, expect, it } from 'vitest';
import { mayAsk, noteAsked, noteDone } from './reviews';

const DAY = 86_400_000;

describe('review prompt frequency', () => {
  beforeEach(() => localStorage.clear());

  it('asks a new student', () => {
    expect(mayAsk('u1')).toBe(true);
  });

  it('waits 14 days between asks', () => {
    const t = 1_000 * DAY;
    noteAsked('u1', t);
    expect(mayAsk('u1', t + 13 * DAY)).toBe(false);
    expect(mayAsk('u1', t + 14 * DAY)).toBe(true);
  });

  it('stops after 3 asks', () => {
    let t = 1_000 * DAY;
    for (let i = 0; i < 3; i++) { noteAsked('u1', t); t += 20 * DAY; }
    expect(mayAsk('u1', t)).toBe(false);
  });

  it('never asks again once a review is sent', () => {
    noteDone('u1');
    expect(mayAsk('u1', Date.now() + 100 * DAY)).toBe(false);
  });

  it('keeps students separate', () => {
    noteDone('u1');
    expect(mayAsk('u2')).toBe(true);
  });
});
