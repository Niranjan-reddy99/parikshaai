import { useMemo } from 'react';
import { ArrowRight, CheckCircle2, Clock3, Flame, Target, TrendingUp, XCircle } from 'lucide-react';
import { type CommissionMap, type View } from '../types/index';
import { type UserStats, localDateStr } from '../lib/stats';

interface DashboardViewProps {
  user: { displayName: string | null; uid: string };
  availableSubjects: string[];
  commissionMap: CommissionMap;
  stats: UserStats;
  setView: (view: View) => void;
  openCommission?: (commission: string) => void;
  startPractice: (examName: string, year: number, subject?: string, topic?: string) => void;
  onOpenFeed?: (subject?: string) => void;
}

function percentage(correct: number, total: number) {
  return total ? Math.round((correct / total) * 100) : 0;
}

function secondsFromLabel(value: string) {
  const minutes = Number(value.match(/(\d+)m/i)?.[1] || 0);
  const seconds = Number(value.match(/(\d+)s/i)?.[1] || 0);
  return minutes * 60 + seconds;
}

function paceLabel(seconds: number) {
  if (!seconds) return '—';
  if (seconds >= 60) return `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
  return `${seconds}s`;
}

function firstAvailableExam(commissionMap: CommissionMap) {
  const preferred = ['APPSC', 'TSPSC', 'UPSC'];
  const commission = preferred.find(item => commissionMap[item]) || Object.keys(commissionMap)[0];
  if (!commission) return null;
  const exam = Object.values(commissionMap[commission] || {})[0];
  return exam ? { commission, exam } : null;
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
  const subjects = useMemo(() => Object.entries(stats.bySubject || {})
    .map(([subject, value]) => ({
      subject,
      correct: value.correct,
      total: value.total,
      accuracy: percentage(value.correct, value.total),
    }))
    .sort((a, b) => b.total - a.total), [stats.bySubject]);

  const totalAnswered = stats.totalAnswered || subjects.reduce((sum, item) => sum + item.total, 0);
  const totalCorrect = subjects.reduce((sum, item) => sum + item.correct, 0);
  const accuracy = percentage(totalCorrect, totalAnswered);
  const recentAttempts = useMemo(() => (stats.recentAttempts || []).slice(0, 12), [stats.recentAttempts]);
  const averagePace = useMemo(() => {
    const values = recentAttempts.map(item => secondsFromLabel(item.time || '')).filter(Boolean);
    return values.length ? Math.round(values.reduce((sum, item) => sum + item, 0) / values.length) : 0;
  }, [recentAttempts]);

  const weakestSubject = useMemo(() => subjects
    .filter(item => item.total >= 3 && item.accuracy < 70)
    .sort((a, b) => a.accuracy - b.accuracy || b.total - a.total)[0] || null, [subjects]);

  const weakestTopic = useMemo(() => Object.values(stats.byTopic || {})
    .filter(item => item.total >= 2 && percentage(item.correct, item.total) < 70)
    .map(item => ({
      subject: item.subject || 'General',
      topic: item.topic || item.subtopic || 'General practice',
      total: item.total,
      accuracy: percentage(item.correct, item.total),
    }))
    .sort((a, b) => a.accuracy - b.accuracy || b.total - a.total)[0] || null, [stats.byTopic]);

  const recentMistakes = recentAttempts.filter(item => !item.correct).slice(0, 4);
  const focusSubject = weakestTopic?.subject || weakestSubject?.subject || null;
  const resolvedFocusSubject = focusSubject
    ? availableSubjects.find(subject => subject.trim().toLowerCase() === focusSubject.trim().toLowerCase()) || null
    : null;
  const firstExam = useMemo(() => firstAvailableExam(commissionMap), [commissionMap]);
  const firstName = user.displayName?.trim().split(/\s+/)[0] || 'Aspirant';
  const hasData = totalAnswered > 0;

  const lastSevenDays = useMemo(() => Array.from({ length: 7 }, (_, index) => {
    const date = new Date(Date.now() - (6 - index) * 86_400_000);
    const key = localDateStr(date);
    return {
      key,
      label: date.toLocaleDateString('en', { weekday: 'short' }).slice(0, 1),
      count: stats.dailyActivity?.[key] || 0,
    };
  }), [stats.dailyActivity]);
  const weeklyTotal = lastSevenDays.reduce((sum, day) => sum + day.count, 0);
  const maxDaily = Math.max(...lastSevenDays.map(day => day.count), 1);

  const openFocusedPractice = () => {
    if (resolvedFocusSubject) {
      onOpenFeed?.(resolvedFocusSubject);
      return;
    }
    if (onOpenFeed) onOpenFeed();
    else setView('feed');
  };

  const openPracticeLibrary = () => {
    if (onOpenFeed) onOpenFeed();
    else setView('feed');
  };

  if (!hasData) {
    return (
      <main className="progress-clean-shell">
        <header className="progress-clean-header">
          <div>
            <h1>Progress</h1>
            <p>Your preparation insights will appear here.</p>
          </div>
        </header>
        <section className="progress-clean-empty">
          <span><TrendingUp size={25} /></span>
          <h2>Build your first progress report</h2>
          <p>Complete a short practice session. We’ll then show your accuracy, weak areas, and recent mistakes.</p>
          <button type="button" onClick={openPracticeLibrary}>Start practice <ArrowRight size={16} /></button>
          {firstExam && openCommission && (
            <button type="button" className="secondary" onClick={() => openCommission(firstExam.commission)}>Browse papers</button>
          )}
        </section>
      </main>
    );
  }

  return (
    <main className="progress-clean-shell">
      <header className="progress-clean-header">
        <div>
          <h1>Progress</h1>
          <p>Here’s how your preparation is moving, {firstName}.</p>
        </div>
        <button type="button" onClick={openPracticeLibrary}>Practice now</button>
      </header>

      <section className="progress-overview-card">
        <div className="progress-score-block">
          <div className="progress-score-ring" style={{ '--progress-score': `${accuracy * 3.6}deg` } as React.CSSProperties}>
            <span><strong>{accuracy}%</strong><small>accuracy</small></span>
          </div>
          <div>
            <span>Overall performance</span>
            <h2>{accuracy >= 70 ? 'You’re on the right track' : accuracy >= 50 ? 'Your base is taking shape' : 'Focus on accuracy first'}</h2>
            <p>Based on {totalAnswered.toLocaleString('en-IN')} answered questions.</p>
          </div>
        </div>
        <div className="progress-quick-metrics">
          <div><Target size={17} /><span>Answered<strong>{totalAnswered.toLocaleString('en-IN')}</strong></span></div>
          <div><Flame size={17} /><span>Streak<strong>{stats.streak || 0} {(stats.streak || 0) === 1 ? 'day' : 'days'}</strong></span></div>
          <div><Clock3 size={17} /><span>Avg. pace<strong>{paceLabel(averagePace)}</strong></span></div>
        </div>
      </section>

      <section className="progress-next-card">
        <div className="progress-next-icon"><Target size={20} /></div>
        <div className="progress-next-copy">
          <span>RECOMMENDED NEXT STEP</span>
          <h2>{weakestTopic ? weakestTopic.topic : weakestSubject?.subject || 'Mixed practice'}</h2>
          <p>{weakestTopic
            ? `${weakestTopic.accuracy}% accuracy in ${weakestTopic.subject}. Review this topic before broad practice.`
            : weakestSubject ? `${weakestSubject.accuracy}% accuracy. A focused set here can recover marks fastest.` : 'Keep practising to identify a clear focus area.'}</p>
        </div>
        <button type="button" onClick={openFocusedPractice}>{resolvedFocusSubject ? `View ${resolvedFocusSubject}` : 'Browse subjects'} <ArrowRight size={15} /></button>
      </section>

      <div className="progress-clean-grid">
        <section className="progress-clean-card">
          <div className="progress-card-heading">
            <div><h2>Subject performance</h2><p>Accuracy from your attempted questions</p></div>
            <button type="button" onClick={() => onOpenFeed?.()}>Practice subjects</button>
          </div>
          <div className="progress-subject-bars">
            {subjects.slice(0, 6).map(subject => (
              <div key={subject.subject} className="progress-subject-bar-row">
                <div><strong>{subject.subject}</strong><span>{subject.total} answered</span></div>
                <div className="progress-subject-track"><span style={{ width: `${subject.accuracy}%` }} /></div>
                <b data-tone={subject.accuracy >= 70 ? 'good' : subject.accuracy >= 50 ? 'mid' : 'low'}>{subject.accuracy}%</b>
              </div>
            ))}
          </div>
        </section>

        <section className="progress-clean-card progress-week-card">
          <div className="progress-card-heading">
            <div><h2>This week</h2><p>{weeklyTotal} questions answered</p></div>
          </div>
          <div className="progress-week-chart">
            {lastSevenDays.map(day => (
              <div key={day.key}>
                <span><i style={{ height: `${Math.max((day.count / maxDaily) * 100, day.count ? 12 : 4)}%` }} /></span>
                <small>{day.label}</small>
              </div>
            ))}
          </div>
          <p className="progress-week-note">{weeklyTotal ? 'Small, consistent sessions build stronger recall.' : 'Complete one short session to begin your weekly rhythm.'}</p>
        </section>
      </div>

      <section className="progress-clean-card progress-recent-card">
        <div className="progress-card-heading">
          <div><h2>Recent mistakes</h2><p>Review these before attempting more questions</p></div>
        </div>
        {recentMistakes.length ? (
          <div className="progress-recent-list">
            {recentMistakes.map((attempt, index) => (
              <div key={`${attempt.q}-${index}`}>
                <span className="progress-mistake-icon"><XCircle size={17} /></span>
                <span><strong>{attempt.topic || attempt.subject || 'Practice question'}</strong><small>{attempt.subject || 'General'}{attempt.time ? ` · ${attempt.time}` : ''}</small></span>
                <button type="button" onClick={() => onOpenFeed?.(attempt.subject)}>Review</button>
              </div>
            ))}
          </div>
        ) : (
          <div className="progress-no-mistakes"><CheckCircle2 size={20} /><span><strong>No recent mistakes</strong><small>Keep reviewing after every session.</small></span></div>
        )}
      </section>
    </main>
  );
}
