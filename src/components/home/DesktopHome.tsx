import { type CSSProperties, type ReactNode } from 'react';
import { ArrowRight, ChevronDown, ChevronRight, Play, Swords } from 'lucide-react';
import { Chiluka, type ChilukaMood } from '../mascot/Chiluka';
import { getCommissionEmblemSrc, getCommissionMark } from '../../lib/displayMeta';
import { greetingFor, type PaperRow } from './HomeBoard';
import { ScoreCard } from './ScoreCard';
import { type ParikshaScore } from '../../lib/parikshaScore';
import './desktop-home.css';

/* Laptop home. Built around what a student comes to do, in this order:
   1. Header   – who they are, which exam, streak and today's count
   2. Today    – the one recommended task (today's 10), next to the Pariksha Score
   3. Play     – Battle (featured) and Sprint
   4. Practise – full papers, subject practice, study material, Study Hall
   5. Subjects (with the student's accuracy) and Exam boards (full papers) */

export interface DesktopTask {
  eyebrow: string;
  title: string;
  sub: string;
  done: number;
  total: number;
  finished: boolean;
  loading: boolean;
  cta: string;
  onStart: () => void;
}

export interface DesktopMode {
  key: string;
  icon: ReactNode;
  tone: 'teal' | 'violet' | 'amber' | 'sky' | 'indigo';
  title: string;
  desc: string;
  cta: string;
  badge?: string;
  onClick: () => void;
}

export interface DesktopSubject {
  key: string;
  name: string;
  emoji: string;
  tone: string;
  /** Null until the student has answered at least one question in it. */
  accuracy: number | null;
  answered: number;
  onClick: () => void;
}

export interface DesktopHomeProps {
  firstName: string;
  dateLabel: string;
  exam: string;
  onChangeExam: () => void;
  streak: number;
  todayCount: number;
  dailyGoal: number;
  mascotMood: ChilukaMood;
  mascotLine: string;
  task: DesktopTask;
  score: ParikshaScore;
  onOpenProgress: () => void;
  battle: { record: string | null; onStart: () => void };
  sprint: { onPlay: () => void };
  modes: DesktopMode[];
  subjects: DesktopSubject[];
  onAllSubjects: () => void;
  boards: PaperRow[];
  onOpenBoard: (commission: string) => void;
  onAllBoards: () => void;
  /** Today's current affairs card, shown under the greeting. */
  news?: ReactNode;
  /** The next free mock (or a live test / fresh result), shown above the news. */
  testSeries?: ReactNode;
}

const short = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k` : String(n));

export function DesktopHome(p: DesktopHomeProps) {
  const { task } = p;
  const pips = Math.min(task.total, 10);
  const filled = task.finished ? pips : Math.round((Math.min(task.done, task.total) / Math.max(1, task.total)) * pips);
  const goalPct = Math.min(100, Math.round((p.todayCount / Math.max(1, p.dailyGoal)) * 100));

  return (
    <div className="dh">
      {/* 1. Header */}
      <header className="dh-header ph-rise" style={{ '--i': 0 } as CSSProperties}>
        <div className="dh-hello">
          <div>
            <h1>{greetingFor()}, {p.firstName} <span className="dh-wave" aria-hidden="true">👋</span></h1>
            <p>
              {p.dateLabel} · Preparing for
              <button type="button" className="dh-exam" onClick={p.onChangeExam} aria-label={`Exam: ${p.exam}. Change exam`}>
                {p.exam} <ChevronDown size={14} />
              </button>
            </p>
          </div>
        </div>
        <div className="dh-pills">
          <button type="button" className="dh-pill dh-pill-fire" onClick={p.onOpenProgress}>
            <span className="dh-flame" aria-hidden="true">🔥</span>
            <strong>{p.streak}</strong> day streak
          </button>
          <button type="button" className="dh-pill" onClick={p.onChangeExam} aria-label="Today's goal. Change goal">
            <span className="dh-pill-ring" style={{ '--pct': goalPct } as CSSProperties} aria-hidden="true" />
            <strong>{p.todayCount}/{p.dailyGoal}</strong> today
          </button>
        </div>
      </header>

      {p.testSeries}
      {p.news ? <div className="dh-news ph-rise" style={{ '--i': 1 } as CSSProperties}>{p.news}</div> : null}

      {/* 2. Today + This week */}
      <div className="dh-row dh-row-today">
        <section className={`dh-card dh-today ph-rise${task.finished ? ' is-done' : ''}`} style={{ '--i': 1 } as CSSProperties} aria-label="Today's task">
          <div className="dh-today-copy">
            <span className="dh-eyebrow">{task.eyebrow}</span>
            <h2>{task.title}</h2>
            <p>{task.sub}</p>
            <div className="dh-pips" aria-label={`${Math.min(task.done, task.total)} of ${task.total} done`}>
              {Array.from({ length: pips }, (_, i) => (
                <span key={i} data-on={i < filled || undefined} style={{ '--n': i } as CSSProperties} />
              ))}
              <em>{task.finished ? 'All done 🎉' : `${Math.min(task.done, task.total)} of ${task.total}`}</em>
            </div>
            <button type="button" className="dh-btn" onClick={task.onStart} disabled={task.loading} aria-busy={task.loading || undefined}>
              <Play size={16} fill="currentColor" /> {task.cta}
            </button>
          </div>
          <div className="dh-today-art" aria-hidden="true">
            <span className="dh-today-halo" />
            <Chiluka mood={p.mascotMood} size={132} />
            <span className="dh-today-say">{p.mascotLine}</span>
          </div>
        </section>

        <ScoreCard result={p.score} onOpenProgress={p.onOpenProgress} className="ph-rise" style={{ '--i': 2 } as CSSProperties} />
      </div>

      {/* 3. Play */}
      <section className="dh-section ph-rise" style={{ '--i': 3 } as CSSProperties} aria-labelledby="dh-play-title">
        <div className="dh-section-head">
          <h2 id="dh-play-title">Play</h2>
        </div>
        <div className="dh-play">
          <button type="button" className="dh-battle" onClick={p.battle.onStart}>
            <span className="dh-battle-copy">
              <span className="dh-battle-tag">NEW · Battle</span>
              <strong>Challenge ParikshaBot</strong>
              <small>7 real exam questions, 15 seconds each. Faster right answers score more.</small>
              <span className="dh-battle-cta"><Swords size={16} /> Start a battle</span>
            </span>
            <span className="dh-battle-art" aria-hidden="true">
              <span className="dh-battle-avatar dh-battle-you">{p.firstName.slice(0, 1).toUpperCase() || 'Y'}</span>
              <span className="dh-battle-vs">VS</span>
              <span className="dh-battle-avatar dh-battle-bot">🤖</span>
              {p.battle.record && <span className="dh-battle-record">{p.battle.record}</span>}
            </span>
          </button>
          <button type="button" className="dh-card dh-sprint" onClick={p.sprint.onPlay}>
            <span className="dh-sprint-icon" aria-hidden="true">⚡</span>
            <strong>Sprint</strong>
            <small>A 3-minute speed game. Beat today’s leaderboard.</small>
            <span className="dh-mode-cta">Play now <ArrowRight size={14} /></span>
          </button>
        </div>
      </section>

      {/* 4. Practise */}
      <section className="dh-section ph-rise" style={{ '--i': 4 } as CSSProperties} aria-labelledby="dh-modes-title">
        <div className="dh-section-head">
          <h2 id="dh-modes-title">Practise</h2>
        </div>
        <div className="dh-modes">
          {p.modes.map((mode, i) => (
            <button type="button" key={mode.key} className="dh-card dh-mode" data-tone={mode.tone} onClick={mode.onClick} style={{ '--n': i } as CSSProperties}>
              <span className="dh-mode-icon" aria-hidden="true">{mode.icon}</span>
              {mode.badge && <span className="dh-badge">{mode.badge}</span>}
              <strong>{mode.title}</strong>
              <small>{mode.desc}</small>
              <span className="dh-mode-cta">{mode.cta} <ArrowRight size={14} /></span>
            </button>
          ))}
        </div>
      </section>

      {/* 5. Subjects + Exam boards */}
      <div className="dh-row dh-row-browse">
        <section className="dh-section ph-rise" style={{ '--i': 5 } as CSSProperties} aria-labelledby="dh-subjects-title">
          <div className="dh-section-head">
            <h2 id="dh-subjects-title">Subjects</h2>
            <button type="button" className="dh-link" onClick={p.onAllSubjects}>All subjects <ChevronRight size={14} /></button>
          </div>
          <div className="dh-card dh-subjects">
            {p.subjects.map(subject => (
              <button type="button" key={subject.key} className="dh-subject" data-tone={subject.tone} onClick={subject.onClick}>
                <span className="dh-subject-icon" aria-hidden="true">{subject.emoji}</span>
                <span className="dh-subject-copy">
                  <strong>{subject.name}</strong>
                  {subject.accuracy === null ? (
                    <small>Not started yet</small>
                  ) : (
                    <span className="dh-meter">
                      <span><i style={{ '--w': `${subject.accuracy}%` } as CSSProperties} /></span>
                      <small>{subject.accuracy}% · {subject.answered} answered</small>
                    </span>
                  )}
                </span>
                <ChevronRight size={16} className="dh-go" />
              </button>
            ))}
          </div>
        </section>

        <section className="dh-section ph-rise" style={{ '--i': 6 } as CSSProperties} aria-labelledby="dh-boards-title">
          <div className="dh-section-head">
            <h2 id="dh-boards-title">Exam boards</h2>
            <button type="button" className="dh-link" onClick={p.onAllBoards}>All papers <ChevronRight size={14} /></button>
          </div>
          <div className="dh-card dh-boards">
            {p.boards.map(row => {
              const emblem = getCommissionEmblemSrc(row.commission);
              return (
                <button type="button" key={row.commission} className="dh-board" data-current={row.commission === p.exam || undefined} onClick={() => p.onOpenBoard(row.commission)}>
                  <span className="dh-board-emblem" aria-hidden="true">
                    {emblem ? <img src={emblem} alt="" loading="lazy" /> : <b>{getCommissionMark(row.commission)}</b>}
                  </span>
                  <span className="dh-board-copy">
                    <strong>{row.commission}{row.commission === p.exam && <em>Your exam</em>}</strong>
                    <small>{row.label}</small>
                  </span>
                  <span className="dh-board-count">
                    <strong>{short(row.questions)}</strong>
                    <small>{row.papers} paper{row.papers === 1 ? '' : 's'}</small>
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
