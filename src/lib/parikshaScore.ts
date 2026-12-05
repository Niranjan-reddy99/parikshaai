import { type UserStats, localDateStr } from './stats';

/**
 * Pariksha Score: one number from 300 to 900 that sums up how ready a student is,
 * like a credit score. It is built only from the student's own practice:
 *   accuracy    40%  share of answers that were right (needs 20+ answers to count fully)
 *   coverage    20%  how many of the 7 main subjects have 10+ answers
 *   consistency 20%  days practised out of the last 14
 *   practice    20%  how many questions answered in total (full marks at 1,000)
 * It is not a prediction of an exam result, and the app never says it is.
 */

export const SCORE_MIN = 300;
export const SCORE_MAX = 900;

export const SCORE_SUBJECTS: { name: string; keys: string[] }[] = [
  { name: 'History & Culture', keys: ['history', 'culture', 'art'] },
  { name: 'Polity', keys: ['polity', 'governance', 'constitu'] },
  { name: 'Geography', keys: ['geography', 'geo'] },
  { name: 'Economy', keys: ['economy', 'economic', 'finance'] },
  { name: 'Science & Tech', keys: ['science', 'tech', 'biology', 'physics', 'chemistry'] },
  { name: 'Environment', keys: ['environment', 'ecology', 'enviro'] },
  { name: 'Current Affairs', keys: ['current', 'affairs', 'news'] },
];

export type ScorePartKey = 'accuracy' | 'coverage' | 'consistency' | 'practice';

export interface ScorePart {
  key: ScorePartKey;
  label: string;
  /** 0–100 */
  value: number;
  detail: string;
}

export interface ParikshaScore {
  score: number;
  band: 'Just starting' | 'Building up' | 'On track' | 'Exam-ready';
  parts: ScorePart[];
  /** A plain next step that would raise the score most. */
  tip: string;
}

const WEIGHTS: Record<ScorePartKey, number> = { accuracy: 0.4, coverage: 0.2, consistency: 0.2, practice: 0.2 };

const clamp = (n: number) => Math.max(0, Math.min(100, n));

export function computeParikshaScore(stats: Partial<UserStats> | null | undefined, now = new Date()): ParikshaScore {
  const bySubject = stats?.bySubject || {};
  const entries = Object.entries(bySubject);
  const answered = entries.reduce((sum, [, v]) => sum + (v?.total || 0), 0);
  const correct = entries.reduce((sum, [, v]) => sum + (v?.correct || 0), 0);

  // Accuracy only counts fully once there are enough answers to mean something.
  const rawAccuracy = answered > 0 ? (correct / answered) * 100 : 0;
  const accuracy = clamp(rawAccuracy * Math.min(1, answered / 20));

  const coveredSubjects = SCORE_SUBJECTS.filter(subject => {
    const total = entries
      .filter(([name]) => subject.keys.some(key => name.toLowerCase().includes(key)))
      .reduce((sum, [, v]) => sum + (v?.total || 0), 0);
    return total >= 10;
  }).length;
  const coverage = clamp((coveredSubjects / SCORE_SUBJECTS.length) * 100);

  let activeDays = 0;
  for (let i = 0; i < 14; i++) {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    if ((stats?.dailyActivity?.[localDateStr(d)] || 0) > 0) activeDays++;
  }
  const consistency = clamp((activeDays / 14) * 100);

  const practice = clamp(Math.sqrt(Math.min(answered, 1000) / 1000) * 100);

  const values: Record<ScorePartKey, number> = { accuracy, coverage, consistency, practice };
  const weighted = (Object.keys(WEIGHTS) as ScorePartKey[]).reduce((sum, key) => sum + values[key] * WEIGHTS[key], 0);
  const score = Math.round(SCORE_MIN + (weighted / 100) * (SCORE_MAX - SCORE_MIN));

  const band: ParikshaScore['band'] = score < 450 ? 'Just starting' : score < 600 ? 'Building up' : score < 750 ? 'On track' : 'Exam-ready';

  const parts: ScorePart[] = [
    { key: 'accuracy', label: 'Accuracy', value: Math.round(accuracy), detail: answered > 0 ? `${Math.round(rawAccuracy)}% right` : 'No answers yet' },
    { key: 'coverage', label: 'Subjects covered', value: Math.round(coverage), detail: `${coveredSubjects} of ${SCORE_SUBJECTS.length} subjects` },
    { key: 'consistency', label: 'Consistency', value: Math.round(consistency), detail: `${activeDays} of last 14 days` },
    { key: 'practice', label: 'Practice', value: Math.round(practice), detail: `${answered.toLocaleString('en-IN')} answered` },
  ];

  // The tip targets whichever part would add the most points if raised to 100.
  const gaps = parts.map(part => ({ key: part.key, gain: (100 - part.value) * WEIGHTS[part.key] }));
  const weakest = gaps.sort((a, b) => b.gain - a.gain)[0]?.key;
  const tips: Record<ScorePartKey, string> = {
    accuracy: answered < 20 ? 'Answer 20 questions to unlock your accuracy points.' : 'Review the questions you got wrong to lift your accuracy.',
    coverage: 'Practise a subject you haven’t tried yet to cover more of the syllabus.',
    consistency: 'Practise a little every day. Daily streaks add points fastest.',
    practice: 'Keep answering questions. Every 100 more adds points.',
  };

  return { score, band, parts, tip: tips[weakest ?? 'practice'] };
}
