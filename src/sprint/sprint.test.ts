import { beforeEach, describe, expect, it } from 'vitest';
import { boardRows, rankProgress } from './Result';
import { comboCallout } from './Play';
import { formatCountdown, gridTiles, msUntilIstMidnight } from './fx';
import {
  dailySession, DAILY_MAX_SCORE, emojiGrid, pointsFor, rankFor, recallSession, shareText, speedBonus, summarise,
} from './engine';
import { allFactItems, gkSet, GK_FACT_COUNT } from './facts';
import { checkTyped, mathsItem, mathsRound, MATHS_DRILLS, normaliseTyped } from './maths';
import { reasoningSet, REASONING_DRILLS } from './reasoning';
import { createRng, placeAnswer } from './rng';
import {
  deviceId, dueRecall, readBests, readDaily, recordBest, saveDaily, toDailyRecord, updateRecall,
} from './storage';
import type { ChoiceItem, Outcome, TypedItem } from './types';

/** Works out a maths prompt ("17²", "14 × 7", "75% of 92", "1/4 = ?%") independently of the generator. */
function solve(prompt: string): number {
  let m = prompt.match(/^(\d+)²$/);
  if (m) return Number(m[1]) ** 2;
  m = prompt.match(/^(\d+)³$/);
  if (m) return Number(m[1]) ** 3;
  m = prompt.match(/^([\d.]+)% of (\d+)$/);
  if (m) return (Number(m[1]) * Number(m[2])) / 100;
  m = prompt.match(/^(\d+)\/(\d+) = \?%$/);
  if (m) return (Number(m[1]) / Number(m[2])) * 100;
  m = prompt.match(/^(\d+) ([×+−-]|÷) (\d+)$/);
  if (m) {
    const [a, op, b] = [Number(m[1]), m[2], Number(m[3])];
    if (op === '×') return a * b;
    if (op === '+') return a + b;
    if (op === '÷') return a / b;
    return a - b;
  }
  throw new Error(`Unknown maths prompt: ${prompt}`);
}

function choiceIsWellFormed(item: ChoiceItem) {
  expect(item.options).toHaveLength(4);
  expect(new Set(item.options).size).toBe(4);
  expect(item.answerIndex).toBeGreaterThanOrEqual(0);
  expect(item.answerIndex).toBeLessThan(4);
  item.options.forEach((o) => expect(o.trim()).not.toBe(''));
  expect(item.prompt.trim()).not.toBe('');
}

describe('rng', () => {
  it('is the same for the same seed', () => {
    const a = createRng('seed');
    const b = createRng('seed');
    expect([a.next(), a.int(1, 9), a.next()]).toEqual([b.next(), b.int(1, 9), b.next()]);
  });

  it('int stays inside its range', () => {
    const r = createRng('range');
    for (let i = 0; i < 2000; i += 1) {
      const v = r.int(3, 7);
      expect(v).toBeGreaterThanOrEqual(3);
      expect(v).toBeLessThanOrEqual(7);
    }
  });

  it('placeAnswer keeps the answer at answerIndex', () => {
    const r = createRng('place');
    for (let i = 0; i < 50; i += 1) {
      const { options, answerIndex } = placeAnswer(r, 'right', ['w1', 'w2', 'w3']);
      expect(options[answerIndex]).toBe('right');
    }
  });
});

describe('maths', () => {
  it('every generated answer is arithmetically right', () => {
    const r = createRng('maths-check');
    for (const drill of MATHS_DRILLS) {
      for (let level = 0; level < 3; level += 1) {
        for (let i = 0; i < 300; i += 1) {
          const item = mathsItem(drill.key, r, level);
          const exact = solve(item.prompt);
          expect(item.accept).toContain(item.answer);
          // Fractions accept a rounded percentage; everything else is exact.
          expect(Math.abs(Number(item.answer) - exact)).toBeLessThan(0.01);
          expect(checkTyped(item, item.answer)).toBe('right');
        }
      }
    }
  });

  it('a timed round has no question twice in a row', () => {
    for (const drill of MATHS_DRILLS) {
      const round = mathsRound(drill.key, createRng(`round-${drill.key}`));
      expect(round.length).toBeGreaterThanOrEqual(60);
      round.slice(1).forEach((item, i) => expect(item.id).not.toBe(round[i].id));
    }
  });

  it('checkTyped tells partial from wrong', () => {
    const item: TypedItem = { kind: 'typed', id: 't', section: 'maths', topic: 'x', prompt: '15²', answer: '225', accept: ['225'] };
    expect(checkTyped(item, '')).toBe('partial');
    expect(checkTyped(item, '22')).toBe('partial');
    expect(checkTyped(item, '23')).toBe('wrong');
    expect(checkTyped(item, '225')).toBe('right');
    expect(normaliseTyped(' 025% ')).toBe('25');
  });
});

describe('reasoning', () => {
  it('every puzzle has 4 different options with one answer', () => {
    for (const drill of REASONING_DRILLS) {
      const r = createRng(`reasoning-${drill.key}`);
      for (let i = 0; i < 40; i += 1) {
        const set = reasoningSet(drill.key, r, 10);
        expect(set).toHaveLength(10);
        set.forEach(choiceIsWellFormed);
        expect(new Set(set.map((q) => q.id)).size).toBe(10);
      }
    }
  });

  it('every puzzle explains its answer', () => {
    const set = reasoningSet('mixed', createRng('explain'), 200);
    set.forEach((q) => expect(q.explain?.length ?? 0).toBeGreaterThan(5));
  });
});

describe('gk facts', () => {
  it('every fact is a well-formed question', () => {
    const items = allFactItems(createRng('facts'));
    expect(items).toHaveLength(GK_FACT_COUNT);
    expect(GK_FACT_COUNT).toBeGreaterThan(150);
    items.forEach(choiceIsWellFormed);
    expect(new Set(items.map((q) => q.id)).size).toBe(items.length);
    expect(new Set(items.map((q) => q.prompt)).size).toBe(items.length);
  });

  it('skips facts seen recently while there are enough fresh ones', () => {
    const first = gkSet('polity', createRng('a'), 10);
    const seen = new Set(first.map((q) => q.id));
    const next = gkSet('polity', createRng('b'), 10, seen);
    next.forEach((q) => expect(seen.has(q.id)).toBe(false));
  });
});

describe('daily challenge', () => {
  it('is the same for everyone on a day and different the next day', () => {
    const a = dailySession('2026-12-04');
    const b = dailySession('2026-12-04');
    const c = dailySession('2026-12-05');
    const ids = (s: typeof a) => s.rounds.flatMap((r) => r.items.map((i) => i.id));
    expect(ids(a)).toEqual(ids(b));
    expect(ids(a)).not.toEqual(ids(c));
    expect(a.rounds.map((r) => r.type)).toEqual(['timed', 'set', 'set']);
    expect(a.rounds[1].items).toHaveLength(5);
    expect(a.rounds[2].items).toHaveLength(5);
  });

  it('options are shuffled the same way for everyone', () => {
    const a = dailySession('2026-12-04').rounds[2].items as ChoiceItem[];
    const b = dailySession('2026-12-04').rounds[2].items as ChoiceItem[];
    expect(a.map((q) => q.options)).toEqual(b.map((q) => q.options));
  });
});

describe('scoring', () => {
  const typed: TypedItem = { kind: 'typed', id: 't', section: 'maths', topic: 'x', prompt: '2²', answer: '4', accept: ['4'] };
  const choice: ChoiceItem = { kind: 'choice', id: 'c', section: 'gk', topic: 'x', prompt: 'q', options: ['a', 'b', 'c', 'd'], answerIndex: 0 };

  it('gives a speed bonus that fades after 3 seconds', () => {
    expect(speedBonus(1000)).toBe(10);
    expect(speedBonus(3000)).toBe(10);
    expect(speedBonus(5000)).toBe(8);
    expect(speedBonus(60000)).toBe(0);
  });

  it('applies the combo after 3 right in a row', () => {
    expect(pointsFor(typed, 500, 0)).toBe(5);
    expect(pointsFor(typed, 500, 3)).toBe(8);
    expect(pointsFor(choice, 1000, 0)).toBe(30);
    expect(pointsFor(choice, 1000, 3)).toBe(45);
  });

  it('the server cap matches the best possible game', () => {
    expect(DAILY_MAX_SCORE).toBe(900);
  });

  it('summarise counts answers and accuracy', () => {
    const outcomes: Outcome[] = [
      { item: typed, correct: true, mistakes: 1, skipped: false, ms: 900, points: 5 },
      { item: choice, correct: true, mistakes: 0, skipped: false, ms: 2000, points: 30 },
      { item: choice, correct: false, mistakes: 1, skipped: false, ms: 4000, points: 0 },
    ];
    const r = summarise(dailySession('2026-12-04'), outcomes, 6900);
    expect(r.score).toBe(35);
    expect(r.mathsCorrect).toBe(1);
    expect(r.choiceCorrect).toBe(1);
    expect(r.choiceTotal).toBe(2);
    expect(r.accuracy).toBe(50); // 2 right out of 4 attempts
    expect(emojiGrid(outcomes)).toBe('🟩🟥');
    expect(shareText(r, 'https://parikshagpt.in/sprint')).toContain('🟩🟥');
    expect(shareText(r, 'u', '🟩🟩🟩')).toContain('🟩🟩🟩');
  });

  it('rank titles step up with the score', () => {
    expect(rankFor(0).title).toBe('Constable');
    expect(rankFor(250).title).toBe('Sub-Inspector');
    expect(rankFor(250).next).toEqual({ title: 'Inspector', needed: 50 });
    expect(rankFor(900).next).toBeNull();
  });
});

describe('storage', () => {
  beforeEach(() => localStorage.clear());

  it('keeps one device id', () => {
    const id = deviceId();
    expect(id).toMatch(/^[a-z0-9-]{16,64}$/);
    expect(deviceId()).toBe(id);
  });

  it('records best scores and returns the previous best', () => {
    expect(recordBest('maths', 'squares', 40)).toBe(0);
    expect(recordBest('maths', 'squares', 30)).toBe(40);
    expect(readBests()['maths:squares']).toBe(40);
    expect(recordBest('maths', 'squares', 55)).toBe(40);
    expect(readBests()['maths:squares']).toBe(55);
  });

  it('saves today\'s challenge', () => {
    const r = summarise(dailySession('2026-12-04'), [], 0);
    saveDaily(toDailyRecord(r, '🟩'));
    expect(readDaily(r.date)?.grid).toBe('🟩');
  });

  it('brings a missed question back after 10 minutes, and retires it once learnt', () => {
    const q: ChoiceItem = { kind: 'choice', id: 'g:polity:1', section: 'gk', topic: 'Polity', prompt: 'q', options: ['a', 'b', 'c', 'd'], answerIndex: 0 };
    const t0 = 1_000_000_000_000;
    updateRecall([{ item: q, correct: false }], t0);
    expect(dueRecall(t0 + 5 * 60_000)).toHaveLength(0);
    expect(dueRecall(t0 + 11 * 60_000)).toHaveLength(1);
    // Right answers move it through the boxes until it stops coming back.
    let now = t0 + 11 * 60_000;
    for (let i = 0; i < 6; i += 1) {
      updateRecall([{ item: q, correct: true }], now);
      now += 8 * 24 * 60 * 60_000;
    }
    expect(dueRecall(now)).toHaveLength(0);
  });

  it('a recall session uses the given questions', () => {
    const q: ChoiceItem = { kind: 'choice', id: 'x', section: 'gk', topic: 'x', prompt: 'q', options: ['a', 'b', 'c', 'd'], answerIndex: 0 };
    const s = recallSession([q]);
    expect(s.mode).toBe('recall');
    expect(s.rounds.flatMap((r) => r.items)).toHaveLength(1);
  });
});

describe('leaderboard rows', () => {
  const top = [600, 500, 400].map((score, i) => ({ rank: i + 1, name: `P${i}`, score, is_me: false }));
  const me = (score: number, board_rank: number) => ({ score, position: board_rank, beat_percent: 50, board_rank, on_board: false });

  it('puts a guest score where it belongs', () => {
    const rows = boardRows({ date: 'd', players: 9, top, me: me(450, 3) }, false);
    expect(rows.map((r) => (r === 'gap' ? 'gap' : `${r.rank} ${r.name}`))).toEqual(['1 P0', '2 P1', '3 You (guest)', '4 P2']);
  });

  it('adds a gap before a score far below the list', () => {
    const rows = boardRows({ date: 'd', players: 90, top, me: me(100, 12) }, true);
    expect(rows.slice(-2)).toEqual(['gap', { rank: 12, name: 'You', score: 100, is_me: true }]);
  });

  it('marks the student when they are on the list', () => {
    const named = top.map((r, i) => ({ ...r, is_me: i === 1 }));
    const rows = boardRows({ date: 'd', players: 3, top: named, me: { ...me(500, 2), on_board: true } }, true);
    expect(rows).toHaveLength(3);
    expect(rows[1]).toMatchObject({ name: 'P1 (you)' });
  });
});

describe('celebration helpers', () => {
  it('cheers only at streak milestones', () => {
    expect(comboCallout(1)).toBeNull();
    expect(comboCallout(2)).toBeNull();
    expect(comboCallout(3)).toContain('Combo');
    expect(comboCallout(4)).toBeNull();
    expect(comboCallout(5)).toContain('5 in a row');
    expect(comboCallout(10)).toContain('10 in a row');
    expect(comboCallout(25)).toContain('25 in a row');
    expect(comboCallout(26)).toBeNull();
  });

  it('measures progress towards the next rank', () => {
    expect(rankProgress(0)).toBe(0);
    expect(rankProgress(150)).toBeCloseTo(0.5);
    expect(rankProgress(400)).toBe(0);
    expect(rankProgress(900)).toBe(1);
  });

  it('counts down to midnight in India', () => {
    const elevenThirtyPmIst = Date.UTC(2026, 11, 4, 18, 0); // 23:30 IST
    expect(msUntilIstMidnight(elevenThirtyPmIst)).toBe(30 * 60 * 1000);
    expect(formatCountdown(30 * 60 * 1000)).toBe('30m 00s');
    expect(formatCountdown(5 * 3600e3 + 4 * 60e3 + 9e3)).toBe('5h 04m 09s');
  });

  it('splits the share grid into tiles', () => {
    expect(gridTiles('🟩🟥🟩')).toEqual(['🟩', '🟥', '🟩']);
    expect(gridTiles('')).toEqual([]);
  });
});
