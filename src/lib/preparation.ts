import { localDateStr, type UserStats } from './stats';

export function preparationSummary(stats: UserStats, goal: number, now = new Date()) {
  const target = Number.isFinite(goal) && goal > 0 ? Math.min(50, Math.round(goal)) : 20;
  const today = localDateStr(now);
  const answered = Math.max(0, stats.dailyActivity?.[today] || 0);
  const remaining = Math.max(0, target - answered);
  const week = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(now);
    date.setDate(date.getDate() - 6 + index);
    const key = localDateStr(date);
    return { key, label: date.toLocaleDateString('en-IN', { weekday: 'short' }), count: Math.max(0, stats.dailyActivity?.[key] || 0) };
  });
  // Small samples are a suggestion, never a claim of mastery or weakness.
  const focus = Object.values(stats.byTopic || {})
    .filter(item => item.total >= 5 && item.correct / item.total < 0.7 && item.topic && item.subject)
    .sort((a, b) => a.correct / a.total - b.correct / b.total || b.total - a.total)[0];
  const recentMistakes = (stats.recentAttempts || []).filter(item => !item.correct);
  return { target, today, answered, remaining, week, focus, recentMistakes,
    activeDays: week.filter(day => day.count > 0).length,
    sessionSize: Math.min(10, remaining || 10),
    percent: Math.min(100, Math.round(answered / target * 100)),
  };
}
