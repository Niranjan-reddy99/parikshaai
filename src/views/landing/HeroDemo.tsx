import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { AnimatePresence, motion, useInView, useReducedMotion } from 'motion/react';
import { Check, Flame, Lightbulb } from 'lucide-react';
import { Chiluka } from '../../components/mascot/Chiluka';
import { ScoreGauge } from './LandingVisuals';
import { usePageVisible, useTween } from './landingHooks';

/* The hero's product demo. It plays by itself: a question appears, an answer is
   picked, it turns green, the score moves and the explanation slides in, then the
   next question. Example data only; the page says so under it. */

interface DemoQuestion {
  tag: string;
  level: string;
  text: string;
  statements?: string[];
  stem?: string;
  options: string[];
  answer: number;
  why: string;
}

const DEMO: DemoQuestion[] = [
  {
    tag: 'Modern History',
    level: 'Medium',
    text: 'Consider the following statements about the Regulating Act, 1773:',
    statements: ['It made the Governor of Bengal the Governor-General of Bengal.', 'It set up a Supreme Court at Calcutta.'],
    stem: 'Which of the statements given above is/are correct?',
    options: ['1 only', '2 only', 'Both 1 and 2', 'Neither 1 nor 2'],
    answer: 2,
    why: 'Warren Hastings became the first Governor-General of Bengal, and a Supreme Court was set up at Calcutta in 1774.',
  },
  {
    tag: 'Polity',
    level: 'Easy',
    text: 'Which Article of the Constitution protects the right to life and personal liberty?',
    options: ['Article 14', 'Article 19', 'Article 21', 'Article 32'],
    answer: 2,
    why: 'Article 21: no person shall be deprived of life or personal liberty except by procedure established by law.',
  },
  {
    tag: 'Geography',
    level: 'Medium',
    text: 'The Tropic of Cancer does NOT pass through which of these states?',
    options: ['Gujarat', 'Odisha', 'Jharkhand', 'Tripura'],
    answer: 1,
    why: 'It crosses eight states, including Gujarat, Jharkhand and Tripura, but not Odisha.',
  },
];

/** read → pick → right → explain, then the next question. Milliseconds per phase. */
const PHASES = [1500, 800, 1100, 2900] as const;
const BASE_SCORE = 612;
const BURST = ['#22c55e', '#facc15', '#38bdf8', '#f472b6', '#a78bfa'];

export function HeroDemo() {
  const reduce = useReducedMotion() ?? false;
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { amount: 0.3 });
  const pageVisible = usePageVisible();
  const [index, setIndex] = useState(0);
  const [phase, setPhase] = useState(reduce ? 3 : 0);
  const [solved, setSolved] = useState(reduce ? 1 : 0);
  const running = !reduce && inView && pageVisible;

  useEffect(() => {
    if (!running) return;
    const timer = window.setTimeout(() => {
      if (phase < 3) {
        if (phase === 1) setSolved(n => n + 1);
        setPhase(p => p + 1);
      } else {
        setIndex(i => (i + 1) % DEMO.length);
        setPhase(0);
      }
    }, PHASES[phase]);
    return () => window.clearTimeout(timer);
  }, [running, phase]);

  const q = DEMO[index];
  const score = useTween(BASE_SCORE + Math.min(solved, 12) * 6, 800, reduce);
  const picked = phase >= 1;
  const right = phase >= 2;
  const mood = right ? 'cheer' : phase === 1 ? 'think' : 'idle';
  const letter = 'ABCD'[q.answer];
  const bubble = ['Read it carefully…', `I think it’s ${letter}!`, 'Correct! 🎉', 'Here’s why 👇'][phase];

  return (
    <div className="ln-stage ln-live" ref={ref} aria-hidden="true">
      <div className="ln-qcard ln-live-card">
        <div className="ln-live-bar">
          <span className="ln-live-dots"><i /><i /><i /></span>
          <span className="ln-live-title">Practice</span>
          <span className="ln-live-count">{index + 1} / {DEMO.length}</span>
        </div>
        {/* popLayout: the next question slides in while the last one slides out, so
            the card is never empty between questions. */}
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.div
            key={index}
            className="ln-live-q"
            initial={{ opacity: 0, x: 28 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -28 }}
            transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
          >
            <div className="ln-qcard-head">
              <span className="ln-qno">Q{14 + index}</span>
              <span className="ln-tag">{q.tag}</span>
              <span className="ln-tag ln-tag-level">{q.level}</span>
            </div>
            <p className="ln-qtext">{q.text}</p>
            {q.statements && (
              <ol className="ln-statements">{q.statements.map(s => <li key={s}>{s}</li>)}</ol>
            )}
            {q.stem && <p className="ln-qtext ln-qstem">{q.stem}</p>}
            <ul className="ln-opts ln-live-opts">
              {q.options.map((option, i) => {
                const state = i === q.answer ? (right ? 'right' : picked ? 'picked' : undefined) : undefined;
                return (
                  <li key={option} data-state={state}>
                    <b>{'ABCD'[i]}</b>
                    <span>{option}</span>
                    {state === 'right' && (
                      <motion.span className="ln-live-tick" initial={reduce ? false : { scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 500, damping: 18 }}>
                        <Check size={15} />
                      </motion.span>
                    )}
                    {state === 'right' && !reduce && phase === 2 && (
                      <>
                        <span className="ln-live-plus">+10</span>
                        <span className="ln-burst">{Array.from({ length: 10 }, (_, n) => <i key={n} style={{ '--a': `${n * 36}deg`, '--c': BURST[n % BURST.length] } as CSSProperties} />)}</span>
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
            <AnimatePresence initial={false}>
              {phase >= 3 && (
                <motion.div
                  className="ln-live-why"
                  initial={reduce ? false : { opacity: 0, height: 0, marginTop: 0 }}
                  animate={{ opacity: 1, height: 'auto', marginTop: 12 }}
                  exit={{ opacity: 0, height: 0, marginTop: 0 }}
                  transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                >
                  <span className="ln-float-icon"><Lightbulb size={15} /></span>
                  <span><b>Why this is right</b><small>{q.why}</small></span>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        </AnimatePresence>
      </div>

      <div className="ln-float ln-float-score">
        <ScoreGauge value={score} />
        <span><b>Pariksha Score</b><small>On track</small></span>
      </div>
      <div className="ln-float ln-float-streak"><Flame size={16} /> 4-day streak</div>
      <div className="ln-hero-mascot ln-live-mascot">
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={bubble}
            className="ln-live-bubble"
            initial={reduce ? false : { opacity: 0, scale: 0.7, y: 6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.85 }}
            transition={{ type: 'spring', stiffness: 500, damping: 26 }}
          >
            {bubble}
          </motion.span>
        </AnimatePresence>
        <Chiluka mood={mood} size={92} />
      </div>
    </div>
  );
}
