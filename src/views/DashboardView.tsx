import { useMemo, useState } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { type CommissionMap, type View } from '../types/index';
import { type RecentAttempt, type UserStats } from '../lib/stats';
import { PracticeWeek } from '../components/PracticeWeek';

interface DashboardViewProps {
  user: { displayName: string | null; uid: string };
  availableSubjects: string[];
  commissionMap: CommissionMap;
  stats: UserStats;
  setView: (v: View) => void;
  openCommission?: (c: string) => void;
  startPractice: (examName: string, year: number, subject?: string, topic?: string) => void;
  onOpenFeed?: (subject?: string) => void;
}

const TARGET_ACCURACY = 70;

function percent(correct: number, total: number): number {
  return total > 0 ? Math.round((correct / total) * 100) : 0;
}

function parseAttemptTimeToSeconds(value: string): number {
  const raw = (value || '').trim().toLowerCase();
  if (!raw) return 0;
  const minuteMatch = raw.match(/(\d+)m/);
  const secondMatch = raw.match(/(\d+)s/);
  const minutes = minuteMatch ? Number(minuteMatch[1]) : 0;
  const seconds = secondMatch ? Number(secondMatch[1]) : 0;
  return minutes * 60 + seconds;
}

function formatSeconds(totalSeconds: number): string {
  const safe = Math.max(Math.round(totalSeconds || 0), 0);
  if (!safe) return 'No signal';
  if (safe >= 60) return `${Math.floor(safe / 60)}m ${safe % 60}s`;
  return `${safe}s`;
}

function readinessLabel(score: number): string {
  if (score >= 85) return 'Exam Ready';
  if (score >= 65) return 'Advanced';
  if (score >= 35) return 'Intermediate';
  return 'Beginner';
}

function readinessTone(score: number): string {
  if (score >= 85) return 'You are close to exam rhythm. Protect accuracy and keep revising mistakes.';
  if (score >= 65) return 'You have a useful base. Weak-area recovery will now move the score fastest.';
  if (score >= 35) return 'You are building consistency. One focused subject block at a time is enough.';
  return 'Start with short diagnostic sets. The goal is signal, not volume.';
}

function Card({
  children,
  className = '',
  style,
}: {
  children: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
}) {
  return (
    <section
      className={`progress-redesign-card ${className}`}
      style={style}
    >
      {children}
    </section>
  );
}

function SectionTitle({
  eyebrow,
  title,
  subtitle,
}: {
  eyebrow?: string;
  title: string;
  subtitle?: string;
}) {
  return (
    <div className="progress-section-title">
      {eyebrow && <span>{eyebrow}</span>}
      <h2>{title}</h2>
      {subtitle && <p>{subtitle}</p>}
    </div>
  );
}

function getFirstExam(commissionMap: CommissionMap) {
  const firstCommission = Object.keys(commissionMap || {})[0];
  if (!firstCommission) return null;
  const firstExam = Object.values(commissionMap[firstCommission] || {})[0];
  if (!firstExam) return null;
  return { commission: firstCommission, exam: firstExam };
}

export function DashboardView({
  user,
  availableSubjects,
  commissionMap,
  stats,
  setView,
  openCommission,
  startPractice,
  onOpenFeed,
}: DashboardViewProps) {
  const [showAdvanced, setShowAdvanced] = useState(false);

  const subjectRows = useMemo(() => {
    return Object.entries(stats.bySubject || {})
      .map(([subject, value]) => ({
        subject,
        correct: value.correct,
        total: value.total,
        accuracy: percent(value.correct, value.total),
      }))
      .sort((a, b) => b.total - a.total);
  }, [stats.bySubject]);

  const totalCorrect = useMemo(
    () => subjectRows.reduce((sum, row) => sum + row.correct, 0),
    [subjectRows],
  );
  const totalAnswered = stats.totalAnswered || subjectRows.reduce((sum, row) => sum + row.total, 0);
  const overallAccuracy = percent(totalCorrect, totalAnswered);
  const hasData = totalAnswered > 0;

  const strongSubjects = useMemo(() => {
    return subjectRows
      .filter((row) => row.total >= 5)
      .sort((a, b) => b.accuracy - a.accuracy || b.total - a.total)
      .slice(0, 3);
  }, [subjectRows]);

  const weakSubjects = useMemo(() => {
    return subjectRows
      .filter((row) => row.total >= 5)
      .sort((a, b) => a.accuracy - b.accuracy || b.total - a.total)
      .slice(0, 3);
  }, [subjectRows]);

  const topicRows = useMemo(() => {
    return Object.values(stats.byTopic || {})
      .filter((row) => row.total >= 2)
      .map((row) => ({
        subject: row.subject || 'General',
        topic: row.topic || row.subtopic || 'General',
        subtopic: row.subtopic,
        correct: row.correct,
        total: row.total,
        accuracy: percent(row.correct, row.total),
      }))
      .sort((a, b) => a.accuracy - b.accuracy || b.total - a.total)
      .slice(0, 4);
  }, [stats.byTopic]);

  const recentAttempts = useMemo(
    () => (stats.recentAttempts || []).slice(0, 20),
    [stats.recentAttempts],
  );

  const recentAccuracyTrend = useMemo(() => {
    const ordered = [...recentAttempts].reverse();
    const windowSize = 5;
    return ordered.map((_, index) => {
      const slice = ordered.slice(Math.max(0, index - windowSize + 1), index + 1);
      return {
        name: `Q${index + 1}`,
        accuracy: Math.round((slice.filter((attempt) => attempt.correct).length / slice.length) * 100),
      };
    });
  }, [recentAttempts]);

  const recentMistakes = useMemo(() => {
    return recentAttempts
      .filter((attempt) => !attempt.correct)
      .slice(0, 5);
  }, [recentAttempts]);

  const averagePaceSeconds = useMemo(() => {
    const times = recentAttempts
      .map((attempt) => parseAttemptTimeToSeconds(attempt.time))
      .filter((value) => value > 0);
    if (!times.length) return 0;
    return Math.round(times.reduce((sum, value) => sum + value, 0) / times.length);
  }, [recentAttempts]);

  const paceBreakdown = useMemo(() => {
    return recentAttempts.reduce(
      (acc, attempt) => {
        const seconds = parseAttemptTimeToSeconds(attempt.time);
        if (!seconds) return acc;
        if (seconds <= 30) acc.fast += 1;
        else if (seconds <= 60) acc.balanced += 1;
        else acc.slow += 1;
        return acc;
      },
      { fast: 0, balanced: 0, slow: 0 },
    );
  }, [recentAttempts]);

  const activeDays = useMemo(
    () => Object.values(stats.dailyActivity || {}).filter((count) => count > 0).length,
    [stats.dailyActivity],
  );

  const readiness = useMemo(() => {
    const volumeScore = Math.min((totalAnswered / 500) * 100, 100);
    // Strong/weak subjects already require >=5 attempts before they count
    // (below). Readiness' accuracy component had no such guard, so a handful
    // of early answers could swing the whole score — shrink accuracy toward
    // a neutral midpoint until there's enough volume to trust it.
    const ACCURACY_CONFIDENCE_FLOOR = 20;
    const accuracyConfidence = Math.min(totalAnswered / ACCURACY_CONFIDENCE_FLOOR, 1);
    const accuracyScore = accuracyConfidence * overallAccuracy + (1 - accuracyConfidence) * 50;
    const consistencyScore = Math.min((stats.streak / 14) * 100, 100);
    const breadthTarget = Math.max(Math.min(availableSubjects.length || 6, 8), 4);
    const breadthScore = Math.min((subjectRows.length / breadthTarget) * 100, 100);
    return Math.round(
      volumeScore * 0.3 +
      accuracyScore * 0.45 +
      consistencyScore * 0.15 +
      breadthScore * 0.1,
    );
  }, [availableSubjects.length, overallAccuracy, stats.streak, subjectRows.length, totalAnswered]);

  const patternRows = useMemo(() => {
    return Object.entries(stats.byPattern || {})
      .filter(([, value]) => value.total >= 2)
      .map(([pattern, value]) => ({
        pattern: pattern.replace(/-/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase()),
        correct: value.correct,
        total: value.total,
        accuracy: percent(value.correct, value.total),
      }))
      .sort((a, b) => a.accuracy - b.accuracy || b.total - a.total)
      .slice(0, 5);
  }, [stats.byPattern]);

  const coverageSummary = useMemo(() => {
    const topicCount = Object.keys(stats.byTopic || {}).length;
    const patternCount = Object.keys(stats.byPattern || {}).length;
    return {
      subjects: subjectRows.length,
      topics: topicCount,
      patterns: patternCount,
      activeDays,
    };
  }, [activeDays, stats.byPattern, stats.byTopic, subjectRows.length]);

  const focusSubject = weakSubjects[0] || null;
  const focusTopic = topicRows[0] || null;
  const focusTitle = focusTopic
    ? `${focusTopic.subject}: ${focusTopic.topic}`
    : focusSubject?.subject || 'Build your first practice signal';
  const focusDescription = focusTopic
    ? `${focusTopic.accuracy}% accuracy across ${focusTopic.total} attempts. Review errors here before starting broad practice.`
    : focusSubject
      ? `${focusSubject.accuracy}% accuracy from ${focusSubject.total} attempts. This is the clearest recovery area.`
      : 'Answer a short diagnostic set so ParikshaGPT can identify your strengths and weak areas.';

  const recommendations = useMemo(() => {
    const items: string[] = [];
    if (!hasData) {
      return [
        'Start with a 20-question mixed practice set to create your baseline.',
        'After the set, review every wrong answer before attempting a new one.',
        'Come back here once you have solved a few questions across 2-3 subjects.',
      ];
    }
    if (focusTopic) {
      items.push(`Do a focused 20-question block on ${focusTopic.topic} in ${focusTopic.subject}.`);
    } else if (focusSubject) {
      items.push(`Revise core notes for ${focusSubject.subject}, then solve one short PYQ set.`);
    }
    if (overallAccuracy < TARGET_ACCURACY) {
      items.push(`Bring accuracy from ${overallAccuracy}% to ${TARGET_ACCURACY}% before increasing speed.`);
    } else {
      items.push('Maintain accuracy with mixed revision sets instead of only comfort-zone topics.');
    }
    if (averagePaceSeconds > 60) {
      items.push(`Your recent average pace is ${formatSeconds(averagePaceSeconds)}. Practice timed elimination on easier questions.`);
    } else if (averagePaceSeconds > 0) {
      items.push(`Your recent pace is ${formatSeconds(averagePaceSeconds)} per question. Keep review quality high.`);
    }
    if (stats.streak < 3) {
      items.push('Do one small session today to rebuild consistency.');
    }
    return items.slice(0, 4);
  }, [averagePaceSeconds, focusSubject, focusTopic, hasData, overallAccuracy, stats.streak]);

  const firstExam = useMemo(() => getFirstExam(commissionMap), [commissionMap]);

  const recentActivity = useMemo(() => {
    const attempts = recentAttempts.slice(0, 5).map((attempt: RecentAttempt) => ({
      title: attempt.correct ? 'Correct practice attempt' : 'Mistake to review',
      detail: `${attempt.subject || 'General'} - ${attempt.topic || 'Practice'}${attempt.time ? ` - ${attempt.time}` : ''}`,
      tone: attempt.correct ? 'good' : 'review',
    }));
    if (attempts.length) return attempts;
    return Object.entries(stats.dailyActivity || {})
      .filter(([, count]) => count > 0)
      .sort(([a], [b]) => b.localeCompare(a))
      .slice(0, 4)
      .map(([date, count]) => ({
        title: `${count} questions solved`,
        detail: new Date(date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
        tone: 'neutral',
      }));
  }, [recentAttempts, stats.dailyActivity]);

  const displayName = user.displayName?.split(' ')[0] || 'Aspirant';

  const startRecommendedPractice = () => {
    if (focusSubject) {
      const exam = firstExam?.exam;
      if (exam) {
        startPractice(exam.fullName, exam.years?.[0] || 2024, focusSubject.subject);
        return;
      }
      onOpenFeed?.(focusSubject.subject);
      return;
    }

    if (firstExam?.exam) {
      startPractice(firstExam.exam.fullName, firstExam.exam.years?.[0] || 2024);
      return;
    }

    setView('home');
  };

  return (
    <div className="dashboard-shell progress-redesign-page">
      <div className="progress-redesign-header">
        <div>
          <span className="progress-kicker">My Progress</span>
          <h1>{displayName}, here is your preparation signal</h1>
          <p>One clean view of where you stand, what is holding you back, and what to do next.</p>
        </div>
        <button className="progress-primary-action" onClick={startRecommendedPractice}>
          Practice next
        </button>
      </div>

      {!hasData ? (
        <Card className="progress-empty-state">
          <SectionTitle
            eyebrow="Current status"
            title="No practice signal yet"
            subtitle="Solve a short set first. This page becomes useful only after it can read your accuracy, weak subjects, and recent mistakes."
          />
          <div className="progress-empty-actions">
            <button onClick={startRecommendedPractice}>Start diagnostic practice</button>
            {firstExam && openCommission && (
              <button className="secondary" onClick={() => openCommission(firstExam.commission)}>
                Browse exams
              </button>
            )}
          </div>
        </Card>
      ) : (
        <>
          <div className="progress-hero-grid">
            <Card className="progress-status-card">
              <SectionTitle eyebrow="Your current status" title="Preparation snapshot" />
              <div className="progress-metric-grid">
                <div>
                  <span>Questions Solved</span>
                  <strong>{totalAnswered.toLocaleString()}</strong>
                </div>
                <div>
                  <span>Accuracy</span>
                  <strong>{overallAccuracy}%</strong>
                </div>
                <div>
                  <span>Current Streak</span>
                  <strong>{stats.streak}d</strong>
                </div>
                <div>
                  <span>Avg Pace</span>
                  <strong>{formatSeconds(averagePaceSeconds)}</strong>
                </div>
              </div>
            </Card>

            <Card className="progress-readiness-card">
              <SectionTitle eyebrow="Exam readiness" title={`${readiness}% ${readinessLabel(readiness)}`} />
              <div className="progress-readiness-track" aria-label={`Exam readiness ${readiness}%`}>
                <div style={{ width: `${readiness}%` }} />
              </div>
              <p>{readinessTone(readiness)}</p>
              <div className="progress-readiness-scale">
                <span>Beginner</span>
                <span>Intermediate</span>
                <span>Advanced</span>
                <span>Ready</span>
              </div>
            </Card>
          </div>

          <div className="progress-trend-grid">
            <Card className="progress-trend-card">
              <SectionTitle
                eyebrow="Performance trend"
                title="Are you improving?"
                subtitle="Rolling accuracy from your recent attempts. It smooths question-by-question spikes."
              />
              {recentAccuracyTrend.length >= 2 ? (
                <div className="progress-chart-wrap">
                  <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={180}>
                    <LineChart data={recentAccuracyTrend} margin={{ top: 8, right: 8, bottom: 0, left: -24 }}>
                      <CartesianGrid stroke="var(--border)" vertical={false} />
                      <XAxis dataKey="name" tick={{ fontSize: 11, fill: 'var(--text-tert)' }} tickLine={false} axisLine={false} />
                      <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: 'var(--text-tert)' }} tickLine={false} axisLine={false} />
                      <Tooltip
                        cursor={{ stroke: 'rgba(37,99,235,0.2)' }}
                        contentStyle={{
                          background: 'var(--bg)',
                          border: '1px solid var(--border)',
                          borderRadius: 8,
                          color: 'var(--text)',
                          boxShadow: '0 14px 30px rgba(15, 23, 42, 0.12)',
                        }}
                        formatter={(value) => [`${value}%`, 'Accuracy']}
                      />
                      <Line
                        type="monotone"
                        dataKey="accuracy"
                        stroke="#2563eb"
                        strokeWidth={3}
                        dot={{ r: 3, strokeWidth: 2, fill: 'var(--bg)' }}
                        activeDot={{ r: 5 }}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <p className="progress-muted-copy">Answer a few more questions to form a reliable trend.</p>
              )}
            </Card>

            <Card className="progress-focus-card">
              <SectionTitle eyebrow="Focus here next" title={focusTitle} subtitle={focusDescription} />
              <button onClick={startRecommendedPractice}>Start focused practice</button>
            </Card>
          </div>

          <Card>
            <SectionTitle
              eyebrow="Strengths and weaknesses"
              title="What is helping you, and what is costing marks"
            />
            <div className="progress-subject-columns">
              <div>
                <h3>Strong Subjects</h3>
                {strongSubjects.length ? (
                  <div className="progress-subject-list">
                    {strongSubjects.map((row) => (
                      <div className="progress-subject-row is-strong" key={row.subject}>
                        <div>
                          <strong>{row.subject}</strong>
                          <span>{row.correct}/{row.total} correct</span>
                        </div>
                        <b>{row.accuracy}%</b>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="progress-muted-copy">Solve at least 5 questions in a subject to classify strengths.</p>
                )}
              </div>

              <div>
                <h3>Weak Subjects</h3>
                {weakSubjects.length ? (
                  <div className="progress-subject-list">
                    {weakSubjects.map((row) => (
                      <div className="progress-subject-row is-weak" key={row.subject}>
                        <div>
                          <strong>{row.subject}</strong>
                          <span>{Math.max(TARGET_ACCURACY - row.accuracy, 0)}% to reach target</span>
                        </div>
                        <b>{row.accuracy}%</b>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="progress-muted-copy">No clear weak subject yet. Keep building the sample size.</p>
                )}
              </div>
            </div>
          </Card>

          <div className="progress-detail-grid">
            <Card>
              <SectionTitle
                eyebrow="Topics costing marks"
                title="Recover marks at topic level"
                subtitle="These are narrower than subjects, so they are easier to fix in one sitting."
              />
              {topicRows.length ? (
                <div className="progress-topic-list">
                  {topicRows.map((row) => (
                    <div className="progress-topic-row" key={`${row.subject}-${row.topic}`}>
                      <div>
                        <strong>{row.topic}</strong>
                        <span>{row.subject}{row.subtopic ? ` - ${row.subtopic}` : ''}</span>
                      </div>
                      <div>
                        <b>{row.accuracy}%</b>
                        <span>{row.correct}/{row.total}</span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="progress-muted-copy">Answer a few more questions in the same topics to reveal topic-level weaknesses.</p>
              )}
            </Card>

            <Card>
              <SectionTitle
                eyebrow="Recent mistakes"
                title="Review before solving more"
                subtitle="A short mistake loop usually improves accuracy faster than another random set."
              />
              {recentMistakes.length ? (
                <div className="progress-mistake-list">
                  {recentMistakes.map((attempt, index) => (
                    <div className="progress-mistake-row" key={`${attempt.q}-${index}`}>
                      <strong>{attempt.subject || 'General'} - {attempt.topic || 'Practice'}</strong>
                      <p>{attempt.q}</p>
                      <span>{attempt.time ? `${attempt.time} spent` : 'Needs review'}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="progress-muted-copy">No recent mistakes in the local trail. Keep the review habit after each set.</p>
              )}
            </Card>
          </div>

          <Card className="progress-advanced-card">
            <div className="progress-advanced-head">
              <SectionTitle
                eyebrow="Advanced insights"
                title="More detail when you need it"
                subtitle="All-subject accuracy, pattern weakness, coverage, and pace are kept here so the main page stays calm."
              />
              <button onClick={() => setShowAdvanced((value) => !value)}>
                {showAdvanced ? 'Hide details' : 'Show details'}
              </button>
            </div>

            {showAdvanced && (
              <div className="progress-advanced-grid">
                <div>
                  <h3>All Subjects</h3>
                  <div className="progress-compact-list">
                    {subjectRows.length ? subjectRows.map((row) => (
                      <div key={row.subject}>
                        <span>{row.subject}</span>
                        <b>{row.accuracy}% - {row.total}Q</b>
                      </div>
                    )) : <p className="progress-muted-copy">No subject data yet.</p>}
                  </div>
                </div>

                <div>
                  <h3>Pattern Weakness</h3>
                  <div className="progress-compact-list">
                    {patternRows.length ? patternRows.map((row) => (
                      <div key={row.pattern}>
                        <span>{row.pattern}</span>
                        <b>{row.accuracy}% - {row.total}Q</b>
                      </div>
                    )) : <p className="progress-muted-copy">Pattern data appears after tagged practice attempts.</p>}
                  </div>
                </div>

                <div>
                  <h3>Coverage</h3>
                  <div className="progress-coverage-grid">
                    <div><strong>{coverageSummary.subjects}</strong><span>Subjects</span></div>
                    <div><strong>{coverageSummary.topics}</strong><span>Topics</span></div>
                    <div><strong>{coverageSummary.patterns}</strong><span>Patterns</span></div>
                    <div><strong>{coverageSummary.activeDays}</strong><span>Active days</span></div>
                  </div>
                </div>

                <div>
                  <h3>Pace Details</h3>
                  <div className="progress-coverage-grid">
                    <div><strong>{paceBreakdown.fast}</strong><span>Fast</span></div>
                    <div><strong>{paceBreakdown.balanced}</strong><span>Balanced</span></div>
                    <div><strong>{paceBreakdown.slow}</strong><span>Slow</span></div>
                    <div><strong>{formatSeconds(averagePaceSeconds)}</strong><span>Average</span></div>
                  </div>
                </div>
              </div>
            )}
          </Card>

          <div className="progress-bottom-grid">
            <Card className="progress-recommendation-card">
              <SectionTitle
                eyebrow="Study recommendations"
                title="What should you do today?"
                subtitle="Based on your recent questions, accuracy, pace, and consistency."
              />
              <div className="progress-recommendation-list">
                {recommendations.map((item, index) => (
                  <div key={item}>
                    <span>{index + 1}</span>
                    <p>{item}</p>
                  </div>
                ))}
              </div>
            </Card>

            <Card className="progress-activity-card">
              <SectionTitle
                eyebrow="Recent activity"
                title="Latest practice trail"
                subtitle={`${activeDays} active day${activeDays === 1 ? '' : 's'} recorded locally.`}
              />
              <PracticeWeek activity={stats.dailyActivity} />
              {recentActivity.length ? (
                <div className="progress-activity-list">
                  {recentActivity.map((item, index) => (
                    <div className={`progress-activity-row ${item.tone}`} key={`${item.title}-${index}`}>
                      <span />
                      <div>
                        <strong>{item.title}</strong>
                        <p>{item.detail}</p>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="progress-muted-copy">Your recent practice will appear here after the next session.</p>
              )}
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
