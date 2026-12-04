import { Avatar } from '../components/avatar/Avatar';
import type { BoardRow } from './api';
import { GK_CATEGORIES, GK_FACT_COUNT, type GkCategory } from './facts';
import { MATHS_DRILLS, type MathsDrill } from './maths';
import { REASONING_DRILLS, type ReasoningKind } from './reasoning';
import { DAILY_GK, DAILY_MATHS_SECONDS, DAILY_REASONING, formatDate, rankFor } from './engine';
import { gridTiles, useMidnightCountdown } from './fx';
import { bestKey, type DailyRecord } from './storage';

interface HomeProps {
  today: string;
  daily: DailyRecord | null;
  players: number | null;
  /** Today's named leaderboard, for the "who played" faces. */
  faces: BoardRow[];
  me: { name: string; photo: string | null } | null;
  bests: Record<string, number>;
  dueCount: number;
  nextDue: number | null;
  onDaily: () => void;
  onBoard: () => void;
  onShareDaily: () => void;
  onMaths: (drill: MathsDrill) => void;
  onReasoning: (kind: ReasoningKind | 'mixed') => void;
  onGk: (cat: GkCategory | 'mixed') => void;
  onRecall: () => void;
}

// Maths and puzzle symbols drifting behind the hero.
const DECO = ['÷', '×', '%', '√', '+', 'π', '?', '='];

function untilText(ts: number): string {
  const mins = Math.max(1, Math.round((ts - Date.now()) / 60000));
  if (mins < 60) return `${mins} min`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'}`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? '' : 's'}`;
}

export function Home(props: HomeProps) {
  const { today, daily, players, faces, me, bests, dueCount, nextDue } = props;
  const rank = daily ? rankFor(daily.score) : null;
  const countdown = useMidnightCountdown(Boolean(daily));
  const shownFaces = faces.slice(0, 4);

  return (
    <main className="sp-home">
      <section className="sp-card sp-hero sp-rise" aria-labelledby="sp-daily-title">
        <div className="sp-hero-deco" aria-hidden="true">
          {DECO.map((ch, i) => <span key={ch} style={{ animationDelay: `${i * -1.3}s` }}>{ch}</span>)}
        </div>

        <div className="sp-hero-top">
          <span className="sp-hero-tag"><i className="sp-live-dot" aria-hidden="true" />Today's challenge</span>
          <span className="sp-hero-date">{formatDate(today)}</span>
        </div>

        {daily ? (
          <>
            <div className="sp-hero-done-head">
              {me ? (
                <Avatar src={me.photo} name={me.name} size={56} motion="cheer" ring="rgba(255,255,255,.85)" />
              ) : (
                <span className="sp-hero-medal" aria-hidden="true">🏅</span>
              )}
              <div>
                <h1 id="sp-daily-title" className="sp-hero-title">Done for today. Nice work!</h1>
                <p className="sp-hero-sub">{rank?.title} · see where you stand</p>
              </div>
            </div>
            <div className="sp-hero-done">
              <strong>{daily.score}</strong>
              <span>points</span>
            </div>
            <div className="sp-hero-grid" aria-label={`${daily.choiceCorrect} of ${daily.choiceTotal} questions right`}>
              {gridTiles(daily.grid).map((t, i) => <span key={i} style={{ animationDelay: `${200 + i * 70}ms` }}>{t}</span>)}
            </div>
            <p className="sp-hero-next">Next challenge in <b>{countdown}</b></p>
            <div className="sp-btn-row">
              <button type="button" className="sp-btn sp-btn-white" onClick={props.onBoard}>🏆 Leaderboard</button>
              <button type="button" className="sp-btn sp-btn-glass" onClick={props.onShareDaily}>Share</button>
            </div>
          </>
        ) : (
          <>
            <h1 id="sp-daily-title" className="sp-hero-title">One quick challenge. Same for every aspirant.</h1>
            <p className="sp-hero-sub">About 3 minutes. See where you rank today.</p>
            <ul className="sp-hero-steps" aria-label="Rounds">
              <li style={{ animationDelay: '120ms' }}><span aria-hidden="true">🧮</span> Maths · {DAILY_MATHS_SECONDS}s</li>
              <li style={{ animationDelay: '200ms' }}><span aria-hidden="true">🧩</span> Reasoning · {DAILY_REASONING}</li>
              <li style={{ animationDelay: '280ms' }}><span aria-hidden="true">🌏</span> GK · {DAILY_GK}</li>
            </ul>
            <button type="button" className="sp-btn sp-btn-white sp-btn-start" onClick={props.onDaily}>
              <span className="sp-btn-start-icon" aria-hidden="true">▶</span>
              Start today's challenge
            </button>
            {players ? (
              <div className="sp-hero-players">
                {shownFaces.length > 0 && (
                  <span className="sp-face-stack" aria-hidden="true">
                    {shownFaces.map((f, i) => (
                      <Avatar key={`${f.rank}-${f.name}`} avatarId={f.avatar} name={f.name} size={26} ring="rgba(255,255,255,.9)" style={{ zIndex: 10 - i }} />
                    ))}
                  </span>
                )}
                <span><b>{players.toLocaleString('en-IN')}</b> {players === 1 ? 'aspirant has' : 'aspirants have'} played today</span>
              </div>
            ) : null}
          </>
        )}
      </section>

      <button
        type="button"
        className={`sp-card sp-recall sp-rise${dueCount ? ' has-due' : ''}`}
        style={{ animationDelay: '80ms' }}
        onClick={props.onRecall}
        disabled={dueCount === 0}
        aria-label={dueCount ? `Recall ${dueCount} questions` : 'Recall'}
      >
        <span className="sp-recall-icon" aria-hidden="true">
          🧠
          {dueCount > 0 && <span className="sp-recall-count">{dueCount > 99 ? '99+' : dueCount}</span>}
        </span>
        <span>
          <b>{dueCount ? `${dueCount} question${dueCount === 1 ? '' : 's'} to recall` : 'Recall'}</b>
          <p>
            {dueCount
              ? 'Questions you missed, back for another try. This is how they stick.'
              : nextDue
                ? `Your next recall opens in ${untilText(nextDue)}.`
                : 'Questions you miss come back here later, so you remember them.'}
          </p>
        </span>
        {dueCount > 0 && <span className="sp-recall-go">Start →</span>}
      </button>

      <PracticeSection
        icon="🧮"
        title="Maths speed"
        note="60 seconds · type the answer"
        delay={140}
        items={MATHS_DRILLS.map((d) => ({ key: d.key, label: d.label, hint: d.hint, best: bests[bestKey('maths', d.key)] }))}
        onPick={(k) => props.onMaths(k as MathsDrill)}
      />
      <PracticeSection
        icon="🧩"
        title="Reasoning puzzles"
        note="10 questions · new every time"
        delay={200}
        items={REASONING_DRILLS.map((d) => ({ key: d.key, label: d.label, hint: d.hint, best: bests[bestKey('reasoning', d.key)] }))}
        onPick={(k) => props.onReasoning(k as ReasoningKind | 'mixed')}
      />
      <PracticeSection
        icon="🌏"
        title="GK rapid fire"
        note={`${GK_FACT_COUNT} checked facts`}
        delay={260}
        items={GK_CATEGORIES.map((c) => ({ key: c.key, label: c.label, hint: c.hint, best: bests[bestKey('gk', c.key)], special: c.key === 'telugu' }))}
        onPick={(k) => props.onGk(k as GkCategory | 'mixed')}
      />

      <a className="sp-card sp-bridge sp-rise" href="/" style={{ animationDelay: '320ms' }}>
        <span className="sp-recall-icon sp-bridge-icon" aria-hidden="true">📘</span>
        <span>
          <b>Real exam questions next</b>
          <p>Today's 10: real previous-year questions for your exam, and the subject you should work on.</p>
        </span>
        <span className="sp-recall-go">Open →</span>
      </a>
    </main>
  );
}

function PracticeSection({ icon, title, note, delay, items, onPick }: {
  icon: string;
  title: string;
  note: string;
  delay: number;
  items: { key: string; label: string; hint: string; best?: number; special?: boolean }[];
  onPick: (key: string) => void;
}) {
  return (
    <section className="sp-rise" style={{ animationDelay: `${delay}ms` }}>
      <div className="sp-section-head">
        <h2><span className="sp-section-icon" aria-hidden="true">{icon}</span>{title}</h2>
        <span>{note}</span>
      </div>
      <div className="sp-grid">
        {items.map((it, i) => (
          <button
            key={it.key}
            type="button"
            className={`sp-tile${it.special ? ' sp-tile-special' : ''}`}
            style={{ animationDelay: `${delay + 40 + i * 35}ms` }}
            onClick={() => onPick(it.key)}
          >
            <span className="sp-tile-label">{it.special ? '⭐ ' : ''}{it.label}</span>
            <span className="sp-tile-hint">{it.hint}</span>
            {it.best ? <span className="sp-tile-best">🏅 Best {it.best}</span> : <span className="sp-tile-go" aria-hidden="true">Play →</span>}
          </button>
        ))}
      </div>
    </section>
  );
}
