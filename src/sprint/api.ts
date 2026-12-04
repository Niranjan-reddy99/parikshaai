import { avatarIdFromUrl, profilePhoto } from '../lib/avatars';
import type { DailyRecord } from './storage';

/**
 * Sprint's calls to the backend (backend/routers/sprint.py). Only the daily
 * challenge talks to the server: the score is saved for the leaderboard (guests
 * anonymously, by device), and a signed-in student's row shows their name.
 * The sign-in code is loaded only when it is needed, so the page stays light.
 */

// Same rule as src/lib/api.ts, repeated here so this page does not pull in the
// sign-in library before it is needed.
const API_BASE = (
  (typeof window !== 'undefined' ? window.__APP_CONFIG__?.VITE_API_URL : undefined) ||
  (import.meta.env.VITE_API_URL as string | undefined) ||
  'https://api.parikshagpt.in'
).replace(/\/$/, '');

export interface BoardRow {
  rank: number;
  name: string;
  score: number;
  is_me: boolean;
  /** A signed-in student's chosen illustrated avatar (never their photo). */
  avatar?: string | null;
}

export interface Board {
  date: string;
  players: number;
  top: BoardRow[];
  me: {
    score: number;
    /** Position among everyone who played today, guests included. */
    position: number;
    /** Share of the other players today with a lower score (null when playing alone). */
    beat_percent: number | null;
    /** Where the score would sit on the named leaderboard. */
    board_rank: number;
    on_board: boolean;
  } | null;
}

export interface SignedInUser {
  name: string;
  token: string;
  /** Their chosen avatar or Google photo, for their own header and rows. */
  photo: string | null;
  /** The illustrated avatar they chose, shown to others on the leaderboard. */
  avatarId: string | null;
}

async function supabaseClient() {
  const mod = await import('../supabase');
  return mod.supabase;
}

/** The signed-in student, or null. Never throws. */
export async function currentUser(): Promise<SignedInUser | null> {
  try {
    const supabase = await supabaseClient();
    const { data } = await supabase.auth.getSession();
    const session = data.session;
    if (!session?.access_token) return null;
    const meta = (session.user.user_metadata ?? {}) as Record<string, unknown>;
    const name = String(meta.full_name || meta.name || session.user.email?.split('@')[0] || 'Aspirant');
    const photo = profilePhoto(meta);
    return { name, token: session.access_token, photo, avatarId: avatarIdFromUrl(photo) };
  } catch {
    return null;
  }
}

const RETURN_KEY = 'pyq_sprint_return_at';

/**
 * Google sign-in. The app's sign-in returns to the home page, so we leave a note
 * that main.tsx reads to send the student back to /sprint afterwards.
 */
export async function signIn(): Promise<void> {
  try { localStorage.setItem(RETURN_KEY, String(Date.now())); } catch { /* ignore */ }
  // Inside the Android app, Google sign-in goes through the app's own screen.
  const native = (window as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.();
  if (native) {
    window.location.assign('/');
    return;
  }
  const supabase = await supabaseClient();
  await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: window.location.origin, queryParams: { prompt: 'select_account' } },
  });
}

async function call(path: string, init: RequestInit = {}, token?: string): Promise<Response> {
  const headers = new Headers(init.headers || {});
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (init.body) headers.set('Content-Type', 'application/json');
  return fetch(`${API_BASE}${path}`, { ...init, headers });
}

export async function submitDaily(record: DailyRecord, device: string, token?: string, avatarId?: string | null): Promise<boolean> {
  try {
    const res = await call('/sprint/daily', {
      method: 'POST',
      body: JSON.stringify({
        date: record.date,
        device_id: device,
        score: record.score,
        maths_correct: record.mathsCorrect,
        choice_correct: record.choiceCorrect,
        choice_total: record.choiceTotal,
        accuracy: record.accuracy,
        duration_ms: record.durationMs,
        avatar_id: avatarId ?? null,
      }),
    }, token);
    return res.ok;
  } catch {
    return false;
  }
}

/** Moves today's guest score onto the signed-in student's name. */
export async function claimDaily(date: string, device: string, token: string, avatarId?: string | null): Promise<boolean> {
  try {
    const res = await call('/sprint/daily/claim', { method: 'POST', body: JSON.stringify({ date, device_id: device, avatar_id: avatarId ?? null }) }, token);
    return res.ok;
  } catch {
    return false;
  }
}

export async function fetchBoard(date: string, device: string, token?: string): Promise<Board | null> {
  try {
    const res = await call(`/sprint/daily/board?date=${encodeURIComponent(date)}&device_id=${encodeURIComponent(device)}`, {}, token);
    if (!res.ok) return null;
    return (await res.json()) as Board;
  } catch {
    return null;
  }
}

/** Number of players today, for the home screen. */
export async function fetchPlayers(date: string): Promise<number | null> {
  const board = await fetchBoard(date, '');
  return board ? board.players : null;
}

// ── Analytics (loaded after the page is up, so it never slows the start) ────

let analytics: Promise<typeof import('../lib/posthog')> | null = null;

export function track(event: string, props: Record<string, unknown> = {}): void {
  if (!analytics) {
    analytics = import('../lib/posthog').then((m) => { m.initPostHog(); return m; });
  }
  void analytics.then((m) => m.phCapture(event, { surface: 'sprint', ...props })).catch(() => undefined);
}
