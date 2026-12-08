import { useState } from 'react';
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

      <PracticeHub
        bests={bests}
        onMaths={props.onMaths}
        onReasoning={props.onReasoning}
        onGk={props.onGk}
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

type Cat = 'maths' | 'reasoning' | 'gk';

interface Drill { key: string; label: string; hint: string; glyph: string; best?: number }

const TAB_KEY = 'pyq_sprint_v1_tab';

// A small picture for each drill: maths shows the operation, the rest an emoji.
const GLYPHS: Record<string, string> = {
  'maths:squares': 'x²', 'maths:cubes': 'x³', 'maths:tables': '×', 'maths:percent': '%', 'maths:fractions': '½', 'maths:mixed': '∑',
  'reasoning:series': '🔢', 'reasoning:letters': '🔤', 'reasoning:coding': '🔐', 'reasoning:odd': '🎯',
  'reasoning:directions': '🧭', 'reasoning:clock': '🕒', 'reasoning:analogy': '🔗', 'reasoning:mixed': '🧩',
  'gk:polity': '⚖️', 'gk:history': '🏛️', 'gk:geography': '🏞️', 'gk:science': '🔬', 'gk:economy': '📈',
  'gk:telugu': '⭐', 'gk:india': '🪷', 'gk:mixed': '🌏',
};

const TABS: { cat: Cat; label: string; icon: string; note: string; mixedTitle: string }[] = [
  { cat: 'maths', label: 'Maths', icon: '🧮', note: '60 seconds · type the answer', mixedTitle: 'Maths mix' },
  { cat: 'reasoning', label: 'Reasoning', icon: '🧩', note: '10 puzzles · new every time', mixedTitle: 'Puzzle mix' },
  { cat: 'gk', label: 'GK', icon: '🌏', note: `${GK_FACT_COUNT} checked facts`, mixedTitle: 'GK rapid fire' },
];

function readTab(): Cat {
  try {
    const t = localStorage.getItem(TAB_KEY);
    return t === 'reasoning' || t === 'gk' ? t : 'maths';
  } catch {
    return 'maths';
  }
}

function PracticeHub({ bests, onMaths, onReasoning, onGk }: {
  bests: Record<string, number>;
  onMaths: (drill: MathsDrill) => void;
  onReasoning: (kind: ReasoningKind | 'mixed') => void;
  onGk: (cat: GkCategory | 'mixed') => void;
}) {
  const [cat, setCat] = useState<Cat>(readTab);
  const index = TABS.findIndex((t) => t.cat === cat);
  const tab = TABS[index];

  const source = cat === 'maths' ? MATHS_DRILLS : cat === 'reasoning' ? REASONING_DRILLS : GK_CATEGORIES;
  const drills: Drill[] = source.map((d) => ({
    key: d.key, label: d.label, hint: d.hint, glyph: GLYPHS[`${cat}:${d.key}`] ?? '•', best: bests[bestKey(cat, d.key)],
  }));
  const mixed = drills.find((d) => d.key === 'mixed');
  const others = drills.filter((d) => d.key !== 'mixed');

  const pick = (key: string) => {
    if (cat === 'maths') onMaths(key as MathsDrill);
    else if (cat === 'reasoning') onReasoning(key as ReasoningKind | 'mixed');
    else onGk(key as GkCategory | 'mixed');
  };

  const choose = (next: Cat) => {
    setCat(next);
    try { localStorage.setItem(TAB_KEY, next); } catch { /* ignore */ }
  };

  const onTabKey = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const next = TABS[(index + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length];
    choose(next.cat);
    document.getElementById(`sp-tab-${next.cat}`)?.focus();
  };

  return (
    <section className="sp-practice sp-rise" data-cat={cat} style={{ animationDelay: '140ms' }} aria-labelledby="sp-practice-title">
      <div className="sp-section-head">
        <h2 id="sp-practice-title">Practice anytime</h2>
        <span className="sp-no-signin">No sign-in needed</span>
      </div>

      <div className="sp-tabs" role="tablist" aria-label="Practice type" onKeyDown={onTabKey}>
        <span className="sp-tabs-pill" aria-hidden="true" style={{ transform: `translateX(${index * 100}%)` }} />
        {TABS.map((t) => (
          <button
            key={t.cat}
            id={`sp-tab-${t.cat}`}
            type="button"
            role="tab"
            aria-selected={t.cat === cat}
            aria-controls="sp-practice-panel"
            tabIndex={t.cat === cat ? 0 : -1}
            className={`sp-tab${t.cat === cat ? ' is-on' : ''}`}
            onClick={() => choose(t.cat)}
          >
            <span aria-hidden="true">{t.icon}</span>{t.label}
          </button>
        ))}
      </div>

      <div id="sp-practice-panel" role="tabpanel" aria-labelledby={`sp-tab-${cat}`} key={cat} className="sp-practice-panel">
        {mixed && (
          <button type="button" className="sp-feature" onClick={() => pick('mixed')}>
            <span className="sp-feature-glyph" aria-hidden="true">{mixed.glyph}</span>
            <span className="sp-feature-text">
              <b>{tab.mixedTitle}</b>
              <small>{tab.note}</small>
            </span>
            <span className="sp-feature-end">
              {mixed.best ? <span className="sp-best">🏅 {mixed.best}</span> : null}
              <span className="sp-go" aria-hidden="true">▶</span>
            </span>
          </button>
        )}

        <div className="sp-drills">
          {others.map((d, i) => (
            <button
              key={d.key}
              type="button"
              className={`sp-drill${d.key === 'telugu' ? ' is-special' : ''}`}
              style={{ animationDelay: `${60 + i * 35}ms` }}
              onClick={() => pick(d.key)}
              aria-label={`${d.label}: ${d.hint}${d.best ? `, best ${d.best}` : ''}`}
            >
              <span className="sp-drill-glyph" aria-hidden="true">{d.glyph}</span>
              <span className="sp-drill-text">
                <b>{d.label}</b>
                <small>{d.best ? <span className="sp-best">🏅 {d.best}</span> : d.hint}</small>
              </span>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
