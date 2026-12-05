import { useMemo, type CSSProperties } from 'react';
import { ArrowRight, CalendarDays, CheckCircle2, ChevronRight, Flame, Info, Target, XCircle } from 'lucide-react';
import { type CommissionMap, type View } from '../../types/index';
import { type UserStats, localDateStr } from '../../lib/stats';
import { computeParikshaScore } from '../../lib/parikshaScore';
import { ScoreCard } from '../../components/home/ScoreCard';
import { Chiluka } from '../../components/mascot/Chiluka';
import '../../styles/play/progress.css';

/* My Progress in the "Play" design, shared by phone and laptop.
   Everything here comes from the student's own saved practice (UserStats). */

export interface ProgressPageProps {
  user: { displayName: string | null; uid: string };
  availableSubjects: string[];
  commissionMap: CommissionMap;
  stats: UserStats;
  setView: (view: View) => void;
  openCommission?: (commission: string) => void;
  startPractice: (examName: string, year: number, subject?: string, topic?: string) => void;
  onOpenFeed?: (subject?: string) => void;
}

const COLORS = ['#f59e0b', '#7c3aed', '#0284c7', '#16a34a', '#f43f5e', '#ea580c', '#0d9488', '#8b5cf6', '#e11d48', '#059669'];

type Level = 'good' | 'mid' | 'low';

const pct = (correct: number, total: number) => (total ? Math.round((correct / total) * 100) : 0);
const levelOf = (accuracy: number): Level => (accuracy >= 70 ? 'good' : accuracy >= 50 ? 'mid' : 'low');
const rise = (i: number) => ({ '--i': i } as CSSProperties);

function firstAvailableCommission(commissionMap: CommissionMap): string | null {
  const preferred = ['APPSC', 'TSPSC', 'UPSC'];
  return preferred.find(item => commissionMap[item]) || Object.keys(commissionMap)[0] || null;
}

export function ProgressPage({ user, availableSubjects, commissionMap, stats, setView, openCommission, onOpenFeed }: ProgressPageProps) {
  const subjects = useMemo(() => Object.entries(stats.bySubject || {})
    .filter(([, value]) => (value?.total || 0) > 0)
    .map(([subject, value]) => ({ subject, correct: value.correct, total: value.total, accuracy: pct(value.correct, value.total) }))
    .sort((a, b) => b.total - a.total), [stats.bySubject]);

  const totalAnswered = subjects.reduce((sum, item) => sum + item.total, 0) || stats.totalAnswered || 0;
  const totalCorrect = subjects.reduce((sum, item) => sum + item.correct, 0);
  const accuracy = pct(totalCorrect, totalAnswered);
  const score = useMemo(() => computeParikshaScore(stats), [stats]);

  const weakestSubject = useMemo(() => subjects
    .filter(item => item.total >= 3 && item.accuracy < 70)
    .sort((a, b) => a.accuracy - b.accuracy || b.total - a.total)[0] || null, [subjects]);

  const weakestTopic = useMemo(() => Object.values(stats.byTopic || {})
    .filter(item => item.total >= 2 && pct(item.correct, item.total) < 70)
    .map(item => ({
      subject: item.subject || 'General',
      topic: item.topic || item.subtopic || 'General practice',
      total: item.total,
      accuracy: pct(item.correct, item.total),
    }))
    .sort((a, b) => a.accuracy - b.accuracy || b.total - a.total)[0] || null, [stats.byTopic]);

  const resolveSubject = (name?: string | null) => (name
    ? availableSubjects.find(subject => subject.trim().toLowerCase() === name.trim().toLowerCase()) || null
    : null);
  const focusSubject = resolveSubject(weakestTopic?.subject || weakestSubject?.subject);

  const week = useMemo(() => Array.from({ length: 7 }, (_, index) => {
    const date = new Date();
    date.setDate(date.getDate() - (6 - index));
    const key = localDateStr(date);
    return {
      key,
      label: index === 6 ? 'Today' : date.toLocaleDateString('en-IN', { weekday: 'short' }),
      today: index === 6,
      count: stats.dailyActivity?.[key] || 0,
    };
  }), [stats.dailyActivity]);
  const weekTotal = week.reduce((sum, day) => sum + day.count, 0);
  const weekDays = week.filter(day => day.count > 0).length;
  const weekMax = Math.max(...week.map(day => day.count), 1);

  const mistakes = (stats.recentAttempts || []).filter(item => !item.correct).slice(0, 4);
  const firstName = user.displayName?.trim().split(/\s+/)[0] || 'there';
  const streak = stats.streak || 0;

  const openFeed = (subject?: string | null) => {
    if (onOpenFeed) onOpenFeed(subject || undefined);
    else setView('feed');
  };
  const commission = firstAvailableCommission(commissionMap);

  if (totalAnswered === 0) {
    return (
      <main className="pg">
        <header className="pg-head ph-rise" style={rise(0)}>
          <div>
            <span className="pg-kicker">My progress</span>
            <h1>Your progress shows up here</h1>
          </div>
        </header>
        <section className="pg-card pg-empty ph-rise" style={rise(1)}>
          <Chiluka mood="wave" size={96} />
          <h2>Answer a few questions to get started</h2>
          <p>After your first practice session you will see your Pariksha Score, your strong and weak subjects, and what to work on next.</p>
          <div className="pg-empty-actions">
            <button type="button" className="pg-btn" onClick={() => openFeed()}>Start practice <ArrowRight size={16} aria-hidden="true" /></button>
            {commission && openCommission && (
              <button type="button" className="pg-btn pg-btn-ghost" onClick={() => openCommission(commission)}>Browse papers</button>
            )}
          </div>
        </section>
      </main>
    );
  }

  const nextTitle = weakestTopic ? weakestTopic.topic : weakestSubject ? weakestSubject.subject : 'Mixed practice';
  const nextText = weakestTopic
    ? `You get ${weakestTopic.accuracy}% right in this ${weakestTopic.subject} topic. A short set here will lift your score fastest.`
    : weakestSubject
      ? `You get ${weakestSubject.accuracy}% right in ${weakestSubject.subject}. A short set here will lift your score fastest.`
      : 'No weak spot stands out yet. Keep a mix of subjects going.';

  return (
    <main className="pg">
      <header className="pg-head ph-rise" style={rise(0)}>
        <div>
          <span className="pg-kicker">My progress</span>
          <h1>Here’s where you stand, {firstName}</h1>
        </div>
        <button type="button" className="pg-btn" onClick={() => openFeed()}>
          Practise now <ArrowRight size={16} aria-hidden="true" />
        </button>
      </header>

      <div className="pg-top">
        <div className="pg-score-col ph-rise" style={rise(1)}>
          <ScoreCard result={score} className="pg-score" />
          <p className="pg-score-note">
            <Info size={14} aria-hidden="true" />
            <span>Built only from your own practice here. It is not a prediction of your exam result.</span>
          </p>
        </div>

        <div className="pg-side">
          <section className="pg-next ph-rise" style={rise(2)} aria-labelledby="pg-next-title">
            <Chiluka mood="think" size={72} className="pg-next-mascot" />
            <div className="pg-next-copy">
              <span className="pg-next-kicker"><Target size={14} aria-hidden="true" /> Your next step</span>
              <h2 id="pg-next-title">{nextTitle}</h2>
              <p>{nextText}</p>
              <button type="button" className="pg-btn" onClick={() => openFeed(focusSubject)}>
                {focusSubject ? `Practise ${focusSubject}` : 'Choose a subject'} <ArrowRight size={16} aria-hidden="true" />
              </button>
            </div>
          </section>

          <ul className="pg-stats ph-rise" style={rise(3)} aria-label="Your numbers">
            <li data-tone="teal"><span><Target size={17} aria-hidden="true" /></span><b>{totalAnswered.toLocaleString('en-IN')}</b><small>Answered</small></li>
            <li data-tone="green"><span><CheckCircle2 size={17} aria-hidden="true" /></span><b>{accuracy}%</b><small>Right</small></li>
            <li data-tone="amber"><span><Flame size={17} aria-hidden="true" /></span><b>{streak}</b><small>Day streak</small></li>
            <li data-tone="violet"><span><CalendarDays size={17} aria-hidden="true" /></span><b>{weekDays}/7</b><small>Days this week</small></li>
          </ul>
        </div>
      </div>

      <div className="pg-grid">
        <section className="pg-card ph-rise" style={rise(4)} aria-labelledby="pg-subjects-title">
          <div className="pg-card-head">
            <div>
              <h2 id="pg-subjects-title">Subjects</h2>
              <p>How often you get each one right</p>
            </div>
            <ul className="pg-key" aria-label="Colour key">
              <li><i data-level="good" />70%+</li>
              <li><i data-level="mid" />50–69%</li>
              <li><i data-level="low" />Below 50%</li>
            </ul>
          </div>
          <ul className="pg-subjects">
            {subjects.slice(0, 8).map((subject, index) => {
              const level = levelOf(subject.accuracy);
              const resolved = resolveSubject(subject.subject);
              return (
                <li key={subject.subject} style={{ '--dot': COLORS[index % COLORS.length], '--w': `${Math.max(subject.accuracy, 2)}%`, '--n': index } as CSSProperties}>
                  <button type="button" className="pg-subject" onClick={() => openFeed(resolved)} aria-label={`${subject.subject}: ${subject.accuracy}% right. Practise ${subject.subject}`}>
                    <i className="pg-dot" aria-hidden="true" />
                    <span className="pg-subject-name">
                      <b>{subject.subject}</b>
                      <small>{subject.correct} of {subject.total} right</small>
                    </span>
                    <span className="pg-bar" data-level={level} aria-hidden="true"><i /></span>
                    <span className="pg-acc" data-level={level}>{subject.accuracy}%</span>
                    <ChevronRight size={16} className="pg-chev" aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
        </section>

        <section className="pg-card pg-week ph-rise" style={rise(5)} aria-labelledby="pg-week-title">
          <div className="pg-card-head">
            <div>
              <h2 id="pg-week-title">This week</h2>
              <p>{weekTotal.toLocaleString('en-IN')} questions on {weekDays} {weekDays === 1 ? 'day' : 'days'}</p>
            </div>
            {streak > 0 && <span className="pg-streak"><Flame size={14} aria-hidden="true" /> {streak}-day streak</span>}
          </div>
          <ol className="pg-chart">
            {week.map((day, index) => (
              <li key={day.key} data-today={day.today || undefined} data-empty={day.count === 0 || undefined}>
                <span className="pg-chart-count">{day.count || ''}</span>
                <span className="pg-chart-col">
                  <i style={{ '--h': `${day.count ? Math.max((day.count / weekMax) * 100, 10) : 4}%`, '--n': index } as CSSProperties} />
                </span>
                <small>{day.label}</small>
              </li>
            ))}
          </ol>
          <p className="pg-week-note">
            {weekDays >= 5 ? 'Great rhythm. Short daily sessions stick best.' : weekDays > 0 ? 'A few minutes every day adds up faster than one long session.' : 'Nothing yet this week. Ten questions today is a good start.'}
          </p>
        </section>
      </div>

      <section className="pg-card ph-rise" style={rise(6)} aria-labelledby="pg-mistakes-title">
        <div className="pg-card-head">
          <div>
            <h2 id="pg-mistakes-title">Recent mistakes</h2>
            <p>Go over these before you practise more</p>
          </div>
        </div>
        {mistakes.length ? (
          <ul className="pg-mistakes">
            {mistakes.map((attempt, index) => (
              <li key={`${attempt.q}-${index}`}>
                <span className="pg-mistake-icon"><XCircle size={17} aria-hidden="true" /></span>
                <span className="pg-mistake-copy">
                  <b>{attempt.topic || attempt.subject || 'Practice question'}</b>
                  <small>{attempt.subject || 'General'}{attempt.time ? ` · ${attempt.time}` : ''}</small>
                </span>
                <button type="button" onClick={() => openFeed(resolveSubject(attempt.subject))}>Practise</button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="pg-clear"><CheckCircle2 size={20} aria-hidden="true" /><span><b>No recent mistakes</b><small>Nice. Keep checking the answers after every session.</small></span></p>
        )}
      </section>
    </main>
  );
}
