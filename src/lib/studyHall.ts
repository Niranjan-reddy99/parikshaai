import { localDateStr } from './stats';

/* Study Hall focus sessions, kept on this device. A running timer stores its end
   time, so it keeps counting if the student opens another page and comes back. */

const LOG_KEY = (uid: string) => `pyq_focus_log_${uid}`;
const RUN_KEY = (uid: string) => `pyq_focus_run_${uid}`;

export interface FocusRun {
  /** Planned length in minutes. */
  minutes: number;
  /** When the timer ends (ms since epoch), or null while paused. */
  endsAt: number | null;
  /** Milliseconds left, kept while paused. */
  remainingMs: number;
}

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or blocked: the timer still works for this visit */
  }
}

/** Minutes focused per day: { 'YYYY-MM-DD': minutes }. */
export function readFocusLog(uid: string): Record<string, number> {
  return read<Record<string, number>>(LOG_KEY(uid), {});
}

export function addFocusMinutes(uid: string, minutes: number, date = new Date()) {
  if (minutes <= 0) return;
  const log = readFocusLog(uid);
  const key = localDateStr(date);
  log[key] = (log[key] || 0) + Math.round(minutes);
  write(LOG_KEY(uid), log);
}

export function readFocusRun(uid: string): FocusRun | null {
  return read<FocusRun | null>(RUN_KEY(uid), null);
}

export function saveFocusRun(uid: string, run: FocusRun | null) {
  write(RUN_KEY(uid), run);
}

/** The last 7 days of focus minutes, oldest first. */
export function focusWeek(uid: string, now = new Date()) {
  const log = readFocusLog(uid);
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(now);
    d.setDate(d.getDate() - (6 - i));
    const key = localDateStr(d);
    return { key, label: d.toLocaleDateString('en-IN', { weekday: 'short' }), minutes: log[key] || 0, isToday: i === 6 };
  });
}

export function formatMinutes(total: number) {
  const h = Math.floor(total / 60);
  const m = Math.round(total % 60);
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}
