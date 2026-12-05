import { type CSSProperties } from 'react';
import { ChevronDown, ChevronRight, Pencil, Play } from 'lucide-react';
import { Chiluka, type ChilukaMood } from '../mascot/Chiluka';
import { getCommissionEmblemSrc, getCommissionMark } from '../../lib/displayMeta';
import { localDateStr } from '../../lib/stats';
import { type CatalogSummary, type CommissionMap } from '../../types';
import './home-board.css';

/* The home page, shared by phone and laptop. It has four clearly named parts:
   1. Today      – Chiluka's greeting and the one thing to do now
   2. Quick play – Sprint and subjects as small tiles
   3. Your progress – streak, today's goal, accuracy and this week
   4. Exam papers – full previous-year papers by exam board
   On laptop, "Your progress" sits in a column on the right. */

export interface HomeTask {
  title: string;
  sub: string;
  cta: string;
  /** Questions answered so far, and how many make the task (for the progress bar). */
  done: number;
  total: number;
  finished: boolean;
  loading: boolean;
  /** Shown instead of a progress bar, e.g. for the free paper. */
  note?: string;
  onStart: () => void;
}

export interface HomeTile {
  key: string;
  name: string;
  hint: string;
  emoji: string;
  tone: string;
  badge?: string;
  onClick: () => void;
}

export interface PaperRow {
  commission: string;
  label: string;
  questions: number;
  papers: number;
}

export interface WeekDay {
  key: string;
  label: string;
  active: boolean;
  isToday: boolean;
}

const BOARD_LABELS: Record<string, string> = {
  UPSC: 'Civil Services', APPSC: 'Andhra Pradesh PSC', TSPSC: 'Telangana PSC', TSLPRB: 'Telangana Police',
  APSLPRB: 'AP Police', APHC: 'AP High Court', TSHC: 'TS High Court', SSC: 'Staff Selection',
  IBPS: 'Banking', RRB: 'Railways', AP: 'AP Govt', TS: 'TS Govt',
};

/** One row per exam board, in the given order, from the catalog summary or the older map. */
export function buildPaperRows(order: string[], catalogSummary: CatalogSummary | null | undefined, commissionMap: CommissionMap): PaperRow[] {
  const summary = new Map((catalogSummary?.commissions || []).map(item => [item.commission, item]));
  return order.map(commission => {
    const item = summary.get(commission);
    if (item) return { commission, label: BOARD_LABELS[commission] || item.full_name, questions: item.questions, papers: item.papers };
    const exams = commissionMap[commission] || {};
    return {
      commission,
      label: BOARD_LABELS[commission] || commission,
      questions: Object.values(exams).reduce((sum, exam) => sum + (exam.count || 0), 0),
      papers: Object.keys(exams).length,
    };
  });
}

/** The last 7 days, oldest first, lit when the student practised that day. */
export function lastSevenDays(dailyActivity: Record<string, number> | undefined): WeekDay[] {
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (6 - i));
    const key = localDateStr(d);
    return { key, label: d.toLocaleDateString('en-IN', { weekday: 'narrow' }), active: (dailyActivity?.[key] || 0) > 0, isToday: i === 6 };
  });
}

export function greetingFor(date = new Date()) {
  const hour = date.getHours();
  return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
}

const short = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k` : String(n));

export interface HomeBoardProps {
  layout: 'phone' | 'desktop';
  firstName: string;
  mascotLine: string;
  mascotMood: ChilukaMood;
  exam: string;
  onChangeExam: () => void;
  task: HomeTask;
  tiles: HomeTile[];
  onAllSubjects: () => void;
  streak: number;
  todayCount: number;
  dailyGoal: number;
  /** Null until the student has answered something. */
  accuracy: number | null;
  week: WeekDay[];
  onOpenProgress: () => void;
  papers: PaperRow[];
  onOpenBoard: (commission: string) => void;
  onAllPapers: () => void;
}

export function HomeBoard(props: HomeBoardProps) {
  const { layout, task } = props;
  const pct = task.finished ? 100 : Math.round((Math.min(task.done, task.total) / Math.max(1, task.total)) * 100);
  const goalPct = Math.min(100, Math.round((props.todayCount / Math.max(1, props.dailyGoal)) * 100));
  const activeDays = props.week.filter(day => day.active).length;
  const papers = layout === 'phone' ? props.papers.slice(0, 4) : props.papers;

  const progress = (
    <section className="hb-card hb-progress ph-rise" style={{ '--i': layout === 'phone' ? 2 : 1 } as CSSProperties} aria-labelledby="hb-progress-title">
      <div className="hb-head">
        <div>
          <h2 id="hb-progress-title">Your progress</h2>
          <p>Practise daily to keep your streak.</p>
        </div>
        <button type="button" className="hb-link" onClick={props.onOpenProgress}>Details <ChevronRight size={14} /></button>
      </div>
      <div className="hb-stats">
        <div className="hb-stat" data-tone="amber">
          <span className="hb-stat-icon hb-flame" aria-hidden="true">🔥</span>
          <strong>{props.streak}</strong>
          <small>day streak</small>
        </div>
        <div className="hb-stat" data-tone="teal">
          <span className="hb-stat-ring" style={{ '--pct': goalPct } as CSSProperties} aria-hidden="true"><i>✅</i></span>
          <strong>{props.todayCount}<em>/{props.dailyGoal}</em></strong>
          <small>today’s goal</small>
        </div>
        <div className="hb-stat" data-tone="violet">
          <span className="hb-stat-icon" aria-hidden="true">🎯</span>
          <strong>{props.accuracy === null ? '–' : `${props.accuracy}%`}</strong>
          <small>accuracy</small>
        </div>
      </div>
      <div className="hb-week" aria-label={`Practised ${activeDays} of the last 7 days`}>
        <div className="hb-week-head">
          <span>This week</span>
          <span>{activeDays === 7 ? 'Perfect week 🏆' : `${activeDays} of 7 days`}</span>
        </div>
        <div className="hb-week-days">
          {props.week.map((day, i) => (
            <span key={day.key} className="hb-day" data-active={day.active || undefined} data-today={day.isToday || undefined} style={{ '--d': i } as CSSProperties}>
              <i aria-hidden="true">{day.active ? '🔥' : ''}</i>
              <small>{day.isToday ? 'Today' : day.label}</small>
            </span>
          ))}
        </div>
      </div>
      <button type="button" className="hb-goal-edit" onClick={props.onChangeExam}>
        <Pencil size={13} /> Daily goal: {props.dailyGoal} questions · Exam: {props.exam}
      </button>
    </section>
  );

  return (
    <div className={`hb hb-${layout}`}>
      <div className="hb-main">
        {/* 1. Today */}
        <section className={`hb-today ph-rise${task.finished ? ' is-done' : ''}`} style={{ '--i': 0 } as CSSProperties} aria-label="Today">
          <span className="hb-today-blob hb-today-blob-a" aria-hidden="true" />
          <span className="hb-today-blob hb-today-blob-b" aria-hidden="true" />
          <div className="hb-today-top">
            <span className="hb-eyebrow">Today</span>
            <button type="button" className="hb-exam" onClick={props.onChangeExam} aria-label={`Exam: ${props.exam}. Change exam`}>
              Exam: <strong>{props.exam}</strong> <ChevronDown size={14} />
            </button>
          </div>
          <div className="hb-today-hello">
            <Chiluka mood={props.mascotMood} size={layout === 'phone' ? 74 : 92} className="hb-mascot" />
            <div className="hb-speech">
              <strong>{greetingFor()}, {props.firstName}!</strong>
              <span>{props.mascotLine}</span>
            </div>
          </div>
          <div className="hb-task">
            <div className="hb-task-copy">
              <h2>{task.title}</h2>
              <p>{task.sub}</p>
              {task.note ? (
                <span className="hb-task-note">{task.note}</span>
              ) : (
                <div className="hb-bar" role="progressbar" aria-valuemin={0} aria-valuemax={task.total} aria-valuenow={Math.min(task.done, task.total)} aria-label="Progress">
                  <span style={{ '--pct': `${pct}%` } as CSSProperties} />
                  <em>{task.finished ? 'Done 🎉' : `${Math.min(task.done, task.total)} of ${task.total} done`}</em>
                </div>
              )}
            </div>
            <button type="button" className="hb-start" onClick={task.onStart} disabled={task.loading} aria-busy={task.loading || undefined}>
              <Play size={16} fill="currentColor" />{task.cta}
            </button>
          </div>
        </section>

        {/* 2. Quick play */}
        <section className="hb-section ph-rise" style={{ '--i': 1 } as CSSProperties} aria-labelledby="hb-play-title">
          <div className="hb-head">
            <div>
              <h2 id="hb-play-title">Quick play</h2>
              <p>Real exam questions, by subject.</p>
            </div>
            <button type="button" className="hb-link" onClick={props.onAllSubjects}>All subjects <ChevronRight size={14} /></button>
          </div>
          <div className="hb-tiles">
            {props.tiles.map((tile, i) => (
              <button type="button" key={tile.key} className="hb-tile" data-tone={tile.tone} onClick={tile.onClick} style={{ '--t': i } as CSSProperties}>
                {tile.badge && <span className="hb-tile-badge">{tile.badge}</span>}
                <span className="hb-tile-emoji" aria-hidden="true">{tile.emoji}</span>
                <strong>{tile.name}</strong>
                <small>{tile.hint}</small>
              </button>
            ))}
          </div>
        </section>

        {layout === 'phone' && progress}

        {/* 4. Exam papers */}
        <section className="hb-section ph-rise" style={{ '--i': 3 } as CSSProperties} aria-labelledby="hb-papers-title">
          <div className="hb-head">
            <div>
              <h2 id="hb-papers-title">Exam papers</h2>
              <p>Full past papers, by exam board.</p>
            </div>
            <button type="button" className="hb-link" onClick={props.onAllPapers}>See all <ChevronRight size={14} /></button>
          </div>
          <div className="hb-boards">
            {papers.map((row, i) => {
              const emblem = getCommissionEmblemSrc(row.commission);
              return (
                <button type="button" key={row.commission} className="hb-board" onClick={() => props.onOpenBoard(row.commission)} style={{ '--t': i } as CSSProperties}>
                  <span className="hb-board-emblem" aria-hidden="true">
                    {emblem ? <img src={emblem} alt="" loading="lazy" /> : <b>{getCommissionMark(row.commission)}</b>}
                  </span>
                  <span className="hb-board-copy">
                    <strong>{row.commission}</strong>
                    <small>{row.label}</small>
                  </span>
                  <span className="hb-board-count">
                    <strong>{short(row.questions)}</strong>
                    <small>{row.papers} paper{row.papers === 1 ? '' : 's'}</small>
                  </span>
                  <ChevronRight size={16} className="hb-board-go" />
                </button>
              );
            })}
          </div>
          {layout === 'phone' && props.papers.length > papers.length && (
            <button type="button" className="hb-more" onClick={props.onAllPapers}>
              See all {props.papers.length} exam boards <ChevronRight size={15} />
            </button>
          )}
        </section>
      </div>

      {layout === 'desktop' && <aside className="hb-side">{progress}</aside>}
    </div>
  );
}
