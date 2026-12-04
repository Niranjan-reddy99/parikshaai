import { gkSet, GK_CATEGORIES, type GkCategory } from './facts';
import { mathsRound, MATHS_DRILLS, type MathsDrill } from './maths';
import { reasoningSet, REASONING_DRILLS, type ReasoningKind } from './reasoning';
import { createRng, istDate } from './rng';
import type { Item, Outcome, RunResult, Session } from './types';

/** Sessions, scoring and rank titles for Sprint. */

export const DAILY_MATHS_SECONDS = 60;
export const DAILY_REASONING = 5;
export const DAILY_GK = 5;
export const PRACTICE_MATHS_SECONDS = 60;
export const PRACTICE_SET_SIZE = 10;

export function dailySession(date: string = istDate()): Session {
  const rng = createRng(`pariksha-sprint:${date}`);
  return {
    mode: 'daily',
    key: date,
    title: "Today's Challenge",
    rounds: [
      { type: 'timed', label: 'Maths', seconds: DAILY_MATHS_SECONDS, items: mathsRound('mixed', rng) },
      { type: 'set', label: 'Reasoning', items: reasoningSet('mixed', rng, DAILY_REASONING) },
      { type: 'set', label: 'GK', items: gkSet('mixed', rng, DAILY_GK) },
    ],
  };
}

const freshSeed = () => `${Date.now()}:${Math.random()}`;

export function mathsSession(drill: MathsDrill): Session {
  const label = MATHS_DRILLS.find((d) => d.key === drill)?.label ?? 'Maths';
  return {
    mode: 'maths', key: drill, title: `${label} · 60 seconds`,
    rounds: [{ type: 'timed', label, seconds: PRACTICE_MATHS_SECONDS, items: mathsRound(drill, createRng(freshSeed())) }],
  };
}

export function reasoningSession(kind: ReasoningKind | 'mixed'): Session {
  const label = REASONING_DRILLS.find((d) => d.key === kind)?.label ?? 'Reasoning';
  return {
    mode: 'reasoning', key: kind, title: label,
    rounds: [{ type: 'set', label, items: reasoningSet(kind, createRng(freshSeed()), PRACTICE_SET_SIZE) }],
  };
}

export function gkSession(cat: GkCategory | 'mixed', recentlySeen: Set<string> = new Set()): Session {
  const label = GK_CATEGORIES.find((c) => c.key === cat)?.label ?? 'GK';
  return {
    mode: 'gk', key: cat, title: `${label} GK`,
    rounds: [{ type: 'set', label, items: gkSet(cat, createRng(freshSeed()), PRACTICE_SET_SIZE, recentlySeen) }],
  };
}

export function recallSession(items: Item[]): Session {
  return { mode: 'recall', key: 'recall', title: 'Recall', rounds: [{ type: 'set', label: 'Recall', items }] };
}

// ── Scoring ─────────────────────────────────────────────────────────────────

export const MATHS_POINTS = 5;
export const CHOICE_POINTS = 20;
export const SPEED_BONUS_MAX = 10;
export const COMBO_AFTER = 3;
export const COMBO_MULTIPLIER = 1.5;

/** Up to +10 for a choice answered within 3 seconds, one point less per extra second. */
export function speedBonus(ms: number): number {
  const seconds = ms / 1000;
  if (seconds <= 3) return SPEED_BONUS_MAX;
  return Math.max(0, SPEED_BONUS_MAX - Math.ceil(seconds - 3));
}

/** Points for one right answer. `streakBefore` = right answers in a row before it. */
export function pointsFor(item: Item, ms: number, streakBefore: number): number {
  const base = item.kind === 'typed' ? MATHS_POINTS : CHOICE_POINTS + speedBonus(ms);
  return Math.round(streakBefore >= COMBO_AFTER ? base * COMBO_MULTIPLIER : base);
}

/** Highest daily score possible: used by the server to reject impossible scores. */
export const DAILY_MAX_SCORE =
  Math.round(60 * MATHS_POINTS * COMBO_MULTIPLIER) +
  (DAILY_REASONING + DAILY_GK) * Math.round((CHOICE_POINTS + SPEED_BONUS_MAX) * COMBO_MULTIPLIER);

export function summarise(session: Session, outcomes: Outcome[], durationMs: number): RunResult {
  const maths = outcomes.filter((o) => o.item.kind === 'typed');
  const choices = outcomes.filter((o) => o.item.kind === 'choice');
  const attempts = outcomes.reduce((n, o) => n + (o.correct ? 1 : 0) + o.mistakes + (o.skipped ? 1 : 0), 0);
  const correct = outcomes.filter((o) => o.correct).length;
  return {
    mode: session.mode,
    key: session.key,
    title: session.title,
    date: istDate(),
    score: outcomes.reduce((n, o) => n + o.points, 0),
    outcomes,
    mathsCorrect: maths.filter((o) => o.correct).length,
    choiceCorrect: choices.filter((o) => o.correct).length,
    choiceTotal: choices.length,
    accuracy: attempts ? Math.round((correct / attempts) * 100) : 0,
    durationMs,
  };
}

// ── Rank titles (daily challenge) ───────────────────────────────────────────

export const RANKS: { min: number; title: string }[] = [
  { min: 0, title: 'Constable' },
  { min: 100, title: 'Head Constable' },
  { min: 200, title: 'Sub-Inspector' },
  { min: 300, title: 'Inspector' },
  { min: 400, title: 'DSP' },
  { min: 520, title: 'Collector' },
  { min: 650, title: 'IAS Topper' },
];

export function rankFor(score: number): { title: string; next: { title: string; needed: number } | null } {
  let index = 0;
  RANKS.forEach((r, i) => { if (score >= r.min) index = i; });
  const next = RANKS[index + 1];
  return { title: RANKS[index].title, next: next ? { title: next.title, needed: next.min - score } : null };
}

/** Wordle-style row: 🟩 right, 🟥 wrong, for the choice questions. */
export function emojiGrid(outcomes: Outcome[]): string {
  return outcomes.filter((o) => o.item.kind === 'choice').map((o) => (o.correct ? '🟩' : '🟥')).join('');
}

export function shareText(result: RunResult, url: string, grid: string = emojiGrid(result.outcomes)): string {
  const rank = rankFor(result.score);
  const lines = result.mode === 'daily'
    ? [
      `ParikshaGPT Sprint · ${formatDate(result.date)}`,
      `${result.score} points · ${rank.title} 🎖`,
      `Maths ${result.mathsCorrect} in 60s · ${grid}`,
      `Can you beat me? ${url}`,
    ]
    : [
      `ParikshaGPT Sprint · ${result.title}`,
      `${result.score} points · ${result.accuracy}% accuracy`,
      `Try it: ${url}`,
    ];
  return lines.join('\n');
}

export function formatDate(date: string): string {
  const d = new Date(`${date}T00:00:00`);
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}
