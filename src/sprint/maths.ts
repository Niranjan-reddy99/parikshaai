import type { Rng } from './rng';
import type { TypedItem } from './types';

/**
 * Maths speed drills. Every answer is calculated here, so it is always right.
 * `level` (0, 1 or 2) makes questions harder as a timed round goes on.
 */
export type MathsDrill = 'squares' | 'cubes' | 'tables' | 'percent' | 'fractions' | 'mixed';

export const MATHS_DRILLS: { key: MathsDrill; label: string; hint: string }[] = [
  { key: 'squares', label: 'Squares', hint: '11² to 30²' },
  { key: 'cubes', label: 'Cubes', hint: '2³ to 20³' },
  { key: 'tables', label: 'Tables', hint: '12 to 20' },
  { key: 'percent', label: 'Percent', hint: '15% of 240' },
  { key: 'fractions', label: 'Fractions', hint: '1/8 = 12.5%' },
  { key: 'mixed', label: 'Mixed', hint: 'All of these' },
];

const item = (id: string, topic: string, prompt: string, answer: number | string, extra: string[] = []): TypedItem => {
  const main = String(answer);
  return { kind: 'typed', id: `m:${id}`, section: 'maths', topic, prompt, answer: main, accept: [main, ...extra] };
};

function squares(rng: Rng, level: number): TypedItem {
  const n = level === 0 ? rng.int(11, 20) : level === 1 ? rng.int(14, 25) : rng.int(19, 30);
  return item(`sq:${n}`, 'Squares', `${n}²`, n * n);
}

function cubes(rng: Rng, level: number): TypedItem {
  const n = level === 0 ? rng.int(2, 10) : level === 1 ? rng.int(6, 15) : rng.int(11, 20);
  return item(`cu:${n}`, 'Cubes', `${n}³`, n * n * n);
}

function tables(rng: Rng, level: number): TypedItem {
  const a = level === 0 ? rng.int(12, 15) : level === 1 ? rng.int(13, 18) : rng.int(16, 20);
  const b = rng.int(3, 9);
  return item(`tb:${a}x${b}`, 'Tables', `${a} × ${b}`, a * b);
}

// p% of base, chosen so the answer is a whole number.
const PERCENT_STEPS: { p: number; unit: number }[] = [
  { p: 5, unit: 20 }, { p: 10, unit: 10 }, { p: 12.5, unit: 8 }, { p: 15, unit: 20 },
  { p: 20, unit: 5 }, { p: 25, unit: 4 }, { p: 30, unit: 10 }, { p: 40, unit: 5 },
  { p: 50, unit: 2 }, { p: 60, unit: 5 }, { p: 75, unit: 4 }, { p: 35, unit: 20 },
];

function percent(rng: Rng, level: number): TypedItem {
  const pool = level === 0 ? PERCENT_STEPS.filter((s) => [10, 20, 25, 50].includes(s.p)) : PERCENT_STEPS;
  const { p, unit } = rng.pick(pool);
  const base = unit * rng.int(level === 2 ? 6 : 2, level === 0 ? 12 : 30);
  const answer = (p * base) / 100;
  return item(`pc:${p}of${base}`, 'Percent', `${p}% of ${base}`, answer);
}

// Fraction → percent values aspirants memorise. Recurring ones accept common roundings.
export const FRACTIONS: { f: string; answer: string; extra?: string[]; level: number }[] = [
  { f: '1/2', answer: '50', level: 0 }, { f: '1/4', answer: '25', level: 0 }, { f: '3/4', answer: '75', level: 0 },
  { f: '1/5', answer: '20', level: 0 }, { f: '2/5', answer: '40', level: 0 }, { f: '1/10', answer: '10', level: 0 },
  { f: '1/8', answer: '12.5', level: 1 }, { f: '3/8', answer: '37.5', level: 1 }, { f: '5/8', answer: '62.5', level: 1 },
  { f: '7/8', answer: '87.5', level: 2 }, { f: '1/20', answer: '5', level: 1 }, { f: '1/25', answer: '4', level: 1 },
  { f: '1/16', answer: '6.25', level: 2 }, { f: '1/40', answer: '2.5', level: 2 },
  { f: '1/3', answer: '33.33', extra: ['33.3'], level: 1 }, { f: '2/3', answer: '66.67', extra: ['66.66', '66.7'], level: 1 },
  { f: '1/6', answer: '16.67', extra: ['16.66', '16.7'], level: 2 }, { f: '1/9', answer: '11.11', extra: ['11.1'], level: 2 },
  { f: '1/11', answer: '9.09', extra: ['9.1'], level: 2 }, { f: '1/12', answer: '8.33', extra: ['8.3'], level: 2 },
  { f: '1/7', answer: '14.28', extra: ['14.29', '14.3'], level: 2 },
];

function fractions(rng: Rng, level: number): TypedItem {
  const pool = FRACTIONS.filter((x) => x.level <= level);
  const x = rng.pick(pool);
  return item(`fr:${x.f}`, 'Fractions', `${x.f} = ?%`, x.answer, x.extra);
}

function arithmetic(rng: Rng, level: number): TypedItem {
  const kind = rng.int(0, 3);
  if (kind === 0) {
    const a = rng.int(level === 0 ? 12 : 25, level === 2 ? 99 : 60);
    const b = rng.int(11, 49);
    return item(`ad:${a}+${b}`, 'Addition', `${a} + ${b}`, a + b);
  }
  if (kind === 1) {
    const a = rng.int(level === 0 ? 40 : 60, level === 2 ? 150 : 99);
    const b = rng.int(11, a - 5);
    return item(`sb:${a}-${b}`, 'Subtraction', `${a} − ${b}`, a - b);
  }
  if (kind === 2) {
    const b = rng.int(3, 9);
    const q = rng.int(level === 0 ? 6 : 12, level === 2 ? 40 : 25);
    return item(`dv:${b * q}/${b}`, 'Division', `${b * q} ÷ ${b}`, q);
  }
  const a = rng.int(11, level === 2 ? 25 : 19);
  const b = rng.int(11, level === 2 ? 19 : 15);
  return item(`ml:${a}x${b}`, 'Multiplication', `${a} × ${b}`, a * b);
}

const DRILL_FNS: Record<Exclude<MathsDrill, 'mixed'>, (rng: Rng, level: number) => TypedItem> = {
  squares, cubes, tables, percent, fractions,
};

export function mathsItem(drill: MathsDrill, rng: Rng, level: number): TypedItem {
  if (drill !== 'mixed') return DRILL_FNS[drill](rng, level);
  const pick = rng.int(0, 5);
  if (pick === 5) return arithmetic(rng, level);
  return DRILL_FNS[(['squares', 'cubes', 'tables', 'percent', 'fractions'] as const)[pick]](rng, level);
}

/**
 * Enough questions for a timed round (nobody answers 80 in a minute). Questions
 * get harder every 8, and the same question never appears twice in a row.
 */
export function mathsRound(drill: MathsDrill, rng: Rng, count = 80): TypedItem[] {
  const out: TypedItem[] = [];
  const seen = new Set<string>();
  let guard = 0;
  while (out.length < count && guard < count * 20) {
    guard += 1;
    const level = Math.min(2, Math.floor(out.length / 8));
    const next = mathsItem(drill, rng, level);
    // Avoid repeats while the pool allows it (small pools like cubes run out).
    if (seen.has(next.id) && guard < count * 10) continue;
    if (out.length && out[out.length - 1].id === next.id) continue;
    seen.add(next.id);
    out.push(next);
  }
  return out;
}

/** Normalises a typed answer: trims, drops a trailing '%' and leading zeros. */
export function normaliseTyped(value: string): string {
  let v = value.trim().replace(/%$/, '');
  if (/^0\d/.test(v)) v = v.replace(/^0+(?=\d)/, '');
  return v;
}

export type TypedCheck = 'right' | 'partial' | 'wrong';

/** 'partial' while what has been typed could still become a right answer. */
export function checkTyped(item: TypedItem, typed: string): TypedCheck {
  const v = normaliseTyped(typed);
  if (!v) return 'partial';
  if (item.accept.includes(v)) return 'right';
  return item.accept.some((a) => a.startsWith(v)) ? 'partial' : 'wrong';
}
