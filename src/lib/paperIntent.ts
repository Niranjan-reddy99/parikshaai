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
  if (!/^\/(papers\/[a-z0-9-]{1,160}|police-si-pyq|questions(\/[a-z0-9-]{1,80}){1,2})$/.test(path)) return null;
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

// ── Topics ──────────────────────────────────────────────────────────────────
/*
 * "Practise" on a public topic page (/questions/<subject>/<topic>, built by
 * scripts/generate-topic-pages.ts) links to
 *
 *   /practice-topic?subject=<subject>&topic=<topic>&from=/questions/<subject>/<topic>&total=<N>&free=<M>
 *
 * `total` is how many questions the topic has and `free` how many the page showed
 * for free (both optional). A signed-out visitor is asked to sign in for that topic
 * first; closing the sign-in box takes them back to the topic page. Once signed in,
 * a Premium student goes straight into the topic's practice. A free student has
 * already had the page's free questions, so they see the Premium screen for that
 * topic instead of the app's 5-question free sample.
 */

const TOPIC_KEY = 'pg_topic_intent_v1';

export interface TopicIntent {
  subject: string;
  topic: string;
  from: string | null;
  /** Questions in the topic, as the topic page said; null when unknown. */
  total?: number | null;
  /** Questions the topic page showed for free; null when unknown. */
  free?: number | null;
  at: number;
}

const cleanName = (v: string | null): string => (v ?? '').replace(/\s+/g, ' ').trim().slice(0, 120);

/** A whole count from an address or from storage; null unless it is 1 to 100,000. */
const cleanCount = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && /^\d{1,6}$/.test(v.trim()) ? Number(v.trim()) : NaN;
  return Number.isInteger(n) && n >= 1 && n <= 100_000 ? n : null;
};

/** Reads a /practice-topic address; null when it is not a complete one. */
export function parseTopicPath(pathname: string, search = ''): Omit<TopicIntent, 'at'> | null {
  if (pathname.replace(/\/+$/, '') !== '/practice-topic') return null;
  const q = new URLSearchParams(search);
  const subject = cleanName(q.get('subject'));
  const topic = cleanName(q.get('topic'));
  if (!subject || !topic) return null;
  return { subject, topic, from: safeFromPath(q.get('from')), total: cleanCount(q.get('total')), free: cleanCount(q.get('free')) };
}

export function rememberTopicIntent(intent: Omit<TopicIntent, 'at'>, now = Date.now()): void {
  try { localStorage.setItem(TOPIC_KEY, JSON.stringify({ ...intent, at: now })); } catch { /* storage blocked */ }
}

function readTopic(now: number): TopicIntent | null {
  let raw: string | null = null;
  try { raw = localStorage.getItem(TOPIC_KEY); } catch { return null; }
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<TopicIntent>;
    const fresh = typeof v.at === 'number' && now - v.at >= 0 && now - v.at < MAX_AGE_MS;
    const subject = cleanName(typeof v.subject === 'string' ? v.subject : null);
    const topic = cleanName(typeof v.topic === 'string' ? v.topic : null);
    if (!fresh || !subject || !topic) {
      clearTopicIntent();
      return null;
    }
    return {
      subject,
      topic,
      from: safeFromPath(v.from ?? null),
      total: cleanCount(v.total),
      free: cleanCount(v.free),
      at: v.at as number,
    };
  } catch {
    clearTopicIntent();
    return null;
  }
}

/** The topic still waiting for sign-in, without using it up. */
export function peekTopicIntent(now = Date.now()): TopicIntent | null {
  return readTopic(now);
}

/** The topic still waiting for sign-in; it is forgotten once taken. */
export function takeTopicIntent(now = Date.now()): TopicIntent | null {
  const intent = readTopic(now);
  clearTopicIntent();
  return intent;
}

export function clearTopicIntent(): void {
  try { localStorage.removeItem(TOPIC_KEY); } catch { /* storage blocked */ }
}
