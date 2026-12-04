import { placeAnswer, type Rng } from './rng';
import type { ChoiceItem } from './types';

/**
 * Reasoning puzzles of the kinds asked in police, Group and SSC exams. Each one is
 * built from a rule, and the answer is calculated from that rule, never guessed.
 */
export type ReasoningKind = 'series' | 'letters' | 'coding' | 'odd' | 'directions' | 'clock' | 'calendar' | 'analogy';

export const REASONING_DRILLS: { key: ReasoningKind | 'mixed'; label: string; hint: string }[] = [
  { key: 'series', label: 'Number series', hint: '3, 7, 15, 31, ?' },
  { key: 'letters', label: 'Letter series', hint: 'A, C, F, J, ?' },
  { key: 'coding', label: 'Coding', hint: 'CAT → DBU' },
  { key: 'odd', label: 'Odd one out', hint: 'Spot the misfit' },
  { key: 'directions', label: 'Directions', hint: 'Walk and turn' },
  { key: 'clock', label: 'Clock & calendar', hint: 'Angles, days' },
  { key: 'analogy', label: 'Number analogy', hint: '3 : 27 :: 5 : ?' },
  { key: 'mixed', label: 'Mixed', hint: 'A bit of everything' },
];

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const NAMES = ['Ravi', 'Sita', 'Arjun', 'Lakshmi', 'Kiran', 'Anil', 'Priya', 'Suresh', 'Divya', 'Mahesh'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const choice = (
  rng: Rng, id: string, topic: string, prompt: string, answer: string, wrong: string[], explain: string, display?: string,
): ChoiceItem => {
  const unique = [...new Set(wrong.filter((w) => w !== answer))];
  return {
    kind: 'choice', id: `r:${id}`, section: 'reasoning', topic, prompt, display, explain,
    ...placeAnswer(rng, answer, unique),
  };
};

/** Three different wrong numbers near the answer. */
function nearNumbers(rng: Rng, answer: number, spread: number[]): string[] {
  const out = new Set<string>();
  for (const d of rng.shuffle(spread)) {
    const v = answer + d;
    if (v > 0 && v !== answer) out.add(String(v));
    if (out.size === 3) break;
  }
  let k = 1;
  while (out.size < 3) { out.add(String(answer + k * 7 + 3)); k += 1; }
  return [...out];
}

// ── Number series ────────────────────────────────────────────────────────────

interface SeriesRule { name: string; make: (rng: Rng) => { terms: number[]; how: string } }

const SERIES_RULES: SeriesRule[] = [
  { name: 'add', make: (rng) => {
    const a = rng.int(2, 30); const d = rng.int(3, 15);
    return { terms: [0, 1, 2, 3, 4].map((i) => a + i * d), how: `Add ${d} each time.` };
  } },
  { name: 'times', make: (rng) => {
    const a = rng.int(2, 6); const r = rng.int(2, 3);
    return { terms: [0, 1, 2, 3, 4].map((i) => a * r ** i), how: `Multiply by ${r} each time.` };
  } },
  { name: 'double-plus', make: (rng) => {
    const a = rng.int(2, 9); const c = rng.pick([1, 2, 3, -1]);
    const t = [a]; for (let i = 0; i < 4; i += 1) t.push(t[i] * 2 + c);
    return { terms: t, how: `Double the number, then ${c > 0 ? `add ${c}` : `subtract ${-c}`}.` };
  } },
  { name: 'growing-gap', make: (rng) => {
    const a = rng.int(1, 20); const g = rng.int(1, 4); const step = rng.int(1, 3);
    const t = [a]; for (let i = 0; i < 4; i += 1) t.push(t[i] + g + i * step);
    const gaps = t.slice(1).map((v, i) => v - t[i]);
    return { terms: t, how: `The gaps grow: ${gaps.join(', ')}.` };
  } },
  { name: 'squares', make: (rng) => {
    const n = rng.int(2, 9); const c = rng.pick([0, 0, 1, -1]);
    const t = [0, 1, 2, 3, 4].map((i) => (n + i) ** 2 + c);
    return { terms: t, how: c === 0 ? `Squares: ${n}², ${n + 1}², …` : `Squares ${c > 0 ? 'plus' : 'minus'} 1: ${n}²${c > 0 ? '+' : '−'}1, …` };
  } },
  { name: 'cubes', make: (rng) => {
    const n = rng.int(1, 5);
    return { terms: [0, 1, 2, 3, 4].map((i) => (n + i) ** 3), how: `Cubes: ${n}³, ${n + 1}³, ${n + 2}³, …` };
  } },
  { name: 'alternate', make: (rng) => {
    const a = rng.int(2, 9); const p = rng.int(2, 6); const m = rng.int(1, p - 1);
    const t = [a]; for (let i = 0; i < 4; i += 1) t.push(i % 2 === 0 ? t[i] + p : t[i] - m);
    return { terms: t, how: `Add ${p}, subtract ${m}, and repeat.` };
  } },
];

function numberSeries(rng: Rng): ChoiceItem {
  const rule = rng.pick(SERIES_RULES);
  const { terms, how } = rule.make(rng);
  const answer = terms[4];
  const shown = terms.slice(0, 4).join(', ');
  const spread = [1, -1, 2, -2, answer > 40 ? 10 : 3, answer > 40 ? -10 : -3, 4, 5];
  return choice(rng, `ser:${shown}`, 'Number series', 'Find the next number:', String(answer),
    nearNumbers(rng, answer, spread), `${how} Next: ${answer}.`, `${shown}, ?`);
}

// ── Letter series ────────────────────────────────────────────────────────────

function letterSeries(rng: Rng): ChoiceItem {
  const growing = rng.next() < 0.5;
  const start = rng.int(0, 5);
  const step = rng.int(1, 3);
  const idx = [start];
  for (let i = 0; i < 4; i += 1) idx.push(idx[i] + (growing ? step + i : step + 1));
  if (idx[4] > 25) return letterSeries(rng);
  const letters = idx.map((i) => ALPHABET[i]);
  const answer = letters[4];
  const wrong = [idx[4] - 1, idx[4] + 1, idx[4] + 2, idx[4] - 2]
    .filter((i) => i >= 0 && i <= 25).map((i) => ALPHABET[i]);
  const gaps = idx.slice(1).map((v, i) => v - idx[i]);
  return choice(rng, `let:${letters.slice(0, 4).join('')}`, 'Letter series', 'Which letter comes next?', answer,
    rng.shuffle(wrong).slice(0, 3), `Letters move forward by ${gaps.join(', ')}. Next: ${answer}.`, `${letters.slice(0, 4).join(', ')}, ?`);
}

// ── Coding-decoding (letter shift) ───────────────────────────────────────────

const CODE_WORDS = ['CAT', 'DOG', 'SUN', 'BOOK', 'TREE', 'LAMP', 'RAIN', 'GOLD', 'FISH', 'MILK', 'ROAD', 'SALT', 'KING', 'RICE', 'HAND', 'DESK', 'NOTE', 'PEN', 'MAP', 'STAR'];
const shift = (word: string, k: number) => [...word].map((c) => ALPHABET[(ALPHABET.indexOf(c) + k + 26) % 26]).join('');

function coding(rng: Rng): ChoiceItem {
  const [a, b] = rng.shuffle(CODE_WORDS).slice(0, 2);
  const k = rng.pick([1, 2, 3, -1, -2]);
  const answer = shift(b, k);
  const wrong = [shift(b, k + 1), shift(b, k - 1), [...shift(b, k)].reverse().join(''), shift(b, -k)];
  return choice(rng, `cod:${a}:${b}:${k}`, 'Coding-decoding', `If ${a} is written as ${shift(a, k)}, how is ${b} written?`,
    answer, rng.shuffle(wrong).slice(0, 3),
    `Each letter moves ${Math.abs(k)} place${Math.abs(k) > 1 ? 's' : ''} ${k > 0 ? 'forward' : 'back'}: ${b} → ${answer}.`);
}

// ── Odd one out (numbers) ────────────────────────────────────────────────────

const isPrime = (n: number) => { if (n < 2) return false; for (let i = 2; i * i <= n; i += 1) if (n % i === 0) return false; return true; };
const isSquare = (n: number) => Number.isInteger(Math.sqrt(n));

function oddOneOut(rng: Rng): ChoiceItem {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const kind = rng.int(0, 2);
    let group: number[] = []; let odd = 0; let rule = '';
    if (kind === 0) {
      const primes = [11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53, 59, 61, 67, 71, 73, 79, 83, 89, 97];
      group = rng.shuffle(primes).slice(0, 3);
      odd = rng.pick([21, 27, 33, 39, 49, 51, 57, 63, 69, 77, 81, 87, 91, 93]);
      rule = `${odd} is not a prime number (${smallestFactor(odd)} × ${odd / smallestFactor(odd)}); the others are prime.`;
    } else if (kind === 1) {
      const n = rng.int(4, 15);
      group = rng.shuffle([n, n + 1, n + 2, n + 3, n + 4].map((x) => x * x)).slice(0, 3);
      const base = rng.pick(group);
      odd = base + rng.pick([2, 3, 5, -3, -2]);
      rule = `${odd} is not a perfect square; the others are.`;
    } else {
      const m = rng.int(6, 13);
      group = rng.shuffle([2, 3, 4, 5, 6, 7, 8, 9].map((x) => x * m)).slice(0, 3);
      odd = m * rng.int(3, 8) + rng.int(1, m - 1);
      rule = `${odd} is not a multiple of ${m}; the others are.`;
    }
    const all = [...group, odd];
    if (new Set(all).size !== 4 || odd <= 0) continue;
    // Reject sets where a simple second rule (odd/even) would point to another number.
    const even = all.filter((x) => x % 2 === 0);
    const oddNums = all.filter((x) => x % 2 === 1);
    const parityOutlier = even.length === 1 ? even[0] : oddNums.length === 1 ? oddNums[0] : null;
    if (parityOutlier !== null && parityOutlier !== odd) continue;
    if (kind !== 0 && all.filter(isPrime).length === 1 && !isPrime(odd)) continue;
    if (kind !== 1 && all.filter(isSquare).length === 1 && !isSquare(odd)) continue;
    const answer = String(odd);
    return choice(rng, `odd:${all.join(',')}`, 'Odd one out', 'Which number is the odd one out?', answer,
      group.map(String), rule);
  }
  return numberSeries(rng);
}

function smallestFactor(n: number): number {
  for (let i = 2; i * i <= n; i += 1) if (n % i === 0) return i;
  return n;
}

// ── Directions ───────────────────────────────────────────────────────────────

const HEADINGS = ['North', 'East', 'South', 'West'];
const VEC: Record<string, [number, number]> = { North: [0, 1], East: [1, 0], South: [0, -1], West: [-1, 0] };

function directionName(x: number, y: number): string {
  const ns = y > 0 ? 'North' : y < 0 ? 'South' : '';
  const ew = x > 0 ? 'East' : x < 0 ? 'West' : '';
  return ns && ew ? `${ns}-${ew}` : ns || ew;
}

function directions(rng: Rng): ChoiceItem {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const name = rng.pick(NAMES);
    let h = rng.int(0, 3);
    const legs = rng.int(2, 3);
    let x = 0; let y = 0;
    const parts: string[] = [];
    for (let i = 0; i < legs; i += 1) {
      if (i > 0) {
        const right = rng.next() < 0.5;
        h = (h + (right ? 1 : 3)) % 4;
        parts.push(`turns ${right ? 'right' : 'left'}`);
      }
      const d = rng.int(2, 9);
      x += VEC[HEADINGS[h]][0] * d; y += VEC[HEADINGS[h]][1] * d;
      parts.push(i === 0 ? `walks ${d} km ${HEADINGS[h]}` : `walks ${d} km`);
    }
    if (x === 0 && y === 0) continue;
    const story = `${name} ${parts.join(', ')}.`;
    const askDistance = (x === 0 || y === 0) || isSquare(x * x + y * y);
    if (askDistance && rng.next() < 0.6) {
      const dist = Math.sqrt(x * x + y * y);
      return choice(rng, `dir:${story}`, 'Directions', `${story} How far is ${name} from the start?`, `${dist} km`,
        nearNumbers(rng, dist, [1, 2, -1, 3, Math.abs(x) + Math.abs(y) - dist || 4]).map((v) => `${v} km`),
        `${name} ends ${Math.abs(x)} km ${x >= 0 ? 'East' : 'West'} and ${Math.abs(y)} km ${y >= 0 ? 'North' : 'South'} of the start: ${dist} km away.`);
    }
    const answer = directionName(x, y);
    const all = ['North', 'South', 'East', 'West', 'North-East', 'North-West', 'South-East', 'South-West'];
    const wrong = rng.shuffle(all.filter((d) => d !== answer)).slice(0, 3);
    return choice(rng, `dirn:${story}`, 'Directions', `${story} In which direction is ${name} from the start?`, answer, wrong,
      `Net movement: ${Math.abs(x)} km ${x >= 0 ? 'East' : 'West'}, ${Math.abs(y)} km ${y >= 0 ? 'North' : 'South'}, so ${answer}.`);
  }
  return numberSeries(rng);
}

// ── Clock and calendar ───────────────────────────────────────────────────────

function clockAngle(rng: Rng): ChoiceItem {
  const h = rng.int(1, 12);
  const m = rng.pick([0, 10, 15, 20, 30, 40, 45, 50]);
  const raw = Math.abs(30 * (h % 12) - 5.5 * m);
  const angle = Math.min(raw, 360 - raw);
  const fmt = (v: number) => `${Number.isInteger(v) ? v : v.toFixed(1)}°`;
  const wrong = [angle + 15, Math.abs(angle - 7.5) || 22.5, angle + 30, Math.abs(angle - 30) || 45]
    .filter((v) => v !== angle && v <= 180).map(fmt);
  return choice(rng, `clk:${h}:${m}`, 'Clock', `What is the angle between the hour and minute hands at ${h}:${String(m).padStart(2, '0')}?`,
    fmt(angle), rng.shuffle([...new Set(wrong)]).slice(0, 3),
    `Angle = |30 × ${h % 12} − 5.5 × ${m}| = ${fmt(raw)}${raw > 180 ? `, so the smaller angle is ${fmt(angle)}` : ''}.`);
}

function calendar(rng: Rng): ChoiceItem {
  const start = rng.int(0, 6);
  const from = rng.int(1, 9);
  const gap = rng.int(9, 28 - from); // stays inside the month
  const to = from + gap;
  const month = rng.pick(['January', 'March', 'May', 'July', 'August', 'October', 'December']);
  const answer = DAYS[(start + gap) % 7];
  const wrong = [DAYS[(start + gap + 1) % 7], DAYS[(start + gap + 6) % 7], DAYS[(start + gap + 2) % 7]];
  return choice(rng, `cal:${start}:${from}:${to}`, 'Calendar', `If ${from} ${month} is a ${DAYS[start]}, what day is ${to} ${month}?`,
    answer, wrong, `${gap} days later. ${gap} = ${Math.floor(gap / 7)} weeks + ${gap % 7} day${gap % 7 === 1 ? '' : 's'}, so ${gap % 7} day${gap % 7 === 1 ? '' : 's'} after ${DAYS[start]}: ${answer}.`);
}

// ── Number analogy ───────────────────────────────────────────────────────────

const ANALOGY_RULES: { f: (n: number) => number; how: string }[] = [
  { f: (n) => n * n, how: 'square' },
  { f: (n) => n * n * n, how: 'cube' },
  { f: (n) => n * n + 1, how: 'square plus 1' },
  { f: (n) => n * n - 1, how: 'square minus 1' },
  { f: (n) => 2 * n + 1, how: 'double plus 1' },
  { f: (n) => n * (n + 1), how: 'n × (n + 1)' },
];

function analogy(rng: Rng): ChoiceItem {
  const rule = rng.pick(ANALOGY_RULES);
  const a = rng.int(2, 6);
  let b = rng.int(3, rule.how === 'cube' ? 9 : 12);
  if (b === a) b += 1;
  const answer = rule.f(b);
  return choice(rng, `ana:${rule.how}:${a}:${b}`, 'Number analogy', 'Find the missing number:', String(answer),
    nearNumbers(rng, answer, [1, -1, 2, b, -b, 3]), `${a} → ${rule.f(a)} is the ${rule.how} rule, so ${b} → ${answer}.`,
    `${a} : ${rule.f(a)} :: ${b} : ?`);
}

const KIND_FNS: Record<ReasoningKind, (rng: Rng) => ChoiceItem> = {
  series: numberSeries, letters: letterSeries, coding, odd: oddOneOut, directions,
  clock: (rng) => (rng.next() < 0.5 ? clockAngle(rng) : calendar(rng)), calendar, analogy,
};

export function reasoningItem(kind: ReasoningKind | 'mixed', rng: Rng): ChoiceItem {
  if (kind === 'mixed') {
    const k = rng.pick(['series', 'letters', 'coding', 'odd', 'directions', 'clock', 'analogy'] as const);
    return KIND_FNS[k](rng);
  }
  return KIND_FNS[kind](rng);
}

export function reasoningSet(kind: ReasoningKind | 'mixed', rng: Rng, count: number): ChoiceItem[] {
  const out: ChoiceItem[] = [];
  const seen = new Set<string>();
  let guard = 0;
  while (out.length < count && guard < count * 30) {
    guard += 1;
    const next = reasoningItem(kind, rng);
    if (seen.has(next.id) || next.options.length !== 4) continue;
    seen.add(next.id);
    out.push(next);
  }
  return out;
}
