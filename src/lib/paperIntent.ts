/**
 * "Practise this paper" from a public paper page (/papers/<slug>, built by
 * scripts/generate-paper-pages.ts) links to the paper inside the app:
 *
 *   /exam-detail/<commission>/<exam name>/<year>/<exam type>?from=/papers/<slug>
 *
 * A signed-out visitor cannot open that page. Instead of dropping them on the home
 * page, the app keeps the paper they asked for here, asks them to sign in for that
 * paper, and opens it as soon as they are signed in, also after Google sends them
 * back to the site root. If they close the sign-in box, they go back to the page
 * they came from (`from`).
 */

const KEY = 'pg_paper_intent_v1';
/** Long enough for a Google sign-in round trip; an old wish is never acted on. */
const MAX_AGE_MS = 30 * 60 * 1000;

export interface PaperIntent {
  commission: string;
  examName: string;
  year: number;
  examType: string;
  /** Public page to go back to if the visitor closes sign-in. */
  from: string | null;
  at: number;
}

function decode(part: string): string {
  try { return decodeURIComponent(part); } catch { return part; }
}

/** Only our own public paper pages are accepted as a way back. */
export function safeFromPath(value: string | null | undefined): string | null {
  if (!value) return null;
  const path = value.trim();
  if (!/^\/(papers\/[a-z0-9-]{1,160}|police-si-pyq)$/.test(path)) return null;
  return path;
}

/** Reads an /exam-detail address; null when it is not a complete one. */
export function parseExamDetailPath(pathname: string, search = ''): Omit<PaperIntent, 'at'> | null {
  const parts = pathname.replace(/^\/+/, '').split('/').map(decode);
  if (parts[0] !== 'exam-detail') return null;
  const [, commission, examName, yearText, examType] = parts;
  const year = Number.parseInt(yearText || '', 10);
  if (!commission || !examName || !Number.isInteger(year) || year < 1900 || year > 2100) return null;
  const from = safeFromPath(new URLSearchParams(search).get('from'));
  return { commission, examName, year, examType: examType || '', from };
}

export function rememberPaperIntent(intent: Omit<PaperIntent, 'at'>, now = Date.now()): void {
  try { localStorage.setItem(KEY, JSON.stringify({ ...intent, at: now })); } catch { /* storage blocked */ }
}

function read(now: number): PaperIntent | null {
  let raw: string | null = null;
  try { raw = localStorage.getItem(KEY); } catch { return null; }
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<PaperIntent>;
    const fresh = typeof v.at === 'number' && now - v.at >= 0 && now - v.at < MAX_AGE_MS;
    if (!fresh || typeof v.commission !== 'string' || typeof v.examName !== 'string' ||
        typeof v.year !== 'number' || !v.commission || !v.examName) {
      clearPaperIntent();
      return null;
    }
    return {
      commission: v.commission,
      examName: v.examName,
      year: v.year,
      examType: typeof v.examType === 'string' ? v.examType : '',
      from: safeFromPath(v.from ?? null),
      at: v.at as number,
    };
  } catch {
    clearPaperIntent();
    return null;
  }
}

/** The paper still waiting for sign-in, without using it up. */
export function peekPaperIntent(now = Date.now()): PaperIntent | null {
  return read(now);
}

/** The paper still waiting for sign-in; it is forgotten once taken. */
export function takePaperIntent(now = Date.now()): PaperIntent | null {
  const intent = read(now);
  clearPaperIntent();
  return intent;
}

export function clearPaperIntent(): void {
  try { localStorage.removeItem(KEY); } catch { /* storage blocked */ }
}

const KEEP_UPPER = /^(APPSC|TSPSC|TGPSC|UPSC|TSLPRB|APSLPRB|AP|TS|SI|GS|AEE|EEE|ME|AO|CDPO|DAO|FBO|FSO|FRO|EO|TPBO|CDS|CAPF|CISF|LDCE|EPFO|APFC|CSE|NTR|I|II|III|IV|V)$/i;

/** "TSLPRB Constable Prelims 2022" from the stored exam name and year. */
export function paperTitle(intent: Pick<PaperIntent, 'examName' | 'year'>): string {
  const name = intent.examName
    .trim()
    .replace(/\s+/g, ' ')
    .split(' ')
    .map(w => (KEEP_UPPER.test(w) || /\d/.test(w) ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()))
    .join(' ');
  return `${name} ${intent.year}`;
}
