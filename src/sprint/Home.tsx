import { GK_CATEGORIES, GK_FACT_COUNT, type GkCategory } from './facts';
import { MATHS_DRILLS, type MathsDrill } from './maths';
import { REASONING_DRILLS, type ReasoningKind } from './reasoning';
import { DAILY_GK, DAILY_MATHS_SECONDS, DAILY_REASONING, formatDate, rankFor } from './engine';
import { bestKey, type DailyRecord } from './storage';

interface HomeProps {
  today: string;
  daily: DailyRecord | null;
  players: number | null;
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

function untilText(ts: number): string {
  const mins = Math.max(1, Math.round((ts - Date.now()) / 60000));
  if (mins < 60) return `${mins} min`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'}`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? '' : 's'}`;
}

export function Home(props: HomeProps) {
  const { today, daily, players, bests, dueCount, nextDue } = props;
  const rank = daily ? rankFor(daily.score) : null;

  return (
    <main>
      <section className="sp-card sp-hero" aria-labelledby="sp-daily-title">
        <p className="sp-eyebrow">Today's Challenge · {formatDate(today)}</p>
        {daily ? (
          <>
            <h1 id="sp-daily-title" className="sp-hero-title">Done for today. Nice work!</h1>
            <div className="sp-hero-done">
              <strong>{daily.score}</strong>
              <span>points · {rank?.title} 🎖</span>
            </div>
            <div className="sp-hero-grid" aria-label={`${daily.choiceCorrect} of ${daily.choiceTotal} questions right`}>{daily.grid}</div>
            <p className="sp-hero-sub">A new challenge opens at midnight.</p>
            <div className="sp-btn-row">
              <button type="button" className="sp-btn sp-btn-white" onClick={props.onBoard}>Leaderboard</button>
              <button type="button" className="sp-btn sp-btn-glass" onClick={props.onShareDaily}>Share</button>
            </div>
          </>
        ) : (
          <>
            <h1 id="sp-daily-title" className="sp-hero-title">One quick challenge. Same for every aspirant.</h1>
            <p className="sp-hero-sub">
              About 3 minutes{players ? ` · ${players.toLocaleString('en-IN')} played today` : ''}. See where you rank today.
            </p>
            <ul className="sp-hero-steps" aria-label="Rounds">
              <li>① Maths · {DAILY_MATHS_SECONDS}s</li>
              <li>② Reasoning · {DAILY_REASONING}</li>
              <li>③ GK · {DAILY_GK}</li>
            </ul>
            <button type="button" className="sp-btn sp-btn-white" onClick={props.onDaily}>
              Start today's challenge
            </button>
          </>
        )}
      </section>

      <button type="button" className="sp-card sp-recall" onClick={props.onRecall} disabled={dueCount === 0} aria-label={dueCount ? `Recall ${dueCount} questions` : 'Recall'}>
        <span className="sp-recall-icon" aria-hidden="true">🧠</span>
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
        title="Maths speed"
        note="60 seconds · type the answer"
        items={MATHS_DRILLS.map((d) => ({ key: d.key, label: d.label, hint: d.hint, best: bests[bestKey('maths', d.key)] }))}
        onPick={(k) => props.onMaths(k as MathsDrill)}
      />
      <PracticeSection
        title="Reasoning puzzles"
        note="10 questions · new every time"
        items={REASONING_DRILLS.map((d) => ({ key: d.key, label: d.label, hint: d.hint, best: bests[bestKey('reasoning', d.key)] }))}
        onPick={(k) => props.onReasoning(k as ReasoningKind | 'mixed')}
      />
      <PracticeSection
        title="GK rapid fire"
        note={`${GK_FACT_COUNT} checked facts`}
        items={GK_CATEGORIES.map((c) => ({ key: c.key, label: c.label, hint: c.hint, best: bests[bestKey('gk', c.key)], special: c.key === 'telugu' }))}
        onPick={(k) => props.onGk(k as GkCategory | 'mixed')}
      />

      <a className="sp-card sp-bridge" href="/">
        <span className="sp-recall-icon" aria-hidden="true" style={{ background: 'var(--ok-soft)' }}>📘</span>
        <span>
          <b>Real exam questions next</b>
          <p>Today's 10: real previous-year questions for your exam, and the subject you should work on.</p>
        </span>
        <span className="sp-recall-go">Open →</span>
      </a>
    </main>
  );
}

function PracticeSection({ title, note, items, onPick }: {
  title: string;
  note: string;
  items: { key: string; label: string; hint: string; best?: number; special?: boolean }[];
  onPick: (key: string) => void;
}) {
  return (
    <section>
      <div className="sp-section-head">
        <h2>{title}</h2>
        <span>{note}</span>
      </div>
      <div className="sp-grid">
        {items.map((it) => (
          <button key={it.key} type="button" className={`sp-tile${it.special ? ' sp-tile-special' : ''}`} onClick={() => onPick(it.key)}>
            <span className="sp-tile-label">{it.special ? '⭐ ' : ''}{it.label}</span>
            <span className="sp-tile-hint">{it.hint}</span>
            {it.best ? <span className="sp-tile-best">Best {it.best}</span> : null}
          </button>
        ))}
      </div>
    </section>
  );
}
