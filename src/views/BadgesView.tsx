import { useMemo, useState } from 'react';
import { Check, Lock } from 'lucide-react';
import { type UserStats, xpToLevel } from '../lib/stats';
import { Chiluka } from '../components/mascot/Chiluka';
import '../styles/play/bank.css';
import '../styles/play/badges.css';

interface BadgesViewProps {
  stats: UserStats;
}

type Group = 'practice' | 'streak' | 'accuracy' | 'level';
type Tone = 'teal' | 'amber' | 'green' | 'violet';

interface Badge {
  id: string;
  name: string;
  icon: string;
  desc: string;
  group: Group;
  /** How far along the student is, and the number that earns the badge. */
  current: number;
  target: number;
  /** Extra condition beyond the number (e.g. accuracy needs a minimum of questions). */
  extraMet?: boolean;
  extraHint?: string;
  unit: string;
}

const GROUPS: Array<{ id: Group | 'all'; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'practice', label: 'Practice' },
  { id: 'streak', label: 'Streaks' },
  { id: 'accuracy', label: 'Accuracy' },
  { id: 'level', label: 'Levels' },
];

const GROUP_TONE: Record<Group, Tone> = { practice: 'teal', streak: 'amber', accuracy: 'green', level: 'violet' };

function isEarned(b: Badge) {
  return b.current >= b.target && b.extraMet !== false;
}

export function BadgesView({ stats }: BadgesViewProps) {
  const { level } = xpToLevel(stats.xp);
  const [group, setGroup] = useState<Group | 'all'>('all');

  const overallAcc = useMemo(() => {
    let correct = 0, total = 0;
    for (const v of Object.values(stats.bySubject)) { correct += v.correct; total += v.total; }
    return total > 0 ? Math.round((correct / total) * 100) : 0;
  }, [stats.bySubject]);

  const bestSubject = useMemo(() =>
    Object.entries(stats.bySubject)
      .filter(([, v]) => v.total >= 5)
      .map(([subject, v]) => ({ subject, acc: Math.round((v.correct / v.total) * 100) }))
      .sort((a, b) => b.acc - a.acc)[0],
    [stats.bySubject]);

  const subjectCount = Object.keys(stats.bySubject).length;

  const badges: Badge[] = [
    { id: 'first10', name: 'First Steps', icon: '🎯', group: 'practice', desc: 'Answer your first 10 questions', current: stats.totalAnswered, target: 10, unit: 'questions' },
    { id: 'first100', name: 'Century', icon: '💯', group: 'practice', desc: 'Answer 100 questions', current: stats.totalAnswered, target: 100, unit: 'questions' },
    { id: 'first500', name: 'Grinder', icon: '⚙️', group: 'practice', desc: 'Answer 500 questions', current: stats.totalAnswered, target: 500, unit: 'questions' },
    { id: 'allSubjects', name: 'All-Rounder', icon: '🌐', group: 'practice', desc: 'Answer questions in 5 different subjects', current: subjectCount, target: 5, unit: 'subjects' },
    { id: 'streak7', name: 'Week Warrior', icon: '🔥', group: 'streak', desc: 'Practise 7 days in a row', current: stats.streak, target: 7, unit: 'days' },
    { id: 'streak30', name: 'Unstoppable', icon: '📅', group: 'streak', desc: 'Practise 30 days in a row', current: stats.streak, target: 30, unit: 'days' },
    { id: 'acc70', name: 'Sharp Shooter', icon: '🏹', group: 'accuracy', desc: 'Get 70% right after at least 20 questions', current: overallAcc, target: 70, extraMet: stats.totalAnswered >= 20, extraHint: `${Math.max(0, 20 - stats.totalAnswered)} more questions needed first`, unit: '%' },
    { id: 'acc85', name: 'Elite', icon: '🌟', group: 'accuracy', desc: 'Get 85% right after at least 50 questions', current: overallAcc, target: 85, extraMet: stats.totalAnswered >= 50, extraHint: `${Math.max(0, 50 - stats.totalAnswered)} more questions needed first`, unit: '%' },
    { id: 'subjectPro', name: bestSubject ? `${bestSubject.subject} Pro` : 'Subject Pro', icon: '⚖️', group: 'accuracy', desc: 'Get 90% right in any one subject (at least 5 questions)', current: bestSubject?.acc ?? 0, target: 90, extraMet: !!bestSubject, extraHint: 'Answer 5 questions in one subject first', unit: '%' },
    { id: 'level3', name: 'Scholar', icon: '📚', group: 'level', desc: 'Reach Level 3', current: level, target: 3, unit: 'level' },
    { id: 'level5', name: 'Expert', icon: '🧠', group: 'level', desc: 'Reach Level 5', current: level, target: 5, unit: 'level' },
    { id: 'xp5000', name: 'XP Hoarder', icon: '💰', group: 'level', desc: 'Earn 5,000 XP', current: stats.xp, target: 5000, unit: 'XP' },
  ];

  const earnedCount = badges.filter(isEarned).length;
  const pct = Math.round((earnedCount / badges.length) * 100);
  // The badge closest to being earned, to suggest what to aim for next.
  const next = badges
    .filter((b) => !isEarned(b) && b.extraMet !== false)
    .sort((a, b) => b.current / b.target - a.current / a.target)[0];
  const shown = group === 'all' ? badges : badges.filter((b) => b.group === group);

  const progressLabel = (b: Badge) => {
    const value = Math.min(b.current, b.target);
    if (b.unit === '%') return `${value}% of ${b.target}%`;
    if (b.unit === 'level') return `Level ${value} of ${b.target}`;
    return `${value.toLocaleString('en-IN')} / ${b.target.toLocaleString('en-IN')} ${b.unit}`;
  };

  return (
    <main className="qb bd">
      <section className="bd-hero ph-rise" style={{ ['--i' as string]: 0 }}>
        <div className="bd-ring" style={{ ['--p' as string]: pct }} role="img" aria-label={`${earnedCount} of ${badges.length} badges earned`}>
          <div><b>{earnedCount}</b><small>of {badges.length}</small></div>
        </div>
        <div className="bd-hero-copy">
          <span className="qb-kicker">Badges</span>
          <h1>{earnedCount === 0 ? 'Your first badge is close' : earnedCount === badges.length ? 'You have every badge!' : `${earnedCount} badges earned`}</h1>
          <p>Badges are rewards for practising often, getting answers right and levelling up.</p>
          {next && (
            <div className="bd-next">
              <span aria-hidden="true">{next.icon}</span>
              <div>
                <small>Next up</small>
                <b>{next.name}</b>
                <span>{progressLabel(next)}</span>
              </div>
            </div>
          )}
        </div>
        <Chiluka mood={earnedCount > 0 ? 'cheer' : 'wave'} size={96} className="bd-mascot" />
      </section>

      <div className="qb-chips qb-chips-scroll" role="tablist" aria-label="Badge type">
        {GROUPS.map((g) => (
          <button
            key={g.id}
            type="button"
            role="tab"
            aria-selected={group === g.id}
            className="qb-chip"
            data-on={group === g.id || undefined}
            onClick={() => setGroup(g.id)}
          >
            {g.label}
          </button>
        ))}
      </div>

      <ul className="bd-grid">
        {shown.map((b, i) => {
          const earned = isEarned(b);
          const progress = Math.min(100, Math.round((Math.min(b.current, b.target) / b.target) * 100));
          return (
            <li
              key={b.id}
              className="bd-card ph-rise"
              data-tone={GROUP_TONE[b.group]}
              data-earned={earned || undefined}
              style={{ ['--i' as string]: Math.min(i + 1, 8) }}
            >
              <div className="bd-medal" aria-hidden="true">
                <span>{b.icon}</span>
                {!earned && <i><Lock size={12} /></i>}
              </div>
              <b className="bd-name">{b.name}</b>
              <p className="bd-desc">{b.desc}</p>
              {earned ? (
                <span className="bd-done"><Check size={14} /> Earned</span>
              ) : (
                <div className="bd-progress">
                  <div className="bd-bar"><span style={{ width: `${progress}%` }} /></div>
                  <small>{b.extraMet === false && b.extraHint ? b.extraHint : progressLabel(b)}</small>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </main>
  );
}
