import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { ArrowLeft, Check, ChevronDown, Home, RotateCcw, Share2, Sparkles, Swords, Users, X } from 'lucide-react';
import { type View } from '../types';
import { fetchAcceptedAnswers, fetchExplanation, fetchPlayQuestions, readTargetCommission, type PlayQuestion } from '../lib/play';
import { ExplanationSteps } from '../components/play/ExplanationSteps';
import { phCapture } from '../lib/posthog';
import { Chiluka } from '../components/mascot/Chiluka';
import { Confetti } from '../components/ui/Confetti';
import '../styles/play/battle.css';

/* Battle: 7 real exam questions, 15 seconds each, against ParikshaBot.
   ParikshaBot is always named as a bot. Live battles against other students
   (Battle Hour, "beat me" links) come later and are described as "coming soon". */

const ROUNDS = 7;
const SECONDS = 15;
const REVEAL_MS = 1600;
const LETTERS = ['A', 'B', 'C', 'D'] as const;
type Letter = typeof LETTERS[number];

type Level = 'easy' | 'medium' | 'hard';
const LEVELS: Record<Level, { label: string; accuracy: number; time: [number, number]; blurb: string }> = {
  easy: { label: 'Easy', accuracy: 0.55, time: [6, 13], blurb: 'Gets about 5 in 10 right, takes its time' },
  medium: { label: 'Medium', accuracy: 0.7, time: [4.5, 10], blurb: 'Gets about 7 in 10 right' },
  hard: { label: 'Hard', accuracy: 0.85, time: [3, 8], blurb: 'Gets about 8 in 10 right, and quickly' },
};

interface Round {
  question: PlayQuestion;
  answers: string[];
  botPick: Letter;
  botAt: number; // seconds
}

interface RoundResult {
  myPick: Letter | null;
  myAt: number | null;
  myPoints: number;
  myCorrect: boolean;
  botPick: Letter | null;
  botPoints: number;
  botCorrect: boolean;
}

interface Record_ { wins: number; losses: number; draws: number; best: number }

const recordKey = (uid: string) => `pyq_battle_record_${uid}`;
function readRecord(uid: string): Record_ {
  try {
    return { wins: 0, losses: 0, draws: 0, best: 0, ...JSON.parse(localStorage.getItem(recordKey(uid)) || '{}') };
  } catch {
    return { wins: 0, losses: 0, draws: 0, best: 0 };
  }
}
function saveRecord(uid: string, record: Record_) {
  try { localStorage.setItem(recordKey(uid), JSON.stringify(record)); } catch { /* ignore */ }
}

/** Right answers earn 100 points plus 10 for every second left on the clock. */
export function battlePoints(correct: boolean, secondsTaken: number) {
  if (!correct) return 0;
  return 100 + Math.round(Math.max(0, SECONDS - secondsTaken) * 10);
}

function planBotAnswer(answers: string[], level: Level): { pick: Letter; at: number } {
  const { accuracy, time } = LEVELS[level];
  const right = answers[0] as Letter;
  const wrong = LETTERS.filter(letter => !answers.includes(letter));
  const correct = Math.random() < accuracy || wrong.length === 0;
  const pick = correct ? right : wrong[Math.floor(Math.random() * wrong.length)];
  const at = time[0] + Math.random() * (time[1] - time[0]);
  return { pick, at: Math.round(at * 10) / 10 };
}

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map(part => part[0]?.toUpperCase() || '').join('') || 'You';
}

export function BattleView({ userId, firstName, setView }: { userId: string; firstName: string; setView: (view: View) => void }) {
  const commission = useMemo(() => readTargetCommission(userId), [userId]);
  const [stage, setStage] = useState<'lobby' | 'loading' | 'play' | 'result' | 'error'>('lobby');
  const [level, setLevel] = useState<Level>('medium');
  const [error, setError] = useState('');
  const [rounds, setRounds] = useState<Round[]>([]);
  const [results, setResults] = useState<RoundResult[]>([]);
  const [index, setIndex] = useState(0);
  const [startedAt, setStartedAt] = useState(0);
  const [now, setNow] = useState(0);
  const [myPick, setMyPick] = useState<Letter | null>(null);
  const [myAt, setMyAt] = useState<number | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [record, setRecord] = useState<Record_>(() => readRecord(userId));
  const finishing = useRef(false);
  const [openRecap, setOpenRecap] = useState<string | null>(null);
  // confetti after a win; stops early once the student starts reviewing
  const [celebrate, setCelebrate] = useState(true);
  // question id -> explanation text, 'loading' or 'failed'
  const [explanations, setExplanations] = useState<Record<string, string>>({});

  const explanationState = useRef<Record<string, string>>({});
  const loadExplanation = useCallback(async (questionId: string, retry = false) => {
    const current = explanationState.current[questionId];
    if (current === 'loading' || (current && current !== 'failed' && !retry)) return;
    explanationState.current[questionId] = 'loading';
    setExplanations(prev => ({ ...prev, [questionId]: 'loading' }));
    const text = await fetchExplanation(questionId);
    explanationState.current[questionId] = text ?? 'failed';
    setExplanations(prev => ({ ...prev, [questionId]: text ?? 'failed' }));
    if (text) phCapture('battle_explanation_viewed', { question_id: questionId });
  }, []);

  const toggleRecap = (questionId: string) => {
    setCelebrate(false);
    setOpenRecap(current => (current === questionId ? null : questionId));
    if (openRecap !== questionId) void loadExplanation(questionId);
  };

  const start = useCallback(async () => {
    setStage('loading');
    setError('');
    phCapture('battle_started', { opponent: 'bot', level, commission });
    try {
      const minWait = new Promise(resolve => setTimeout(resolve, 1800));
      const questions = await fetchPlayQuestions(commission, ROUNDS + 5);
      const withAnswers = await Promise.all(questions.map(async question => ({ question, answers: await fetchAcceptedAnswers(question.id) })));
      const usable = withAnswers.filter(item => item.answers.length > 0).slice(0, ROUNDS);
      await minWait;
      if (usable.length < 5) throw new Error('Not enough questions with checked answers right now. Please try again.');
      setRounds(usable.map(item => {
        const plan = planBotAnswer(item.answers, level);
        return { ...item, botPick: plan.pick, botAt: plan.at };
      }));
      setResults([]);
      setOpenRecap(null);
      setCelebrate(true);
      setIndex(0);
      setMyPick(null);
      setMyAt(null);
      setRevealed(false);
      finishing.current = false;
      const t = performance.now();
      setStartedAt(t);
      setNow(t);
      setStage('play');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong. Please try again.');
      setStage('error');
    }
  }, [commission, level]);

  // Clock: ticks while a round is being answered.
  useEffect(() => {
    if (stage !== 'play' || revealed) return;
    const timer = window.setInterval(() => setNow(performance.now()), 100);
    return () => window.clearInterval(timer);
  }, [stage, revealed, index]);

  const round = rounds[index];
  const elapsed = Math.max(0, (now - startedAt) / 1000);
  const botAnswered = Boolean(round && elapsed >= round.botAt);
  const timeLeft = Math.max(0, SECONDS - elapsed);

  // A round ends when both have answered or time runs out.
  useEffect(() => {
    if (stage !== 'play' || !round || revealed) return;
    if ((myPick && botAnswered) || elapsed >= SECONDS) {
      const myCorrect = Boolean(myPick && round.answers.includes(myPick));
      const botDone = round.botAt <= SECONDS;
      const botCorrect = botDone && round.answers.includes(round.botPick);
      setResults(prev => [...prev, {
        myPick,
        myAt,
        myCorrect,
        myPoints: battlePoints(myCorrect, myAt ?? SECONDS),
        botPick: botDone ? round.botPick : null,
        botCorrect,
        botPoints: battlePoints(botCorrect, round.botAt),
      }]);
      setRevealed(true);
    }
  }, [stage, round, revealed, myPick, myAt, botAnswered, elapsed]);

  // After the reveal, move on or finish.
  useEffect(() => {
    if (!revealed || stage !== 'play') return;
    const timer = window.setTimeout(() => {
      if (index + 1 < rounds.length) {
        setIndex(index + 1);
        setMyPick(null);
        setMyAt(null);
        setRevealed(false);
        const t = performance.now();
        setStartedAt(t);
        setNow(t);
      } else if (!finishing.current) {
        finishing.current = true;
        setStage('result');
      }
    }, REVEAL_MS);
    return () => window.clearTimeout(timer);
  }, [revealed, stage, index, rounds.length]);

  const myTotal = results.reduce((sum, r) => sum + r.myPoints, 0);
  const botTotal = results.reduce((sum, r) => sum + r.botPoints, 0);
  const outcome: 'win' | 'loss' | 'draw' = myTotal > botTotal ? 'win' : myTotal < botTotal ? 'loss' : 'draw';

  // Save the result once.
  useEffect(() => {
    if (stage !== 'result') return;
    const next = { ...readRecord(userId) };
    if (outcome === 'win') next.wins += 1;
    else if (outcome === 'loss') next.losses += 1;
    else next.draws += 1;
    next.best = Math.max(next.best, myTotal);
    saveRecord(userId, next);
    setRecord(next);
    phCapture('battle_finished', { opponent: 'bot', level, outcome, score: myTotal, correct: results.filter(r => r.myCorrect).length });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage]);

  const pick = (letter: Letter) => {
    if (revealed || myPick || stage !== 'play') return;
    setMyPick(letter);
    setMyAt(Math.round(elapsed * 10) / 10);
  };

  const share = () => {
    const correct = results.filter(r => r.myCorrect).length;
    const text = outcome === 'win'
      ? `I beat ParikshaBot ${myTotal}–${botTotal} in a ${commission} battle on ParikshaGPT ⚔️ (${correct}/${results.length} right). Think you can beat that? https://parikshagpt.in`
      : `I scored ${myTotal} in a ${commission} battle on ParikshaGPT ⚔️ (${correct}/${results.length} right). Can you do better? https://parikshagpt.in`;
    phCapture('battle_shared', { outcome });
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
  };

  const you = firstName || 'You';
  const games = record.wins + record.losses + record.draws;
  const levelKeys = Object.keys(LEVELS) as Level[];

  /* ── Lobby ── */
  if (stage === 'lobby' || stage === 'error') {
    return (
      <div className="bt">
        <div className="bt-top">
          <button type="button" className="bt-back" onClick={() => setView('home')} aria-label="Back to home"><ArrowLeft size={18} /></button>
          <h1>Battle</h1>
          {games > 0 && <span className="bt-record">{record.wins}W · {record.losses}L{record.draws ? ` · ${record.draws}D` : ''} · best {record.best}</span>}
        </div>

        <section className="bt-arena ph-rise" data-mode="lobby" style={{ '--i': 0 } as CSSProperties}>
          <div className="bt-fighter">
            <span className="bt-avatar bt-avatar-you bt-slide-l">{initials(you)}</span>
            <strong>{you}</strong>
            <small>{commission} aspirant</small>
          </div>
          <div className="bt-arena-mid">
            <span className="bt-vs" aria-hidden="true">VS</span>
            <h2>Answer right. Answer fast.</h2>
          </div>
          <div className="bt-fighter">
            <span className="bt-avatar bt-avatar-bot bt-slide-r" aria-hidden="true">🤖</span>
            <strong>ParikshaBot</strong>
            <small>{LEVELS[level].label} bot</small>
          </div>
          <ul className="bt-rules">
            <li><b>{ROUNDS}</b> real {commission} questions</li>
            <li><b>{SECONDS}s</b> per question</li>
            <li>Right answer: <b>100</b> + <b>10</b> per second left</li>
          </ul>
        </section>

        <section className="bt-card bt-setup ph-rise" style={{ '--i': 1 } as CSSProperties} aria-labelledby="bt-level-title">
          <h3 id="bt-level-title">Choose your opponent</h3>
          <div className="bt-setup-row">
            <div className="bt-levels" role="radiogroup" aria-labelledby="bt-level-title">
              {levelKeys.map((key, n) => (
                <button type="button" key={key} role="radio" aria-checked={level === key} className="bt-level" data-active={level === key || undefined} onClick={() => setLevel(key)}>
                  <span className="bt-meter" aria-hidden="true">{[0, 1, 2].map(i => <i key={i} data-on={i <= n || undefined} />)}</span>
                  <strong>{LEVELS[key].label}</strong>
                  <small>{LEVELS[key].blurb}</small>
                </button>
              ))}
            </div>
            <button type="button" className="bt-btn bt-btn-go" onClick={start}>
              <Swords size={18} /> {stage === 'error' ? 'Try again' : 'Start battle'}
            </button>
          </div>
          {stage === 'error' && <p className="bt-error" role="alert">{error}</p>}
        </section>

        <section className="bt-soon ph-rise" style={{ '--i': 2 } as CSSProperties}>
          <span className="bt-soon-icon" aria-hidden="true"><Users size={18} /></span>
          <div>
            <strong>Battles with other aspirants · coming soon</strong>
            <p>Live matches every evening in Battle Hour (8–9 PM), and “beat me” links to challenge friends on WhatsApp.</p>
          </div>
        </section>
      </div>
    );
  }

  /* ── Loading ── */
  if (stage === 'loading') {
    return (
      <div className="bt">
        <section className="bt-arena" data-mode="loading" role="status" aria-live="polite">
          <div className="bt-fighter">
            <span className="bt-avatar bt-avatar-you bt-slide-l">{initials(you)}</span>
            <strong>{you}</strong>
          </div>
          <div className="bt-arena-mid">
            <span className="bt-vs bt-vs-pulse" aria-hidden="true">VS</span>
            <h2>Getting ready…</h2>
            <p className="bt-loading-text">Picking {ROUNDS} questions from real {commission} papers</p>
          </div>
          <div className="bt-fighter">
            <span className="bt-avatar bt-avatar-bot bt-slide-r" aria-hidden="true">🤖</span>
            <strong>ParikshaBot</strong>
          </div>
        </section>
      </div>
    );
  }

  /* ── Result ── */
  if (stage === 'result') {
    const correct = results.filter(r => r.myCorrect).length;
    const times = results.filter(r => r.myCorrect && r.myAt !== null).map(r => r.myAt as number);
    const avg = times.length ? (times.reduce((a, b) => a + b, 0) / times.length).toFixed(1) : '–';
    return (
      <div className="bt">
        {outcome === 'win' && celebrate && <Confetti durationMs={2600} particleCount={90} onDone={() => setCelebrate(false)} />}
        <section className="bt-arena ph-rise" data-mode="result" data-outcome={outcome} style={{ '--i': 0 } as CSSProperties}>
          <div className="bt-fighter" data-winner={outcome === 'win' || undefined}>
            {outcome === 'win' && <span className="bt-crown">Winner</span>}
            <span className="bt-avatar bt-avatar-you">{initials(you)}</span>
            <strong>{you}</strong>
            <b className="bt-big">{myTotal}</b>
          </div>
          <div className="bt-arena-mid">
            <Chiluka mood={outcome === 'win' ? 'cheer' : outcome === 'loss' ? 'sad' : 'wave'} size={96} />
            <h2>{outcome === 'win' ? 'You won! 🏆' : outcome === 'loss' ? 'ParikshaBot won this time' : 'It’s a draw!'}</h2>
            <p className="bt-loading-text">{correct} of {results.length} right · {LEVELS[level].label} bot</p>
          </div>
          <div className="bt-fighter" data-winner={outcome === 'loss' || undefined}>
            {outcome === 'loss' && <span className="bt-crown">Winner</span>}
            <span className="bt-avatar bt-avatar-bot" aria-hidden="true">🤖</span>
            <strong>ParikshaBot</strong>
            <b className="bt-big">{botTotal}</b>
          </div>
        </section>

        <section className="bt-card bt-after ph-rise" style={{ '--i': 1 } as CSSProperties}>
          <div className="bt-result-stats">
            <div><strong>{correct}/{results.length}</strong><small>right</small></div>
            <div><strong>{avg}{avg === '–' ? '' : 's'}</strong><small>avg. time</small></div>
            <div><strong>{record.best}</strong><small>your best</small></div>
          </div>
          <div className="bt-actions">
            <button type="button" className="bt-btn" onClick={start}><RotateCcw size={16} /> Rematch</button>
            <button type="button" className="bt-btn bt-btn-ghost" onClick={share}><Share2 size={16} /> Share on WhatsApp</button>
            <button type="button" className="bt-btn bt-btn-ghost" onClick={() => setStage('lobby')}><Swords size={16} /> Change level</button>
            <button type="button" className="bt-btn bt-btn-text" onClick={() => setView('home')}><Home size={16} /> Home</button>
          </div>
        </section>

        <section className="bt-card bt-recap ph-rise" style={{ '--i': 2 } as CSSProperties} aria-labelledby="bt-recap-title">
          <div className="bt-recap-head">
            <h3 id="bt-recap-title">Question by question</h3>
            <small>Tap a question to see the answer and explanation</small>
          </div>
          <ol>
            {results.map((r, i) => {
              const item = rounds[i];
              if (!item) return null;
              const id = item.question.id;
              const isOpen = openRecap === id;
              const explanation = explanations[id];
              const right = item.answers[0] as Letter | undefined;
              return (
                <li key={id} data-open={isOpen || undefined}>
                  <button type="button" className="bt-recap-row" aria-expanded={isOpen} aria-controls={`bt-recap-${i}`} onClick={() => toggleRecap(id)}>
                    <span className="bt-recap-n">Q{i + 1}</span>
                    <span className="bt-recap-q">{item.question.text}</span>
                    <span className="bt-recap-you" data-ok={r.myCorrect || undefined}>{r.myCorrect ? <Check size={13} /> : <X size={13} />} {r.myPoints}</span>
                    <span className="bt-recap-bot" data-ok={r.botCorrect || undefined}>🤖 {r.botPoints}</span>
                    <ChevronDown size={16} className="bt-recap-chev" aria-hidden="true" />
                  </button>
                  {isOpen && (
                    <div className="bt-recap-detail" id={`bt-recap-${i}`}>
                      <ul className="bt-review-opts" aria-label="Options">
                        {LETTERS.map(letter => {
                          const isRight = letter === right;
                          const isMine = r.myPick === letter;
                          const isBot = r.botPick === letter;
                          return (
                            <li key={letter} data-state={isRight ? 'ok' : isMine ? 'no' : undefined}>
                              <span className="bt-review-letter">{letter}</span>
                              <span className="bt-review-text">{item.question.options[letter]}</span>
                              {(isRight || isMine || isBot) && (
                                <span className="bt-review-tags">
                                  {isRight && <em data-tone="ok"><Check size={12} strokeWidth={3} /> Correct</em>}
                                  {isMine && <em data-tone={isRight ? 'ok' : 'no'}>{isRight ? null : <X size={12} strokeWidth={3} />} You</em>}
                                  {isBot && <em data-tone="bot">🤖 Bot</em>}
                                </span>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                      {!r.myPick && <p className="bt-review-timeout">You didn’t answer this one. Time ran out.</p>}
                      <div className="bt-recap-expl">
                        <h4><Sparkles size={15} aria-hidden="true" /> Explanation</h4>
                        {explanation === undefined || explanation === 'loading' ? (
                          <div className="bt-recap-loading" role="status" aria-label="Loading explanation">
                            <span /><span /><span />
                          </div>
                        ) : explanation === 'failed' ? (
                          <p className="bt-recap-fail">
                            Could not load the explanation right now.{' '}
                            <button type="button" onClick={() => loadExplanation(id, true)}>Try again</button>
                          </p>
                        ) : (
                          <ExplanationSteps text={explanation} />
                        )}
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        </section>
      </div>
    );
  }

  /* ── Playing ── */
  const pct = (timeLeft / SECONDS) * 100;
  const roundResult = revealed ? results[index] : undefined;
  return (
    <div className="bt bt-playing">
      <div className="bt-arena" data-mode="play" aria-live="polite">
        <div className="bt-fighter">
          <span className="bt-avatar bt-avatar-you">{initials(you)}</span>
          <div className="bt-fighter-score">
            <small>{you}</small>
            <strong>{myTotal}</strong>
            <span className="bt-dots" aria-hidden="true">
              {Array.from({ length: rounds.length }, (_, i) => (
                <i key={i} data-state={i < results.length ? (results[i].myCorrect ? 'ok' : 'no') : i === index ? 'now' : undefined} />
              ))}
            </span>
          </div>
        </div>
        <div className="bt-arena-mid">
          <div
            className="bt-clock"
            data-low={(!revealed && timeLeft <= 5) || undefined}
            data-result={roundResult ? (roundResult.myCorrect ? 'ok' : 'no') : undefined}
            style={{ '--pct': revealed ? 100 : pct } as CSSProperties}
            aria-label={roundResult ? (roundResult.myCorrect ? 'Right answer' : 'Not right') : `${Math.ceil(timeLeft)} seconds left`}
          >
            <span>{roundResult ? (roundResult.myCorrect ? <Check size={24} strokeWidth={3} /> : <X size={24} strokeWidth={3} />) : Math.ceil(timeLeft)}</span>
          </div>
          <small className="bt-round">Round {index + 1} of {rounds.length}</small>
        </div>
        <div className="bt-fighter">
          <span className="bt-avatar bt-avatar-bot" aria-hidden="true">🤖</span>
          <div className="bt-fighter-score">
            <small>ParikshaBot</small>
            <strong>{botTotal}</strong>
            <span className="bt-dots" aria-hidden="true">
              {Array.from({ length: rounds.length }, (_, i) => (
                <i key={i} data-state={i < results.length ? (results[i].botCorrect ? 'ok' : 'no') : i === index ? 'now' : undefined} />
              ))}
            </span>
          </div>
        </div>
      </div>

      <section className="bt-card bt-question" key={round?.question.id}>
        <div className="bt-q-meta">
          <span>Question {index + 1} of {rounds.length}</span>
          <span>{round?.question.subject}{round?.question.year ? ` · ${round.question.year}` : ''}</span>
        </div>
        <p className="bt-q-text">{round?.question.text}</p>
        <div className="bt-options">
          {LETTERS.map(letter => {
            const isRight = revealed && round?.answers.includes(letter);
            const isMineWrong = revealed && myPick === letter && !round?.answers.includes(letter);
            const state = isRight ? 'right' : isMineWrong ? 'wrong' : myPick === letter ? 'picked' : revealed ? 'dim' : 'idle';
            return (
              <button type="button" key={letter} className="bt-option" data-state={state} onClick={() => pick(letter)} disabled={Boolean(myPick) || revealed}>
                <span className="bt-option-letter">{letter}</span>
                <span className="bt-option-text">{round?.question.options[letter]}</span>
                {revealed && round?.botPick === letter && round.botAt <= SECONDS && <span className="bt-option-bot" title="ParikshaBot's answer">🤖</span>}
              </button>
            );
          })}
        </div>
        <div className="bt-status">
          {roundResult ? (
            <span className="bt-points" data-ok={roundResult.myCorrect || undefined}>
              {roundResult.myCorrect ? `+${roundResult.myPoints} points` : myPick ? 'Not this time' : 'Time’s up'}
            </span>
          ) : myPick ? (
            <span>Locked in. {botAnswered ? '' : 'Waiting for ParikshaBot…'}</span>
          ) : (
            <span>Pick your answer</span>
          )}
          {botAnswered && !revealed && <span className="bt-bot-done">🤖 ParikshaBot answered</span>}
        </div>
      </section>
    </div>
  );
}
