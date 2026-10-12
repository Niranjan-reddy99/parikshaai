import { localDateStr, type UserStats } from "../../lib/stats";

export function accuracy(correct: number, total: number) {
  return total > 0 ? Math.round((correct / total) * 100) : null;
}

export function paceSeconds(value: string) {
  return (
    Number(value?.match(/(\d+)m/i)?.[1] || 0) * 60 +
    Number(value?.match(/(\d+)s/i)?.[1] || 0)
  );
}

export function paceLabel(seconds: number | null) {
  if (!seconds) return "—";
  return seconds >= 60
    ? `${Math.floor(seconds / 60)}m ${seconds % 60}s`
    : `${seconds}s`;
}

export function progressData(stats: UserStats, now = new Date()) {
  const subjects = Object.entries(stats.bySubject || {})
    .filter(([, value]) => value.total > 0)
    .map(([subject, value]) => ({
      subject,
      ...value,
      accuracy: accuracy(value.correct, value.total)!,
    }))
    .sort((a, b) => b.total - a.total || a.subject.localeCompare(b.subject));
  const taggedAnswered = subjects.reduce((sum, row) => sum + row.total, 0);
  const correct = subjects.reduce((sum, row) => sum + row.correct, 0);
  const totalAnswered = stats.totalAnswered || taggedAnswered;
  const overallAccuracy = accuracy(correct, taggedAnswered);
  const recent = (stats.recentAttempts || []).slice(0, 20);
  const timed = recent
    .map((row) => paceSeconds(row.time))
    .filter((value) => value > 0);
  const averagePace = timed.length
    ? Math.round(timed.reduce((sum, time) => sum + time, 0) / timed.length)
    : null;
  const week = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(now);
    date.setDate(date.getDate() - (6 - index));
    const key = localDateStr(date);
    return {
      key,
      label: date.toLocaleDateString("en", { weekday: "short" }),
      date: date.toLocaleDateString("en", { month: "short", day: "numeric" }),
      count: stats.dailyActivity?.[key] || 0,
    };
  });
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const streak = [localDateStr(now), localDateStr(yesterday)].includes(
    stats.lastActiveDate,
  )
    ? stats.streak || 0
    : 0;
  const topics = Object.entries(stats.byTopic || {})
    .filter(([, row]) => row.total >= 2)
    .map(([id, row]) => ({
      id,
      ...row,
      accuracy: accuracy(row.correct, row.total)!,
    }))
    .sort((a, b) => a.accuracy - b.accuracy || b.total - a.total);
  const focusTopic = topics.find((row) => row.accuracy < 70);
  const focusSubject = [...subjects]
    .filter((row) => row.total >= 5 && row.accuracy < 70)
    .sort((a, b) => a.accuracy - b.accuracy)[0];
  const focus = focusTopic
    ? {
        subject: focusTopic.subject,
        topic: focusTopic.topic || focusTopic.subtopic,
        accuracy: focusTopic.accuracy,
        total: focusTopic.total,
      }
    : focusSubject
      ? { ...focusSubject, topic: "" }
      : null;
  const patterns = Object.entries(stats.byPattern || {})
    .filter(([, row]) => row.total >= 2)
    .map(([pattern, row]) => ({
      pattern: pattern.replace(/-/g, " "),
      ...row,
      accuracy: accuracy(row.correct, row.total)!,
    }))
    .sort((a, b) => a.accuracy - b.accuracy);
  return {
    subjects,
    taggedAnswered,
    totalAnswered,
    overallAccuracy,
    recent,
    averagePace,
    week,
    streak,
    topics,
    focus,
    patterns,
  };
}
