import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// Chrome/Android tint the browser's own toolbar and status-bar area using
// <meta name="theme-color">. It's static in index.html, so switching the
// in-app light/dark toggle without updating it leaves the browser chrome
// showing a stale, mismatched color band above the page's real background.
export function syncThemeColorMeta(theme: 'light' | 'dark') {
  try {
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (meta) meta.content = theme === 'dark' ? '#060e1c' : '#ffffff';
  } catch { /* non-fatal */ }
}

// Races a promise against a timer so a hung request (e.g. a stuck auth-token
// refresh or a network call that never settles) can't leave a loading state
// stuck forever with no recovery path — it always resolves or rejects within
// `timeoutMs`, even if the original promise itself keeps dangling in the
// background.
export function withTimeout<T>(promise: Promise<T>, timeoutMs: number, message: string): Promise<T> {
  let timer: number | null = null;
  const timeout = new Promise<never>((_, reject) => {
    timer = window.setTimeout(() => reject(new Error(message)), timeoutMs);
  });
  return Promise.race([promise, timeout]).finally(() => {
    if (timer !== null) window.clearTimeout(timer);
  }) as Promise<T>;
}

export function formatTime(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (h > 0) return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
}

export function normalizeSubject(raw: string): string {
  const s = (raw || '').toLowerCase();
  // Checked first: 'agriculture' contains 'culture', which would otherwise send it to History.
  if (s.includes('agricultur')) return 'Agriculture';
  if (s.includes('education') || s.includes('pedagogy')) return 'Education & Pedagogy';
  if (s.includes('polity') || s.includes('constitution') || s.includes('governance') || s.includes('political science')) return 'Polity';
  if (s.includes('history') || s.includes('art') || s.includes('culture') || s.includes('heritage') || s.includes('medieval') || s.includes('ancient') || s.includes('modern')) return 'History';
  if (s.includes('environment') || s.includes('ecology') || s.includes('biodiversity') || s.includes('climate') || s.includes('forest') || s.includes('wildlife')) return 'Environment';
  if (s.includes('geography') || s.includes('geograph')) return 'Geography';
  if (s.includes('economy') || s.includes('economic') || s.includes('finance') || s.includes('budget') || s.includes('banking') || s.includes('market')) return 'Economy';
  if (s.includes('science') || s.includes('tech') || s.includes('space') || s.includes('defence') || s.includes('biology') || s.includes('physics') || s.includes('chemistry') || s.includes('computer')) return 'Science & Technology';
  if (s.includes('current') || s.includes('recent') || s.includes('news')) return 'Current Affairs';
  if (s.includes('english') || s.includes('language') || s.includes('grammar') || s.includes('verbal') || s.includes('comprehension')) return 'English';
  if (s.includes('reasoning') || s.includes('aptitude') || s.includes('quantitative') || s.includes('math') || s.includes('logical') || s.includes('numerical')) return 'Reasoning & Aptitude';
  if (s.includes('social') || s.includes('society') || s.includes('welfare') || s.includes('tribal') || s.includes('caste') || s.includes('women')) return 'Social Issues';
  if (s.includes('general knowledge') || s.includes('gk') || s.includes('general')) return 'General Knowledge';
  const first = raw.split('/')[0].trim();
  return first || 'General Knowledge';
}

/**
 * The subjects students pick from. Every other subject (Social Issues, General Knowledge,
 * Agriculture, Education & Pedagogy…) is grouped under "Others" in subject lists.
 * Order is the order the chips and cards are shown in.
 */
export const MAIN_SUBJECTS = [
  'Polity',
  'Economy',
  'Science & Technology',
  'Geography',
  'History',
  'Environment',
  'Current Affairs',
  'Logical Reasoning',
  'Quantitative Aptitude',
  'English Language',
] as const;
export const OTHER_SUBJECTS = 'Others';

const MAIN_SUBJECT_ALIASES: Record<string, string> = {
  'science & tech': 'Science & Technology',
  'science and technology': 'Science & Technology',
  'english': 'English Language',
  'quant': 'Quantitative Aptitude',
  'reasoning': 'Logical Reasoning',
};

/** One of MAIN_SUBJECTS, or "Others" for any other (or missing) subject. */
export function subjectGroup(subject: string | null | undefined): string {
  const s = (subject || '').trim();
  if (!s) return OTHER_SUBJECTS;
  const main = MAIN_SUBJECTS.find((m) => m.toLowerCase() === s.toLowerCase());
  if (main) return main;
  return MAIN_SUBJECT_ALIASES[s.toLowerCase()] ?? OTHER_SUBJECTS;
}

/** Sort key for subject groups: main subjects in their fixed order, "Others" last. */
export function subjectGroupOrder(group: string): number {
  const i = (MAIN_SUBJECTS as readonly string[]).indexOf(group);
  return i === -1 ? MAIN_SUBJECTS.length : i;
}

/** True when a question's subject belongs to the chosen subject chip ("All", a main subject, or "Others"). */
export function matchesSubjectFilter(subject: string | null | undefined, filter: string): boolean {
  return filter === 'All' || subject === filter || subjectGroup(subject) === filter;
}
