import { type CSSProperties, type ReactNode } from 'react';
import { ArrowRight, ChevronDown, ChevronRight, Play } from 'lucide-react';
import { Chiluka, type ChilukaMood } from '../mascot/Chiluka';
import { getCommissionEmblemSrc, getCommissionMark } from '../../lib/displayMeta';
import { greetingFor, type PaperRow } from './HomeBoard';
import './desktop-home.css';

/* Laptop home. Built around what a student comes to do, in this order:
   1. Header      – who they are, which exam, streak and today's count
   2. Today       – the one recommended task (today's 10), next to "This week"
   3. Ways to practise – every practice mode, explained in one line each
   4. Subjects (with the student's accuracy) and Exam boards (full papers) */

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
  tone: 'teal' | 'violet' | 'amber' | 'sky';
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

export interface DayCount {
  key: string;
  label: string;
  count: number;
  isToday: boolean;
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
  days: DayCount[];
  accuracy: number | null;
  totalAnswered: number;
  onOpenProgress: () => void;
  modes: DesktopMode[];
  subjects: DesktopSubject[];
  onAllSubjects: () => void;
  boards: PaperRow[];
  onOpenBoard: (commission: string) => void;
  onAllBoards: () => void;
}

const short = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k` : String(n));

export function DesktopHome(p: DesktopHomeProps) {
  const { task } = p;
  const pips = Math.min(task.total, 10);
  const filled = task.finished ? pips : Math.round((Math.min(task.done, task.total) / Math.max(1, task.total)) * pips);
  const maxDay = Math.max(1, ...p.days.map(day => day.count));
  const activeDays = p.days.filter(day => day.count > 0).length;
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

        <section className="dh-card dh-week ph-rise" style={{ '--i': 2 } as CSSProperties} aria-labelledby="dh-week-title">
          <div className="dh-card-head">
            <h2 id="dh-week-title">This week</h2>
            <button type="button" className="dh-link" onClick={p.onOpenProgress}>My progress <ChevronRight size={14} /></button>
          </div>
          <div className="dh-bars" aria-label={`Practised on ${activeDays} of the last 7 days`}>
            {p.days.map((day, i) => (
              <div key={day.key} className="dh-bar" data-today={day.isToday || undefined} title={`${day.count} questions`}>
                <span className="dh-bar-track">
                  <span className="dh-bar-fill" style={{ '--h': `${day.count ? Math.max(12, (day.count / maxDay) * 100) : 0}%`, '--n': i } as CSSProperties} />
                </span>
                <small>{day.isToday ? 'Today' : day.label}</small>
              </div>
            ))}
          </div>
          <div className="dh-week-stats">
            <div><strong>{activeDays}/7</strong><small>days practised</small></div>
            <div><strong>{p.accuracy === null ? '–' : `${p.accuracy}%`}</strong><small>accuracy</small></div>
            <div><strong>{short(p.totalAnswered)}</strong><small>answered</small></div>
          </div>
        </section>
      </div>

      {/* 3. Ways to practise */}
      <section className="dh-section ph-rise" style={{ '--i': 3 } as CSSProperties} aria-labelledby="dh-modes-title">
        <div className="dh-section-head">
          <h2 id="dh-modes-title">Ways to practise</h2>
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

      {/* 4. Subjects + Exam boards */}
      <div className="dh-row dh-row-browse">
        <section className="dh-section ph-rise" style={{ '--i': 4 } as CSSProperties} aria-labelledby="dh-subjects-title">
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

        <section className="dh-section ph-rise" style={{ '--i': 5 } as CSSProperties} aria-labelledby="dh-boards-title">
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
