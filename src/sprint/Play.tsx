import { useCallback, useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { COMBO_AFTER, pointsFor } from './engine';
import { prefersReducedMotion } from './fx';
import { checkTyped } from './maths';
import type { ChoiceItem, Item, Outcome, Session, TypedItem } from './types';

/**
 * Plays one session: a timed maths round (type the answer; it moves on the moment
 * it is right) and/or sets of four-option questions. Works with touch and with a
 * keyboard (digits, 1–4 or A–D, Enter for next, Esc to leave).
 */
interface PlayProps {
  session: Session;
  onFinish: (outcomes: Outcome[]) => void;
  onExit: () => void;
}

type Phase = 'intro' | 'countdown' | 'play' | 'feedback';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', '⌫'];
const OPTION_KEYS = ['A', 'B', 'C', 'D'];
const ROUND_ICONS: Record<string, string> = { Maths: '🧮', Reasoning: '🧩', GK: '🌏', Recall: '🧠' };

/** The cheer shown when a streak reaches a milestone, or null. */
export function comboCallout(streak: number): string | null {
  if (streak === COMBO_AFTER) return '🔥 Combo! Every answer ×1.5';
  if (streak === 5) return '⚡ 5 in a row!';
  if (streak === 10) return '🚀 10 in a row! Unstoppable';
  if (streak === 15) return '🌟 15 in a row!';
  if (streak >= 20 && streak % 5 === 0) return `👑 ${streak} in a row!`;
  return null;
}

function roundIntro(session: Session, index: number) {
  const round = session.rounds[index];
  if (round.type === 'timed') {
    return { title: `${round.label}: ${round.seconds} seconds`, text: 'Type the answer. It moves on the moment you are right, no Enter key. The clock starts with your first digit.' };
  }
  return {
    title: `${round.label}: ${round.items.length} questions`,
    text: 'Pick the right option. Faster answers earn up to 10 bonus points. Three right in a row and every answer is worth 1.5×.',
  };
}

export function Play({ session, onFinish, onExit }: PlayProps) {
  const multiRound = session.rounds.length > 1;
  const [roundIdx, setRoundIdx] = useState(0);
  const [itemIdx, setItemIdx] = useState(0);
  const [phase, setPhase] = useState<Phase>(multiRound ? 'intro' : 'countdown');
  const [input, setInput] = useState('');
  const [flash, setFlash] = useState<'right' | 'wrong' | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [floatText, setFloatText] = useState<{ id: number; text: string; hot: boolean } | null>(null);
  const [callout, setCallout] = useState<{ id: number; text: string } | null>(null);
  const [clockStart, setClockStart] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  // The "Leave this game?" popup is open. The round clock stops while it is.
  const [leaving, setLeaving] = useState(false);
  const pausedAt = useRef<number | null>(null);

  const outcomes = useRef<Outcome[]>([]);
  const shownAt = useRef(Date.now());
  const mistakes = useRef(0);
  const streakRef = useRef(0);
  const finished = useRef(false);
  const advanceTimer = useRef<number | null>(null);
  // True between a right typed answer and the next question, so extra key
  // presses in that moment are not added to the next answer.
  const busy = useRef(false);

  const round = session.rounds[roundIdx];
  const item: Item | undefined = round.items[itemIdx];
  const timed = round.type === 'timed';
  const remainingMs = timed && clockStart ? Math.max(0, round.seconds * 1000 - (now - clockStart)) : timed ? round.seconds * 1000 : 0;

  // ── Moving through the session ──────────────────────────────────────────

  const nextRound = useCallback(() => {
    if (roundIdx + 1 >= session.rounds.length) {
      if (!finished.current) {
        finished.current = true;
        onFinish(outcomes.current);
      }
      return;
    }
    setRoundIdx(roundIdx + 1);
    setItemIdx(0);
    setInput('');
    setPicked(null);
    setClockStart(null);
    mistakes.current = 0;
    setPhase('intro');
  }, [roundIdx, session.rounds.length, onFinish]);

  const nextItem = useCallback(() => {
    if (advanceTimer.current) { window.clearTimeout(advanceTimer.current); advanceTimer.current = null; }
    setInput('');
    setPicked(null);
    setFlash(null);
    mistakes.current = 0;
    busy.current = false;
    shownAt.current = Date.now();
    if (itemIdx + 1 >= round.items.length) {
      nextRound();
      return;
    }
    setItemIdx(itemIdx + 1);
    setPhase('play');
  }, [itemIdx, round.items.length, nextRound]);

  const record = (it: Item, correct: boolean, skipped = false) => {
    const ms = Date.now() - shownAt.current;
    const points = correct ? pointsFor(it, ms, streakRef.current) : 0;
    outcomes.current.push({ item: it, correct, mistakes: correct ? mistakes.current : Math.max(1, mistakes.current), skipped, ms, points });
    streakRef.current = correct ? streakRef.current + 1 : 0;
    setStreak(streakRef.current);
    if (correct) {
      setScore((s) => s + points);
      setFloatText({ id: Date.now(), text: `+${points}`, hot: streakRef.current > COMBO_AFTER });
      const cheer = comboCallout(streakRef.current);
      if (cheer) setCallout({ id: Date.now(), text: cheer });
    }
  };

  useEffect(() => {
    if (!callout) return undefined;
    const t = window.setTimeout(() => setCallout(null), 1400);
    return () => window.clearTimeout(t);
  }, [callout]);

  // ── Timed round clock ───────────────────────────────────────────────────

  useEffect(() => {
    if (!timed || !clockStart || phase === 'intro' || leaving) return undefined;
    const t = window.setInterval(() => setNow(Date.now()), 100);
    return () => window.clearInterval(t);
  }, [timed, clockStart, phase, leaving]);

  useEffect(() => {
    if (!timed || !clockStart || remainingMs > 0 || phase === 'intro') return;
    // Time is up: a question already tried and missed still counts as a miss.
    if (item && mistakes.current > 0) record(item, false);
    nextRound();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remainingMs]);

  // ── Typed answers ───────────────────────────────────────────────────────

  const pressKey = useCallback((key: string) => {
    if (phase !== 'play' || !item || item.kind !== 'typed' || busy.current) return;
    if (timed && !clockStart) {
      const t = Date.now();
      setClockStart(t);
      setNow(t);
      shownAt.current = t;
    }
    let value = input;
    if (key === '⌫') value = value.slice(0, -1);
    else if (key === '.') value = value.includes('.') ? value : `${value || '0'}.`;
    else if (/^\d$/.test(key)) value = (value + key).slice(0, 8);
    else return;

    const check = checkTyped(item as TypedItem, value);
    if (check === 'right') {
      busy.current = true;
      setInput(value);
      setFlash('right');
      record(item, true);
      // Next question straight away: speed is the game.
      window.setTimeout(nextItem, 120);
      return;
    }
    if (check === 'wrong') {
      mistakes.current += 1;
      streakRef.current = 0;
      setStreak(0);
      setInput(value);
      setFlash('wrong');
      window.setTimeout(() => { setInput(''); setFlash(null); }, 300);
      return;
    }
    setFlash(null);
    setInput(value);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, item, timed, clockStart, input, nextItem]);

  const skipTyped = () => {
    if (phase !== 'play' || !item || busy.current) return;
    if (timed && !clockStart) return;
    record(item, false, true);
    nextItem();
  };

  // ── Four-option answers ─────────────────────────────────────────────────

  const choose = useCallback((index: number) => {
    if (phase !== 'play' || !item || item.kind !== 'choice') return;
    const correct = index === item.answerIndex;
    setPicked(index);
    record(item, correct);
    setPhase('feedback');
    if (correct) advanceTimer.current = window.setTimeout(nextItem, 1100);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, item, nextItem]);

  // Intro -> 3, 2, 1, Go! -> play. The question's clock starts after the countdown.
  const startRound = () => setPhase('countdown');
  const countdownDone = useCallback(() => {
    shownAt.current = Date.now();
    setPhase('play');
  }, []);

  // Leaving before any answer needs no question. After that, ask in our own
  // popup (not the browser's) and stop the clock until the player decides.
  const exit = () => {
    if (outcomes.current.length === 0) { onExit(); return; }
    if (leaving) return;
    pausedAt.current = Date.now();
    setLeaving(true);
  };

  const keepPlaying = () => {
    const t = Date.now();
    const paused = pausedAt.current === null ? 0 : t - pausedAt.current;
    pausedAt.current = null;
    // Give back the time the popup was open, to the round clock and to the
    // question's speed bonus.
    setClockStart((c) => (c === null ? c : c + paused));
    shownAt.current = Math.min(shownAt.current + paused, t);
    setNow(t);
    setLeaving(false);
  };

  // ── Keyboard ────────────────────────────────────────────────────────────

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (leaving) {
        if (e.key === 'Escape') { e.preventDefault(); keepPlaying(); }
        return;
      }
      if (e.key === 'Escape') { exit(); return; }
      if (phase === 'intro' && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); startRound(); return; }
      if (!item) return;
      if (item.kind === 'typed') {
        if (/^\d$/.test(e.key) || e.key === '.') { e.preventDefault(); pressKey(e.key); }
        else if (e.key === 'Backspace') { e.preventDefault(); pressKey('⌫'); }
        else if (e.key === 'Tab') { e.preventDefault(); skipTyped(); }
        return;
      }
      if (phase === 'feedback' && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); nextItem(); return; }
      const k = e.key.toUpperCase();
      const index = ['1', '2', '3', '4'].includes(k) ? Number(k) - 1 : OPTION_KEYS.indexOf(k);
      if (index >= 0 && index < item.options.length) { e.preventDefault(); choose(index); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  useEffect(() => () => { if (advanceTimer.current) window.clearTimeout(advanceTimer.current); }, []);

  // ── Render ──────────────────────────────────────────────────────────────

  const totalItems = round.type === 'set' ? round.items.length : 0;
  const progress = timed ? remainingMs / (round.seconds * 1000) : (itemIdx + (phase === 'feedback' ? 1 : 0)) / Math.max(1, totalItems);
  const seconds = Math.ceil(remainingMs / 1000);
  const comboOn = streak >= COMBO_AFTER;

  return (
    <div className="sp-play">
      <div className="sp-topbar">
        <button type="button" className="sp-icon-btn" onClick={exit} aria-label="Leave game">✕</button>
        {timed ? (
          <span className={`sp-pill sp-pill-timer${seconds <= 10 && clockStart ? ' is-low' : ''}`} aria-label={`${seconds} seconds left`}>
            ⏱ 0:{String(seconds).padStart(2, '0')}
          </span>
        ) : (
          <span className="sp-pill">{Math.min(itemIdx + 1, totalItems)} / {totalItems}</span>
        )}
        <span className="sp-spacer" />
        {comboOn && <span key={`combo-${streak >= 10 ? 'big' : 'on'}`} className={`sp-pill sp-pill-combo${streak >= 10 ? ' is-big' : ''}`}>🔥 ×1.5 <small>{streak}</small></span>}
        <span key={`score-${score}`} className={`sp-pill sp-pill-score${score > 0 ? ' is-bump' : ''}`} aria-label={`Score ${score}`}>{score} pts</span>
      </div>
      <div className={`sp-progress${timed && clockStart && seconds <= 10 ? ' is-low' : ''}`} aria-hidden="true"><i style={{ width: `${Math.round(progress * 100)}%` }} /></div>

      {phase === 'countdown' ? (
        <Countdown label={`${ROUND_ICONS[round.label] ?? '🎯'} ${round.label}`} onDone={countdownDone} />
      ) : phase === 'intro' ? (
        <div className="sp-intro">
          <span className="sp-intro-icon" aria-hidden="true">{ROUND_ICONS[round.label] ?? '🎯'}</span>
          <span className="sp-intro-step">Round {roundIdx + 1} of {session.rounds.length}</span>
          <h2>{roundIntro(session, roundIdx).title}</h2>
          <p>{roundIntro(session, roundIdx).text}</p>
          <button type="button" className="sp-btn sp-btn-brand" onClick={startRound} autoFocus>
            {roundIdx === 0 ? 'Start' : 'Next round'}
          </button>
        </div>
      ) : item?.kind === 'typed' ? (
        <TypedView
          item={item}
          label={`${round.label}${multiRound ? ` · Round ${roundIdx + 1}` : ''}`}
          input={input}
          flash={flash}
          waiting={timed && !clockStart}
          onKey={pressKey}
          onSkip={skipTyped}
        />
      ) : item ? (
        <ChoiceView
          key={item.id}
          item={item}
          label={`${multiRound ? `Round ${roundIdx + 1} · ` : ''}${item.topic}`}
          picked={picked}
          onChoose={choose}
          onNext={nextItem}
          isLast={itemIdx + 1 >= round.items.length && roundIdx + 1 >= session.rounds.length}
        />
      ) : null}

      {floatText && (
        <span key={`float-${floatText.id}`} className="sp-pop" aria-hidden="true">
          <span className="sp-burst">{Array.from({ length: 8 }, (_, i) => <i key={i} style={{ ['--a' as string]: `${i * 45}deg` }} />)}</span>
          <span className={`sp-float${floatText.hot ? ' is-hot' : ''}`}>{floatText.text}</span>
        </span>
      )}
      {callout && <div key={`callout-${callout.id}`} className="sp-callout" role="status">{callout.text}</div>}
      {leaving && <LeaveDialog onStay={keepPlaying} onLeave={onExit} />}
    </div>
  );
}

/**
 * "Leave this game?" in the game's own look. "Keep playing" has the focus, so
 * Enter, Escape (handled with the game's keys) and a tap outside all stay in
 * the game; Tab moves only between the two buttons.
 */
export function LeaveDialog({ onStay, onLeave }: { onStay: () => void; onLeave: () => void }) {
  const stayRef = useRef<HTMLButtonElement>(null);
  const leaveRef = useRef<HTMLButtonElement>(null);
  useEffect(() => { stayRef.current?.focus(); }, []);
  const trapTab = (e: ReactKeyboardEvent) => {
    if (e.key !== 'Tab') return;
    e.preventDefault();
    e.stopPropagation();
    (document.activeElement === stayRef.current ? leaveRef : stayRef).current?.focus();
  };
  return (
    <div className="sp-modal-backdrop" onPointerDown={(e) => { if (e.target === e.currentTarget) onStay(); }}>
      <div
        className="sp-modal"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="sp-leave-title"
        aria-describedby="sp-leave-text"
        onKeyDown={trapTab}
      >
        <span className="sp-modal-icon" aria-hidden="true">🚪</span>
        <h2 id="sp-leave-title">Leave this game?</h2>
        <p id="sp-leave-text">Your score so far will not be saved.</p>
        <div className="sp-btn-row">
          <button ref={leaveRef} type="button" className="sp-btn sp-btn-danger" onClick={onLeave}>Leave</button>
          <button ref={stayRef} type="button" className="sp-btn sp-btn-brand" onClick={onStay}>Keep playing</button>
        </div>
      </div>
    </div>
  );
}

/** 3, 2, 1, Go! before each round, so nobody is caught off guard by the clock. */
function Countdown({ label, onDone }: { label: string; onDone: () => void }) {
  const [n, setN] = useState(() => (prefersReducedMotion() ? 0 : 3));
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    const t = window.setTimeout(() => (n > 0 ? setN(n - 1) : done.current()), n > 0 ? 600 : 420);
    return () => window.clearTimeout(t);
  }, [n]);
  return (
    <div className="sp-countdown" role="status" aria-live="assertive">
      <p className="sp-countdown-label">{label}</p>
      <span key={n} className={`sp-countdown-n${n === 0 ? ' is-go' : ''}`}>{n > 0 ? n : 'Go!'}</span>
      <span className="sp-countdown-ring" aria-hidden="true" />
    </div>
  );
}

function TypedView({ item, label, input, flash, waiting, onKey, onSkip }: {
  item: TypedItem; label: string; input: string; flash: 'right' | 'wrong' | null; waiting: boolean;
  onKey: (k: string) => void; onSkip: () => void;
}) {
  return (
    <>
      <p className="sp-round-label">{label}</p>
      <div className="sp-typed-stage">
        <div key={item.id} className="sp-typed-prompt" aria-live="polite">{item.prompt}</div>
        <div className={`sp-typed-input${flash === 'wrong' ? ' is-wrong' : flash === 'right' ? ' is-right' : ''}`} aria-label="Your answer">
          {input}<span className="sp-caret" aria-hidden="true" />
        </div>
        <div className="sp-typed-hint">
          {waiting ? 'Type your answer to start the clock' : flash === 'wrong' ? 'Not quite. Try again or skip.' : ' '}
        </div>
        <div className="sp-desktop-keys">Type with your keyboard · Tab to skip · Esc to leave</div>
      </div>
      <div className="sp-keypad is-auto" role="group" aria-label="Number pad">
        {KEYS.map((k) => (
          <button
            key={k}
            type="button"
            className="sp-key"
            onPointerDown={(e) => { e.preventDefault(); onKey(k); }}
            aria-label={k === '⌫' ? 'Delete' : k}
          >
            {k}
          </button>
        ))}
        <button type="button" className="sp-key sp-key-skip" style={{ gridColumn: '1 / -1', minHeight: 44 }} onClick={onSkip} disabled={waiting}>
          Skip this one
        </button>
      </div>
    </>
  );
}

function ChoiceView({ item, label, picked, onChoose, onNext, isLast }: {
  item: ChoiceItem; label: string; picked: number | null; onChoose: (i: number) => void; onNext: () => void; isLast: boolean;
}) {
  const answered = picked !== null;
  const wrong = answered && picked !== item.answerIndex;
  return (
    <div className="sp-choice-stage">
      <p className="sp-round-label">{label}</p>
      <p className="sp-question">{item.prompt}</p>
      {item.display && <p className="sp-question-display">{item.display}</p>}
      <div className="sp-options">
        {item.options.map((opt, i) => {
          const state = !answered ? '' : i === item.answerIndex ? ' is-right' : i === picked ? ' is-wrong' : '';
          return (
            <button key={i} type="button" className={`sp-option${state}`} onClick={() => onChoose(i)} disabled={answered}>
              <span className="sp-option-key" aria-hidden="true">{answered && i === item.answerIndex ? '✓' : answered && i === picked ? '✕' : OPTION_KEYS[i]}</span>
              <span>{opt}</span>
            </button>
          );
        })}
      </div>
      {answered && item.explain && (
        <div className="sp-explain" role="status">
          {wrong ? <>Answer: <b>{item.options[item.answerIndex]}</b>. </> : '💡 '}{item.explain}
        </div>
      )}
      {wrong && (
        <div className="sp-next-bar">
          <button type="button" className="sp-btn sp-btn-brand" onClick={onNext} autoFocus>
            {isLast ? 'See my result' : 'Next question'}
          </button>
          <p className="sp-typed-hint">This one will come back in Recall so you remember it.</p>
        </div>
      )}
    </div>
  );
}
