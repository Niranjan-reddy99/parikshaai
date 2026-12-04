import type { Item, RunResult } from './types';

/**
 * What Sprint keeps in this browser: best scores, today's challenge result and the
 * recall list (questions to see again). Works without sign-in. Every read and
 * write is guarded, because storage can be blocked (private mode, full disk).
 */
const PREFIX = 'pyq_sprint_v1_';
const KEY = {
  device: `${PREFIX}device`,
  bests: `${PREFIX}bests`,
  daily: `${PREFIX}daily`,
  recall: `${PREFIX}recall`,
  seen: `${PREFIX}seen_gk`,
  played: `${PREFIX}played`,
};

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch { /* storage unavailable: the game still works for this visit */ }
}

export function deviceId(): string {
  let id = read<string>(KEY.device, '');
  if (!/^[a-z0-9-]{16,64}$/.test(id)) {
    id = (typeof crypto !== 'undefined' && 'randomUUID' in crypto)
      ? crypto.randomUUID()
      : `d-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
    write(KEY.device, id);
  }
  return id;
}

// ── Best scores ─────────────────────────────────────────────────────────────

export const bestKey = (mode: string, key: string) => `${mode}:${key}`;

export function readBests(): Record<string, number> {
  return read<Record<string, number>>(KEY.bests, {});
}

/** Saves the score if it beats the best; returns the previous best (0 if none). */
export function recordBest(mode: string, key: string, score: number): number {
  const bests = readBests();
  const k = bestKey(mode, key);
  const previous = bests[k] ?? 0;
  if (score > previous) {
    bests[k] = score;
    write(KEY.bests, bests);
  }
  return previous;
}

// ── Daily challenge ─────────────────────────────────────────────────────────

export interface DailyRecord {
  date: string;
  score: number;
  mathsCorrect: number;
  choiceCorrect: number;
  choiceTotal: number;
  accuracy: number;
  grid: string;
  durationMs: number;
  /** Set once the score reached the server. */
  submitted?: boolean;
}

export function readDaily(date: string): DailyRecord | null {
  return read<Record<string, DailyRecord>>(KEY.daily, {})[date] ?? null;
}

export function saveDaily(record: DailyRecord): void {
  const all = read<Record<string, DailyRecord>>(KEY.daily, {});
  all[record.date] = record;
  // Keep the last 60 days.
  const keep = Object.keys(all).sort().slice(-60);
  write(KEY.daily, Object.fromEntries(keep.map((d) => [d, all[d]])));
}

// ── Recall (spaced repetition) ──────────────────────────────────────────────

/** Minutes until a missed question comes back, by box. Box 4 means learnt. */
const RECALL_GAPS_MIN = [10, 24 * 60, 3 * 24 * 60, 7 * 24 * 60];
const RECALL_LIMIT = 300;

export interface RecallEntry {
  item: Item;
  box: number;
  due: number;
  misses: number;
}

export function readRecall(): Record<string, RecallEntry> {
  return read<Record<string, RecallEntry>>(KEY.recall, {});
}

export function dueRecall(now = Date.now()): RecallEntry[] {
  return Object.values(readRecall()).filter((e) => e.due <= now).sort((a, b) => a.due - b.due);
}

export function nextRecallDue(now = Date.now()): number | null {
  const upcoming = Object.values(readRecall()).map((e) => e.due).filter((d) => d > now);
  return upcoming.length ? Math.min(...upcoming) : null;
}

/**
 * Updates the recall list after a game: a miss goes back to box 0 (due in 10
 * minutes); a right answer to a question already on the list moves it up a box,
 * and after box 3 it leaves the list.
 */
export function updateRecall(results: { item: Item; correct: boolean }[], now = Date.now()): void {
  const all = readRecall();
  for (const { item, correct } of results) {
    const existing = all[item.id];
    if (!correct) {
      all[item.id] = { item, box: 0, due: now + RECALL_GAPS_MIN[0] * 60_000, misses: (existing?.misses ?? 0) + 1 };
    } else if (existing) {
      const box = existing.box + 1;
      if (box >= RECALL_GAPS_MIN.length) delete all[item.id];
      else all[item.id] = { ...existing, box, due: now + RECALL_GAPS_MIN[box] * 60_000 };
    }
  }
  const entries = Object.entries(all);
  if (entries.length > RECALL_LIMIT) {
    entries.sort((a, b) => b[1].due - a[1].due);
    write(KEY.recall, Object.fromEntries(entries.slice(0, RECALL_LIMIT)));
  } else {
    write(KEY.recall, all);
  }
}

// ── GK questions seen recently (so practice rounds don't repeat) ────────────

export function recentlySeenGk(): Set<string> {
  return new Set(read<string[]>(KEY.seen, []));
}

export function markGkSeen(ids: string[]): void {
  const list = [...ids, ...read<string[]>(KEY.seen, []).filter((id) => !ids.includes(id))].slice(0, 120);
  write(KEY.seen, list);
}

// ── Theme and counters ──────────────────────────────────────────────────────

export type Theme = 'dark' | 'light';
/** Sprint uses the app's own theme setting, so both always look the same. */
export function readTheme(): Theme | null {
  try {
    const t = localStorage.getItem('app-theme') || localStorage.getItem('lp-theme');
    return t === 'dark' || t === 'light' ? t : null;
  } catch {
    return null;
  }
}

export function saveTheme(theme: Theme): void {
  try {
    localStorage.setItem('app-theme', theme);
    localStorage.setItem('lp-theme', theme);
  } catch { /* storage unavailable: the choice lasts for this visit */ }
}

export function countPlayed(): number {
  const n = read<number>(KEY.played, 0) + 1;
  write(KEY.played, n);
  return n;
}

export function toDailyRecord(result: RunResult, grid: string): DailyRecord {
  return {
    date: result.date,
    score: result.score,
    mathsCorrect: result.mathsCorrect,
    choiceCorrect: result.choiceCorrect,
    choiceTotal: result.choiceTotal,
    accuracy: result.accuracy,
    grid,
    durationMs: result.durationMs,
  };
}
