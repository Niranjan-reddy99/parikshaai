import { useState, type CSSProperties } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ArrowRight, Check, RotateCcw, X } from 'lucide-react';
import { Chiluka, type ChilukaMood } from '../../components/mascot/Chiluka';
import { getCommissionEmblemSrc } from '../../lib/displayMeta';
import { phCapture } from '../../lib/posthog';
import { COMMISSIONS } from './landingData';

/* Three sample questions a visitor can answer right on the landing page, with the
   same three-step explanation the app shows. Written in the style of real papers;
   the section says they are samples. */

interface TryQuestion {
  subject: string;
  text: string;
  statements?: string[];
  stem?: string;
  options: string[];
  answer: number;
  keyIdea: string;
  why: string;
  others: string;
}

const QUESTIONS: TryQuestion[] = [
  {
    subject: 'Modern India',
    text: 'Who was the first Governor-General of independent India?',
    options: ['Lord Mountbatten', 'C. Rajagopalachari', 'Dr Rajendra Prasad', 'Lord Wavell'],
    answer: 0,
    keyIdea: 'India became independent on 15 August 1947 as a dominion, so it still had a Governor-General.',
    why: 'Lord Mountbatten stayed on as the first Governor-General of independent India (1947–48).',
    others: 'C. Rajagopalachari was the first and last Indian Governor-General (1948–50). Dr Rajendra Prasad became the first President in 1950. Lord Wavell was Viceroy before Mountbatten.',
  },
  {
    subject: 'Telangana history',
    text: 'Consider the following statements:',
    statements: ['The Kakatiyas ruled from Orugallu (Warangal).', 'Rudrama Devi was a ruler of the Kakatiya dynasty.'],
    stem: 'Which of the statements given above is/are correct?',
    options: ['1 only', '2 only', 'Both 1 and 2', 'Neither 1 nor 2'],
    answer: 2,
    keyIdea: 'The Kakatiyas ruled much of today’s Telangana and Andhra Pradesh in the 12th to 14th centuries.',
    why: 'Their capital was Orugallu (Warangal), and Rudrama Devi was one of the dynasty’s best-known rulers.',
    others: 'Both statements are correct, so “1 only”, “2 only” and “Neither” are wrong.',
  },
  {
    subject: 'Arithmetic',
    text: 'A train 150 m long passes a pole in 15 seconds. What is its speed?',
    options: ['30 km/h', '36 km/h', '45 km/h', '54 km/h'],
    answer: 1,
    keyIdea: 'To pass a pole, a train only has to cover its own length.',
    why: 'Speed = 150 ÷ 15 = 10 m/s. To change m/s to km/h, multiply by 18/5: 10 × 18/5 = 36 km/h.',
    others: '54 km/h is 15 m/s, 45 km/h is 12.5 m/s and 30 km/h is about 8.3 m/s.',
  },
];

export function TryQuestions({ onLogin }: { onLogin: () => void }) {
  const reduce = useReducedMotion() ?? false;
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [results, setResults] = useState<boolean[]>([]);
  const done = results.length === QUESTIONS.length && picked === null;
  const q = QUESTIONS[Math.min(index, QUESTIONS.length - 1)];
  const answered = picked !== null;
  const isRight = answered && picked === q.answer;
  const correctCount = results.filter(Boolean).length;

  const choose = (i: number) => {
    if (answered) return;
    setPicked(i);
    setResults(prev => [...prev, i === q.answer]);
    phCapture('landing_try_answered', { question: index + 1, correct: i === q.answer });
  };
  const next = () => {
    setPicked(null);
    setIndex(i => i + 1);
  };
  const restart = () => {
    setIndex(0);
    setPicked(null);
    setResults([]);
  };

  let mood: ChilukaMood = 'think';
  let bubble = 'Take your time. Pick one answer.';
  if (done) {
    mood = correctCount >= 2 ? 'cheer' : 'wave';
    bubble = correctCount === QUESTIONS.length
      ? 'All three! You’re ready for a real paper.'
      : correctCount === 2 ? 'Great work! Ready for a full paper?' : 'Nice try! Real papers make it stick.';
  } else if (answered) {
    mood = isRight ? 'cheer' : 'sad';
    bubble = isRight ? 'Correct! +10 points' : 'Not quite. Read why below.';
  }

  return (
    <section className="ln-section ln-section-alt" id="try" aria-labelledby="ln-try-title">
      <div className="ln-inner">
        <div className="ln-head">
          <span className="ln-kicker">Try it now</span>
          <h2 id="ln-try-title">Answer three questions. No sign‑in needed.</h2>
          <p>See how practice feels: pick an answer and get the explanation straight away. These are sample questions in the style of real papers.</p>
        </div>

        <div className="ln-try">
          <aside className="ln-try-side" aria-live="polite">
            <div className="ln-try-bubble" key={bubble}>{bubble}</div>
            <Chiluka mood={mood} size={104} />
            <ol className="ln-try-dots" aria-label="Your answers">
              {QUESTIONS.map((_, i) => {
                const state = results[i] === undefined ? (i === index && !done ? 'now' : undefined) : results[i] ? 'right' : 'wrong';
                return <li key={i} data-state={state}><span className="ln-sr">Question {i + 1}: {state === 'right' ? 'correct' : state === 'wrong' ? 'wrong' : 'not answered'}</span></li>;
              })}
            </ol>
          </aside>

          <div className="ln-try-card">
            <AnimatePresence mode="wait" initial={false}>
              {done ? (
                <motion.div
                  key="done"
                  className="ln-try-done"
                  initial={reduce ? false : { opacity: 0, scale: 0.96 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.3 }}
                >
                  <span className="ln-try-score"><b>{correctCount}</b>/{QUESTIONS.length}</span>
                  <h3>{correctCount === QUESTIONS.length ? 'Perfect score!' : correctCount >= 2 ? 'Well done!' : 'Good start!'}</h3>
                  <p>Now try a full official paper from your exam, with an explanation for every answer. Your first paper for each commission is free.</p>
                  <div className="ln-try-exams" aria-hidden="true">
                    {COMMISSIONS.map(c => {
                      const src = getCommissionEmblemSrc(c.key);
                      return <span key={c.key} style={{ '--c': c.color } as CSSProperties}>{src ? <img src={src} alt="" loading="lazy" /> : null}{c.label}</span>;
                    })}
                  </div>
                  <div className="ln-try-actions">
                    <button type="button" className="ln-btn ln-btn-lg" onClick={onLogin}>Practise a full paper free <ArrowRight size={18} /></button>
                    <button type="button" className="ln-btn ln-btn-ghost ln-btn-lg" onClick={restart}><RotateCcw size={16} /> Try again</button>
                  </div>
                </motion.div>
              ) : (
                <motion.div
                  key={index}
                  initial={reduce ? false : { opacity: 0, x: 30 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -30 }}
                  transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                >
                  <div className="ln-qcard-head">
                    <span className="ln-qno">{index + 1} of {QUESTIONS.length}</span>
                    <span className="ln-tag">{q.subject}</span>
                  </div>
                  <p className="ln-try-q">{q.text}</p>
                  {q.statements && <ol className="ln-statements ln-try-statements">{q.statements.map(s => <li key={s}>{s}</li>)}</ol>}
                  {q.stem && <p className="ln-try-q ln-try-stem">{q.stem}</p>}
                  <div className="ln-try-opts" role="group" aria-label="Answer options">
                    {q.options.map((option, i) => {
                      let state: string | undefined;
                      if (answered) {
                        if (i === q.answer) state = 'right';
                        else if (i === picked) state = 'wrong';
                        else state = 'dim';
                      }
                      return (
                        <button
                          key={option}
                          type="button"
                          className="ln-try-opt"
                          data-state={state}
                          onClick={() => choose(i)}
                          disabled={answered}
                          aria-pressed={picked === i}
                        >
                          <b>{'ABCD'[i]}</b>
                          <span>{option}</span>
                          {state === 'right' && <Check size={17} className="ln-try-mark" />}
                          {state === 'wrong' && <X size={17} className="ln-try-mark" />}
                        </button>
                      );
                    })}
                  </div>

                  <AnimatePresence initial={false}>
                    {answered && (
                      <motion.div
                        className="ln-try-expl"
                        initial={reduce ? false : { opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                      >
                        <ol className="ln-mini-steps ln-try-steps">
                          <li data-tone="sky" style={{ '--n': 0 } as CSSProperties}><b>Key idea</b>{q.keyIdea}</li>
                          <li data-tone="green" style={{ '--n': 1 } as CSSProperties}><b>Why this is right</b>{q.why}</li>
                          <li data-tone="amber" style={{ '--n': 2 } as CSSProperties}><b>Why the others are wrong</b>{q.others}</li>
                        </ol>
                        <button type="button" className="ln-btn ln-try-next" onClick={next}>
                          {index + 1 < QUESTIONS.length ? <>Next question <ArrowRight size={17} /></> : <>See my score <ArrowRight size={17} /></>}
                        </button>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>
    </section>
  );
}
