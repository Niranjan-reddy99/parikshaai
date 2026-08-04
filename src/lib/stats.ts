export interface RecentAttempt {
  q: string;
  correct: boolean;
  subject: string;
  topic: string;
  subtopic?: string;
  pattern_tag?: string;
  time: string;
}

export interface UserStats {
  bySubject: Record<string, { correct: number; total: number }>;
  byTopic: Record<string, { subject: string; topic: string; subtopic: string; correct: number; total: number }>;
  byPattern: Record<string, { correct: number; total: number }>;
  streak: number;
  lastActiveDate: string;
  xp: number;
  totalAnswered: number;
  recentAttempts: RecentAttempt[];
  dailyActivity: Record<string, number>; // ISO date → questions answered
}

const KEY = (uid: string) => `pyq_stats_${uid}`;

// Streak/daily-activity must key off the user's own calendar day, not UTC —
// Date's getFullYear/getMonth/getDate read local wall-clock components, so
// this naturally uses whatever timezone the device is set to (IST for this
// app's users), unlike toISOString() which is always UTC and can put a
// late-night practice session on the wrong day.
export function localDateStr(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

// A function, not a shared constant object — `getStats` used to spread a
// single module-level EMPTY object, which is only a *shallow* copy: the
// nested collections (bySubject, byTopic, etc.) stayed the same object
// reference across every call. Any updateStats() call mutated those nested
// objects in place, permanently polluting the "empty" template for the rest
// of the page's lifetime — including for a different, unrelated uid that
// had never been saved before. Returning a fresh object per call fixes it.
function emptyStats(): UserStats {
  return {
    bySubject: {}, byTopic: {}, byPattern: {}, streak: 0, lastActiveDate: '', xp: 0,
    totalAnswered: 0, recentAttempts: [], dailyActivity: {},
  };
}

export function getStats(uid: string): UserStats {
  try {
    const raw = localStorage.getItem(KEY(uid));
    if (raw) return { ...emptyStats(), ...JSON.parse(raw) };
  } catch {}
  return emptyStats();
}

export function updateStats(
  uid: string,
  subject: string,
  topic: string,
  questionText: string,
  correct: boolean,
  startTimeMs: number,
  subtopic?: string,
  pattern_tag?: string,
): UserStats {
  const stats = getStats(uid);
  if (!stats.byTopic) stats.byTopic = {};
  if (!stats.byPattern) stats.byPattern = {};

  // Subject accuracy
  if (!stats.bySubject[subject]) stats.bySubject[subject] = { correct: 0, total: 0 };
  stats.bySubject[subject].total++;
  if (correct) stats.bySubject[subject].correct++;
  stats.totalAnswered++;

  // Topic accuracy
  const topicKey = `${subject}::${topic}`;
  if (!stats.byTopic[topicKey]) stats.byTopic[topicKey] = { subject, topic, subtopic: subtopic || '', correct: 0, total: 0 };
  stats.byTopic[topicKey].total++;
  if (correct) stats.byTopic[topicKey].correct++;

  // Pattern accuracy
  if (pattern_tag) {
    if (!stats.byPattern[pattern_tag]) stats.byPattern[pattern_tag] = { correct: 0, total: 0 };
    stats.byPattern[pattern_tag].total++;
    if (correct) stats.byPattern[pattern_tag].correct++;
  }

  // Streak
  const today = localDateStr();
  if (stats.lastActiveDate !== today) {
    const yesterday = localDateStr(new Date(Date.now() - 86_400_000));
    stats.streak = stats.lastActiveDate === yesterday ? stats.streak + 1 : 1;
    stats.lastActiveDate = today;
  }

  // Daily activity heatmap
  if (!stats.dailyActivity) stats.dailyActivity = {};
  stats.dailyActivity[today] = (stats.dailyActivity[today] || 0) + 1;

  // XP
  stats.xp += correct ? 10 : 2;

  // Recent attempts (keep last 20)
  const secs = Math.round((Date.now() - startTimeMs) / 1000);
  const timeStr = secs >= 60 ? `${Math.floor(secs / 60)}m ${secs % 60}s` : `${secs}s`;
  stats.recentAttempts.unshift({
    q: questionText.slice(0, 90),
    correct, subject, topic,
    subtopic: subtopic || undefined,
    pattern_tag: pattern_tag || undefined,
    time: timeStr,
  });
  stats.recentAttempts = stats.recentAttempts.slice(0, 20);

  localStorage.setItem(KEY(uid), JSON.stringify(stats));

  return stats;
}


export function xpToLevel(xp: number): { level: number; levelName: string; xpNext: number } {
  const thresholds = [0, 500, 1200, 2500, 5000, 10000, 20000];
  const names = ['Novice', 'Aspirant', 'Scholar', 'Expert', 'Master', 'Legend', 'Champion'];
  let level = 0;
  for (let i = 0; i < thresholds.length; i++) {
    if (xp >= thresholds[i]) level = i;
  }
  return { level: level + 1, levelName: names[level], xpNext: thresholds[level + 1] ?? xp + 1000 };
}
