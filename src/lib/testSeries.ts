/**
 * Test Series: free ranked open mocks (backend/routers/test_series.py).
 * API calls, shared types, IST time formatting and the on-device copy of answers.
 */
import { API_BASE, apiFetch } from './api';

export type TestPhase = 'upcoming' | 'live' | 'closed' | 'results';
export type AttemptStatus = 'in_progress' | 'submitted' | 'auto_submitted';

/** The exam series shown as tabs. A test belongs to one through its `series` field. */
export const SERIES = [
  { key: 'appsc-group-1', label: 'APPSC Group 1', short: 'Group 1', te: 'గ్రూప్ 1' },
  { key: 'appsc-group-2', label: 'APPSC Group 2', short: 'Group 2', te: 'గ్రూప్ 2' },
] as const;

/** The series a bank exam belongs to ("APPSC GROUP 2 PRELIMS" → appsc-group-2), or null. */
export function seriesForExam(examName: string | null | undefined): string | null {
  const name = (examName || '').toUpperCase();
  if (!/APPSC/.test(name)) return null;
  if (/GROUP[\s-]*(1|I)(?![IV0-9])/.test(name)) return 'appsc-group-1';
  if (/GROUP[\s-]*(2|II)(?![IV0-9])/.test(name)) return 'appsc-group-2';
  return null;
}

/** Andhra Pradesh districts, suggested in the register form (students may type any other). */
export const AP_DISTRICTS = [
  'Alluri Sitharama Raju', 'Anakapalli', 'Ananthapuramu', 'Annamayya', 'Bapatla', 'Chittoor',
  'Dr. B.R. Ambedkar Konaseema', 'East Godavari', 'Eluru', 'Guntur', 'Kakinada', 'Krishna', 'Kurnool',
  'Nandyal', 'NTR', 'Palnadu', 'Parvathipuram Manyam', 'Prakasam', 'Sri Potti Sriramulu Nellore',
  'Sri Sathya Sai', 'Srikakulam', 'Tirupati', 'Visakhapatnam', 'Vizianagaram', 'West Godavari', 'YSR Kadapa',
] as const;

export function seriesLabel(key: string | null | undefined): string {
  return SERIES.find(s => s.key === key)?.label ?? '';
}

export interface TestInfo {
  slug: string;
  series: string;
  title: string;
  exam_name: string;
  description: string;
  start_opens_at: string;
  start_closes_at: string;
  duration_minutes: number;
  results_at: string;
  question_count: number;
  marking: { correct: number; wrong: number };
  phase: TestPhase;
  ends_by: string;
  pdf_url: string | null;
  pdf_url_te: string | null;
}

export interface TestListItem extends TestInfo {
  me: { registered: boolean; attempt: AttemptStatus | null; deadline_at: string | null };
}

export interface AttemptView {
  status: AttemptStatus;
  started_at: string;
  deadline_at: string;
  submitted_at: string | null;
  ranked: boolean;
  server_now: string;
}

export interface Registration {
  /** Short name as on the rank list: "Ravi R." */
  name: string;
  district: string;
  medium: 'en' | 'te';
  show_on_leaderboard: boolean;
  /** Hall-ticket number, e.g. "G2-00427". */
  roll_no: string | null;
}

export interface TestDetail extends TestInfo {
  server_now: string;
  registered_count: number | null;
  me: null | {
    registered: boolean;
    registration: Registration | null;
    attempt: AttemptView | null;
  };
}

export interface MyTest extends TestInfo {
  attempt: AttemptStatus;
  ranked: boolean;
  started_at: string;
  deadline_at: string | null;
  result: null | {
    score: number; rank: number | null; percentile: number | null;
    correct: number; wrong: number; unattempted: number;
  };
}

export interface PaperQuestion {
  id: string;
  number: number;
  question: string;
  passage: string | null;
  options: Record<string, string>;
  subject: string;
  image_url: string | null;
}

export interface StartResponse {
  test: TestInfo;
  attempt: AttemptView;
  answers: Record<string, string>;
  marked: string[];
  questions: PaperQuestion[];
}

export interface SubjectScore { total: number; correct: number; wrong: number; score: number }

export interface ReviewQuestion extends PaperQuestion {
  your_answer: string | null;
  correct_answer: string;
  status: 'correct' | 'wrong' | 'unattempted';
  marked: boolean;
  explanation: string;
  explanation_te: string;
  topic: string;
}

export interface ResultResponse {
  test: TestInfo;
  result: null | {
    score: number; correct: number; wrong: number; unattempted: number; time_taken_s: number;
    subject_scores: Record<string, SubjectScore>; rank: number | null; percentile: number | null;
    /** Rank among the students from the same district (only for a ranked attempt with a district). */
    district?: { name: string; rank: number; students: number } | null;
  };
  ranked: boolean;
  stats: { students: number; topper_score: number | null; average_score: number | null };
  review: ReviewQuestion[];
}

export interface BoardRow {
  rank: number; name: string; score: number; correct: number; wrong: number; time_taken_s: number; is_me: boolean;
}

export interface BoardResponse {
  test: TestInfo;
  top: BoardRow[];
  me: null | { score: number; rank: number; percentile: number; correct: number; wrong: number; time_taken_s: number };
}

export class TestSeriesError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await apiFetch(`${API_BASE}${path}`, {
      ...init,
      headers: { 'Content-Type': 'application/json', ...(init.headers || {}) },
    });
  } catch {
    throw new TestSeriesError(0, 'No internet connection. Check your connection and try again.');
  }
  if (!res.ok) {
    let message = '';
    try {
      const data = await res.json();
      message = typeof data?.detail === 'string' ? data.detail : '';
    } catch { /* not JSON */ }
    if (!message) {
      message = res.status === 401
        ? 'Please sign in again.'
        : res.status >= 500
          ? 'Our server is busy. Please try again in a moment.'
          : 'Something went wrong. Please try again.';
    }
    throw new TestSeriesError(res.status, message);
  }
  return res.json() as Promise<T>;
}

const enc = encodeURIComponent;

export const testSeriesApi = {
  list: (series?: string) =>
    call<{ server_now: string; tests: TestListItem[] }>(`/test-series${series ? `?series=${enc(series)}` : ''}`),
  mine: () => call<{ tests: MyTest[] }>('/test-series/mine'),
  detail: (slug: string) => call<TestDetail>(`/test-series/${enc(slug)}`),
  register: (slug: string, body: { district: string; medium: 'en' | 'te'; show_on_leaderboard: boolean }) =>
    call<{ registered: boolean; roll_no: string | null }>(`/test-series/${enc(slug)}/register`, { method: 'POST', body: JSON.stringify(body) }),
  start: (slug: string) => call<StartResponse>(`/test-series/${enc(slug)}/start`, { method: 'POST' }),
  save: (slug: string, body: SaveBody) =>
    call<{ saved: boolean; reason?: string; attempt: AttemptView }>(`/test-series/${enc(slug)}/save`, {
      method: 'POST', body: JSON.stringify(body),
    }),
  submit: (slug: string, body: SaveBody) =>
    call<{ submitted: boolean; already: boolean; results_at: string }>(`/test-series/${enc(slug)}/submit`, {
      method: 'POST', body: JSON.stringify(body),
    }),
  result: (slug: string) => call<ResultResponse>(`/test-series/${enc(slug)}/result`),
  leaderboard: (slug: string) => call<BoardResponse>(`/test-series/${enc(slug)}/leaderboard`),
};

export interface SaveBody { answers: Record<string, string>; marked: string[]; tab_switches: number }

// ── Time ─────────────────────────────────────────────────────────────────────

const IST = 'Asia/Kolkata';

/** "Sun, 4 Jan · 9:00 AM" in India time. */
export function formatWhen(iso: string): string {
  const d = new Date(iso);
  const day = d.toLocaleDateString('en-IN', { timeZone: IST, weekday: 'short', day: 'numeric', month: 'short' });
  return `${day} · ${formatTime(iso)}`;
}

/** "9:00 AM" in India time. */
export function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('en-IN', { timeZone: IST, hour: 'numeric', minute: '2-digit', hour12: true })
    .replace(/\s?(am|pm)$/i, m => m.toUpperCase());
}

/** "2 h 30 min", "45 min". */
export function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return `${m} min`;
  return m ? `${h} h ${m} min` : `${h} h`;
}

/** Countdown text: "2 d 4 h", "3 h 05 min", "12:04" (under an hour, mm:ss). */
export function formatCountdown(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (d) return `${d} d ${h} h`;
  if (h) return `${h} h ${String(m).padStart(2, '0')} min`;
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

/** Exam clock: "1:59:30" or "09:30". */
export function formatClock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mmss = `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  return h ? `${h}:${mmss}` : mmss;
}

/** Time taken: "1 h 12 min", "8 min 30 s". */
export function formatTaken(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (h) return `${h} h ${m} min`;
  return s && m < 10 ? `${m} min ${s} s` : `${m} min`;
}

/** Milliseconds to add to Date.now() to get the server's clock. */
export function clockOffset(serverNowIso: string): number {
  const server = Date.parse(serverNowIso);
  return Number.isFinite(server) ? server - Date.now() : 0;
}

export function formatMarks(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0$/, '');
}

// ── Answers kept on the phone (in case the internet drops) ───────────────────

interface LocalCopy { deadline: string; answers: Record<string, string>; marked: string[]; tabSwitches: number }

const localKey = (slug: string) => `pg_ts_answers_${slug}`;

export function readLocalAnswers(slug: string, deadline: string): LocalCopy | null {
  try {
    const raw = localStorage.getItem(localKey(slug));
    if (!raw) return null;
    const copy = JSON.parse(raw) as LocalCopy;
    // A copy from another attempt (another deadline) is not this attempt's.
    if (copy.deadline !== deadline || typeof copy.answers !== 'object') return null;
    return { ...copy, marked: Array.isArray(copy.marked) ? copy.marked : [], tabSwitches: copy.tabSwitches || 0 };
  } catch {
    return null;
  }
}

export function writeLocalAnswers(slug: string, copy: LocalCopy): void {
  try { localStorage.setItem(localKey(slug), JSON.stringify(copy)); } catch { /* storage full or blocked */ }
}

export function clearLocalAnswers(slug: string): void {
  try { localStorage.removeItem(localKey(slug)); } catch { /* storage blocked */ }
}

// ── Address: /test-series and /test-series/<slug> ─────────────────────────────

export function slugFromPath(pathname: string): string | null {
  const m = pathname.match(/^\/test-series\/([a-z0-9][a-z0-9-]{2,79})\/?$/);
  return m ? m[1] : null;
}

/** Inside the app: show one test's page (or the list) by its address, then switch view. */
export function openTestPage(slug: string | null, setView: (view: 'test-series') => void): void {
  const path = slug ? `/test-series/${slug}` : '/test-series';
  if (window.location.pathname !== path) window.history.pushState({ view: 'test-series' }, '', path);
  setView('test-series');
}

export function testUrl(slug: string): string {
  return `https://parikshagpt.in/test-series/${slug}`;
}

// ── Which test to show on the home page and the dashboard ────────────────────

export type Spotlight =
  | { kind: 'live'; test: TestListItem }        // open now and not yet written (or being written)
  | { kind: 'upcoming'; test: TestListItem }    // the next one to register for or wait for
  | { kind: 'result'; test: TestListItem };     // results out for a test the student wrote (first 3 days)

const RESULT_SHOWN_MS = 3 * 86400_000;

/** The one test worth a card right now, or null. `now` is the server's clock. */
export function spotlight(tests: TestListItem[], now: number, series?: string | null): Spotlight | null {
  const list = series ? tests.filter(t => t.series === series) : tests;
  const live = list.find(t => t.phase === 'live' && (!t.me.attempt || t.me.attempt === 'in_progress'));
  if (live) return { kind: 'live', test: live };
  const result = list
    .filter(t => t.phase === 'results' && t.me.attempt && t.me.attempt !== 'in_progress')
    .filter(t => now - Date.parse(t.results_at) < RESULT_SHOWN_MS)
    .sort((a, b) => b.results_at.localeCompare(a.results_at))[0];
  if (result) return { kind: 'result', test: result };
  const next = list
    .filter(t => t.phase === 'upcoming')
    .sort((a, b) => a.start_opens_at.localeCompare(b.start_opens_at))[0];
  return next ? { kind: 'upcoming', test: next } : null;
}

/** Countdown for cards: "15d 04h 22m", "3h 05m", "12m". */
export function formatCountdownLong(ms: number): string {
  const m = Math.max(0, Math.floor(ms / 60000));
  const d = Math.floor(m / 1440);
  const h = Math.floor((m % 1440) / 60);
  const min = m % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (d) return `${d}d ${pad(h)}h ${pad(min)}m`;
  if (h) return `${h}h ${pad(min)}m`;
  return `${Math.max(1, min)}m`;
}

/** Day and date in India time: "Sunday, 4 January". */
export function formatDay(iso: string): string {
  return new Date(iso).toLocaleDateString('en-IN', { timeZone: IST, weekday: 'long', day: 'numeric', month: 'long' });
}

// ── Add to calendar (.ics) ───────────────────────────────────────────────────

function icsStamp(iso: string): string {
  return new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

function icsText(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1');
}

/** A calendar event from the start window, with a reminder 30 minutes before. */
export function calendarFile(test: TestInfo): string {
  const url = testUrl(test.slug);
  const end = new Date(Date.parse(test.start_opens_at) + test.duration_minutes * 60000).toISOString();
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//ParikshaGPT//Test Series//EN', 'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${test.slug}@parikshagpt.in`,
    `DTSTAMP:${icsStamp(new Date().toISOString())}`,
    `DTSTART:${icsStamp(test.start_opens_at)}`,
    `DTEND:${icsStamp(end)}`,
    `SUMMARY:${icsText(`${test.title} (free mock)`)}`,
    `DESCRIPTION:${icsText(`Start between ${formatTime(test.start_opens_at)} and ${formatTime(test.start_closes_at)}. ${url}`)}`,
    `URL:${url}`,
    'BEGIN:VALARM', 'TRIGGER:-PT30M', 'ACTION:DISPLAY', `DESCRIPTION:${icsText(test.title)}`, 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR', '',
  ].join('\r\n');
}

export function downloadCalendar(test: TestInfo): void {
  const blob = new Blob([calendarFile(test)], { type: 'text/calendar;charset=utf-8' });
  const href = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = href;
  a.download = `${test.slug}.ics`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(href), 1000);
}

// ── Sharing ──────────────────────────────────────────────────────────────────

export function shareText(test: TestInfo): string {
  return `${test.title}: free mock test with a rank across Andhra Pradesh. ${formatWhen(test.start_opens_at)}. Register free:`;
}

export function whatsappLink(test: TestInfo): string {
  return `https://wa.me/?text=${encodeURIComponent(`${shareText(test)} ${testUrl(test.slug)}`)}`;
}

export function telegramLink(test: TestInfo): string {
  return `https://t.me/share/url?url=${encodeURIComponent(testUrl(test.slug))}&text=${encodeURIComponent(shareText(test))}`;
}

// ── One shared copy of the list (home card, landing, exam pages ask at once) ──

let listCache: { at: number; signedIn: boolean; data: Promise<{ server_now: string; tests: TestListItem[] }> } | null = null;

/** The test list, fetched at most once a minute per sign-in state. */
export function cachedList(signedIn: boolean): Promise<{ server_now: string; tests: TestListItem[] }> {
  const fresh = listCache && listCache.signedIn === signedIn && Date.now() - listCache.at < 60_000;
  if (!fresh) {
    const data = testSeriesApi.list();
    listCache = { at: Date.now(), signedIn, data };
    data.catch(() => { if (listCache?.data === data) listCache = null; });
  }
  return listCache!.data;
}

export function forgetCachedList(): void {
  listCache = null;
}
