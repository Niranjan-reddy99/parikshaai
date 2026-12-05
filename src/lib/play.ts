import { API_BASE, apiFetch } from './api';

/** A question as the Battle screen uses it. Answers are fetched separately. */
export interface PlayQuestion {
  id: string;
  text: string;
  options: { A: string; B: string; C: string; D: string };
  subject: string;
  exam: string;
  year: number | null;
}

type RawQuestion = {
  id?: string | number;
  question_text?: string;
  question?: string;
  option_a?: string;
  option_b?: string;
  option_c?: string;
  option_d?: string;
  options?: { A?: string; B?: string; C?: string; D?: string };
  subject?: string;
  exam_name?: string;
  exam?: string;
  exam_year?: number;
  year?: number;
  has_image?: boolean;
};

/* Match-the-following tables, diagrams and picture questions cannot be read in a
   15-second round, so quick-play games skip them. */
const SLOW_MARKERS = ['__MATCH__:', '__DIAGRAM__:'];

export function toPlayQuestion(raw: RawQuestion): PlayQuestion | null {
  const id = raw.id === undefined || raw.id === null ? '' : String(raw.id);
  const text = String(raw.question_text ?? raw.question ?? '').trim();
  const options = {
    A: String(raw.option_a ?? raw.options?.A ?? '').trim(),
    B: String(raw.option_b ?? raw.options?.B ?? '').trim(),
    C: String(raw.option_c ?? raw.options?.C ?? '').trim(),
    D: String(raw.option_d ?? raw.options?.D ?? '').trim(),
  };
  if (!id || !text || Object.values(options).some(option => !option)) return null;
  if (raw.has_image) return null;
  if ([text, ...Object.values(options)].some(value => SLOW_MARKERS.some(marker => value.includes(marker)))) return null;
  return {
    id,
    text,
    options,
    subject: String(raw.subject || 'General'),
    exam: String(raw.exam_name ?? raw.exam ?? ''),
    year: Number(raw.exam_year ?? raw.year) || null,
  };
}

/** Random questions from real papers of one exam board. */
export async function fetchPlayQuestions(commission: string, count: number): Promise<PlayQuestion[]> {
  const params = new URLSearchParams({ commission, count: String(count) });
  const res = await apiFetch(`${API_BASE}/practice?${params}`);
  if (!res.ok) throw new Error(res.status === 429 ? 'Too many requests. Try again in a minute.' : 'Could not load questions. Check your connection and try again.');
  const data = await res.json();
  const list: RawQuestion[] = Array.isArray(data?.questions) ? data.questions : [];
  return list.map(toPlayQuestion).filter((q): q is PlayQuestion => q !== null);
}

/** Accepted answer letters for one question, or [] when the answer is not known. */
export async function fetchAcceptedAnswers(questionId: string): Promise<string[]> {
  try {
    const res = await apiFetch(`${API_BASE}/questions/${encodeURIComponent(questionId)}`);
    if (!res.ok) return [];
    const data = await res.json();
    const list = Array.isArray(data?.correct_answers) ? data.correct_answers : Array.isArray(data?.answers) ? data.answers : [];
    const letters = new Set<string>(
      list.map((item: unknown) => String(item || '').trim().toUpperCase()).filter((item: string) => ['A', 'B', 'C', 'D'].includes(item)),
    );
    const single = String(data?.correct_answer ?? data?.answer ?? '').trim().toUpperCase();
    if (['A', 'B', 'C', 'D'].includes(single)) letters.add(single);
    return [...letters];
  } catch {
    return [];
  }
}

/** The exam board the student chose on Home, or a sensible default. */
export function readTargetCommission(userId: string): string {
  try {
    return localStorage.getItem(`pyq_targetcommission_${userId}`) || 'APPSC';
  } catch {
    return 'APPSC';
  }
}

/** The explanation for one question, written on first request and cached by the
    server. Returns null when it cannot be loaded. */
export async function fetchExplanation(questionId: string): Promise<string | null> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 40_000);
  try {
    const res = await apiFetch(`${API_BASE}/explanation/${encodeURIComponent(questionId)}`, { signal: controller.signal });
    if (!res.ok) return null;
    const data = await res.json();
    const text = String(data?.explanation ?? '').trim();
    return text || null;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}
