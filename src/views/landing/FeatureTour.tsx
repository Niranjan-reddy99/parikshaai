import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { AnimatePresence, motion, useInView, useReducedMotion } from 'motion/react';
import {
  BarChart3, Bookmark, BookOpenCheck, Check, Gauge, MessageCircle, Search, Sparkles, Timer,
} from 'lucide-react';
import { ScoreGauge } from './LandingVisuals';
import { useCountUp } from './landingHooks';

/* "One app for your whole preparation": a guided tour. Each tab shows an animated
   screen with example data, and the tour moves on by itself until the visitor
   picks a tab. */

interface Stop {
  id: string;
  icon: ReactNode;
  label: string;
  title: string;
  text: string;
  points: string[];
  tone: string;
  premium?: boolean;
  screen: () => ReactNode;
}

const STOPS: Stop[] = [
  {
    id: 'practice',
    icon: <BookOpenCheck size={18} />,
    label: 'Practice',
    title: 'Every answer explained, step by step',
    text: 'Answer real questions at your own pace. After each one you see the key idea, why the answer is right and why the others are wrong.',
    points: ['Questions from official previous-year papers', 'Explanations in three short steps', 'Pattern tags show the examiner’s trap'],
    tone: 'teal',
    screen: () => <PracticeScreen />,
  },
  {
    id: 'exam',
    icon: <Timer size={18} />,
    label: 'Exam mode',
    title: 'Sit the full paper, timed like the real day',
    text: 'A countdown, a question map and mark-for-review, so the real exam feels familiar.',
    points: ['Full papers with the real time limit', 'Jump to any question from the map', 'Mark questions to come back to'],
    tone: 'violet',
    screen: () => <ExamScreen />,
  },
  {
    id: 'results',
    icon: <BarChart3 size={18} />,
    label: 'Results',
    title: 'See exactly where your marks went',
    text: 'Right, wrong and skipped for every subject, then a review of every question with its explanation.',
    points: ['Score and accuracy straight after the test', 'Subject-by-subject breakdown', 'Review only the ones you got wrong'],
    tone: 'green',
    screen: () => <ResultsScreen />,
  },
  {
    id: 'score',
    icon: <Gauge size={18} />,
    label: 'Pariksha Score',
    title: 'One number for how ready you are',
    text: 'From 300 to 900, built from your accuracy, the subjects you cover, how often you practise and how much. It is not a prediction of your result.',
    points: ['Updates as you practise', 'Shows what pulls it down', 'A clear next step to raise it'],
    tone: 'sky',
    screen: () => <ScoreScreen />,
  },
  {
    id: 'bank',
    icon: <Search size={18} />,
    label: 'Question Bank',
    title: 'Find any question in seconds',
    text: 'Search a paper’s questions by word, subject and topic, and save the ones you want to revise later.',
    points: ['Filter by subject and topic', 'Save questions to revise later', 'Practise one topic at a time in a feed'],
    tone: 'amber',
    screen: () => <BankScreen />,
  },
  {
    id: 'ai',
    icon: <MessageCircle size={18} />,
    label: 'Ask Pariksha AI',
    title: 'Stuck? Ask a follow-up question',
    text: 'Ask Pariksha AI to explain a topic in simpler words, give an example or compare two ideas.',
    points: ['Simple answers in plain English', 'Ask about any question you practise', 'Part of Premium'],
    tone: 'coral',
    premium: true,
    screen: () => <AiScreen />,
  },
];

const STOP_MS = 7000;

export function FeatureTour() {
  const reduce = useReducedMotion() ?? false;
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { amount: 0.35 });
  const [active, setActive] = useState(0);
  const [hold, setHold] = useState(false);
  const [userPicked, setUserPicked] = useState(false);
  const stop = STOPS[active];
  const playing = !reduce && inView && !hold && !userPicked;

  const pick = (i: number) => {
    setActive(i);
    setUserPicked(true);
  };

  return (
    <section className="ln-section" id="features" aria-labelledby="ln-tour-title">
      <div className="ln-inner">
        <div className="ln-head">
          <span className="ln-kicker">Features</span>
          <h2 id="ln-tour-title">One app for your whole preparation</h2>
          <p>From your first question to exam day. Here is what you get, for every commission we cover.</p>
        </div>

        <div
          className="ln-tour"
          ref={ref}
          data-playing={playing || undefined}
          onMouseEnter={() => setHold(true)}
          onMouseLeave={() => setHold(false)}
          onFocus={() => setHold(true)}
          onBlur={() => setHold(false)}
        >
          <div className="ln-tour-tabs" role="tablist" aria-label="Features">
            {STOPS.map((s, i) => (
              <button
                key={s.id}
                type="button"
                role="tab"
                id={`ln-tour-tab-${s.id}`}
                aria-selected={i === active}
                aria-controls="ln-tour-panel"
                className="ln-tour-tab"
                data-tone={s.tone}
                data-on={i === active || undefined}
                onClick={() => pick(i)}
              >
                <span className="ln-tour-icon">{s.icon}</span>
                <span className="ln-tour-tab-text">
                  <b>{s.label}{s.premium && <em>Premium</em>}</b>
                  <small>{s.title}</small>
                </span>
                {i === active && !userPicked && !reduce && (
                  <i
                    key={active}
                    className="ln-tour-progress"
                    style={{ '--ms': `${STOP_MS}ms` } as CSSProperties}
                    onAnimationEnd={() => setActive(a => (a + 1) % STOPS.length)}
                  />
                )}
              </button>
            ))}
          </div>

          <div className="ln-tour-stage" id="ln-tour-panel" role="tabpanel" aria-labelledby={`ln-tour-tab-${stop.id}`} data-tone={stop.tone}>
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={stop.id}
                className="ln-tour-slide"
                initial={reduce ? false : { opacity: 0, y: 18 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -12 }}
                transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
              >
                <div className="ln-tour-copy">
                  <span className="ln-tour-label">{stop.icon} {stop.label}{stop.premium && <em>Premium</em>}</span>
                  <h3>{stop.title}</h3>
                  <p>{stop.text}</p>
                  <ul className="ln-ticks">
                    {stop.points.map(p => <li key={p}><Check size={16} /> {p}</li>)}
                  </ul>
                </div>
                <div className="ln-screen" aria-hidden="true">
                  <div className="ln-screen-bar"><span className="ln-live-dots"><i /><i /><i /></span><span>parikshagpt.in</span></div>
                  <div className="ln-screen-body">{stop.screen()}</div>
                </div>
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
        <p className="ln-caption">Screens shown with example data.</p>
      </div>
    </section>
  );
}

/* ── Screens ───────────────────────────────────────────────── */

function PracticeScreen() {
  return (
    <div className="ln-scr ln-scr-practice">
      <div className="ln-qcard-head"><span className="ln-qno">Q7</span><span className="ln-tag">Polity</span><span className="ln-scr-pill">statement-based</span></div>
      <p className="ln-qtext">Which Article of the Constitution protects the right to life and personal liberty?</p>
      <ul className="ln-opts ln-scr-opts">
        {['Article 14', 'Article 19', 'Article 21', 'Article 32'].map((o, i) => (
          <li key={o} data-correct={i === 2 || undefined}><b>{'ABCD'[i]}</b><span>{o}</span>{i === 2 && <Check size={15} className="ln-opt-tick" />}</li>
        ))}
      </ul>
      <ol className="ln-mini-steps ln-scr-steps">
        <li data-tone="sky" style={{ '--n': 0 } as CSSProperties}><b>Key idea</b>Fundamental Rights are in Part III (Articles 12–35).</li>
        <li data-tone="green" style={{ '--n': 1 } as CSSProperties}><b>Why this is right</b>Article 21 protects life and personal liberty.</li>
        <li data-tone="amber" style={{ '--n': 2 } as CSSProperties}><b>Why the others are wrong</b>14 is equality, 19 is six freedoms, 32 is the right to go to the Supreme Court.</li>
      </ol>
    </div>
  );
}

function ExamScreen() {
  const reduce = useReducedMotion() ?? false;
  const [secs, setSecs] = useState(1 * 3600 + 42 * 60 + 10);
  useEffect(() => {
    if (reduce) return;
    const t = window.setInterval(() => setSecs(s => Math.max(0, s - 1)), 1000);
    return () => window.clearInterval(t);
  }, [reduce]);
  const hh = Math.floor(secs / 3600);
  const mm = String(Math.floor((secs % 3600) / 60)).padStart(2, '0');
  const ss = String(secs % 60).padStart(2, '0');
  return (
    <div className="ln-scr ln-scr-exam">
      <div className="ln-scr-examtop">
        <span className="ln-scr-paper"><b>APPSC Group II · 2023</b><small>Prelims · 150 questions</small></span>
        <span className="ln-scr-clock"><Timer size={16} /> {hh}:{mm}:{ss}</span>
      </div>
      <div className="ln-scr-exambody">
        <div className="ln-scr-examq">
          <span className="ln-qno">Q 23</span>
          <p className="ln-scr-examtext">Romaka Siddhanta written by Varahamihira deals with:</p>
          <div className="ln-scr-examopts">
            {['Chemistry', 'Mathematics', 'Astronomy', 'Medicine'].map((o, i) => (
              <span key={o} data-on={i === 2 || undefined}><b>{'ABCD'[i]}</b>{o}</span>
            ))}
          </div>
          <div className="ln-scr-exambtns"><span className="ln-scr-mark">Mark for review</span><span className="ln-scr-next">Save &amp; next</span></div>
        </div>
        <div className="ln-scr-map">
          <b>Question map</b>
          <div className="ln-scr-grid">
            {Array.from({ length: 30 }, (_, i) => (
              <span key={i} style={{ '--n': i } as CSSProperties} data-state={i < 22 ? (i === 9 || i === 15 ? 'mark' : 'done') : i === 22 ? 'now' : undefined}>{i + 1}</span>
            ))}
          </div>
          <div className="ln-scr-legend"><span data-state="done">Answered</span><span data-state="mark">For review</span></div>
        </div>
      </div>
    </div>
  );
}

function ResultsScreen() {
  const reduce = useReducedMotion() ?? false;
  const pct = useCountUp(68, true, 1300, reduce);
  const circ = 2 * Math.PI * 42;
  return (
    <div className="ln-scr ln-scr-results">
      <div className="ln-scr-ring">
        <svg viewBox="0 0 100 100" width="132" height="132">
          <circle cx="50" cy="50" r="42" className="ln-scr-ring-track" />
          <circle cx="50" cy="50" r="42" className="ln-scr-ring-fill" style={{ strokeDasharray: circ, strokeDashoffset: circ * (1 - pct / 100) }} />
        </svg>
        <span><b>{pct}%</b><small>right</small></span>
      </div>
      <div className="ln-scr-counts">
        <span data-tone="green"><b>102</b>Right</span>
        <span data-tone="coral"><b>31</b>Wrong</span>
        <span data-tone="sky"><b>17</b>Skipped</span>
      </div>
      <div className="ln-mini-bars ln-scr-bars">
        {([['Polity', 82, '#22c55e'], ['Economy', 71, '#22c55e'], ['History', 58, '#f59e0b'], ['Geography', 41, '#f43f5e']] as const).map(([label, v, c], i) => (
          <div key={label}>
            <span>{label}<b>{v}%</b></span>
            <i><em style={{ width: `${v}%`, background: c, '--n': i } as CSSProperties} /></i>
          </div>
        ))}
      </div>
    </div>
  );
}

function ScoreScreen() {
  const reduce = useReducedMotion() ?? false;
  const score = useCountUp(633, true, 1400, reduce);
  const shown = Math.max(300, score);
  const parts: [string, number, string][] = [
    ['Accuracy', 72, 'Share of answers right'],
    ['Coverage', 57, '4 of 7 main subjects'],
    ['Consistency', 64, '9 of the last 14 days'],
    ['Practice', 41, '410 questions answered'],
  ];
  return (
    <div className="ln-scr ln-scr-score">
      <div className="ln-scr-gauge">
        <ScoreGauge value={shown} size={190} />
        <span className="ln-scr-band">On track</span>
        <small>300 – 900</small>
      </div>
      <div className="ln-scr-parts">
        {parts.map(([label, v, detail], i) => (
          <div key={label} style={{ '--n': i } as CSSProperties}>
            <span><b>{label}</b><small>{detail}</small></span>
            <i><em style={{ width: `${v}%` }} /></i>
          </div>
        ))}
        <p className="ln-scr-tip"><Sparkles size={14} /> Next step: practise Geography to raise your coverage.</p>
      </div>
    </div>
  );
}

function BankScreen() {
  const reduce = useReducedMotion() ?? false;
  const full = 'Article 21';
  const [typed, setTyped] = useState(reduce ? full.length : 0);
  useEffect(() => {
    if (reduce || typed >= full.length) return;
    const t = window.setTimeout(() => setTyped(n => n + 1), 110);
    return () => window.clearTimeout(t);
  }, [typed, reduce]);
  const rows = [
    { q: 'Which Article protects the right to life and personal liberty?', meta: 'Polity · Fundamental Rights', saved: true },
    { q: 'The right to privacy was held to be part of which Article?', meta: 'Polity · Fundamental Rights', saved: false },
    { q: 'Consider the following about Article 21A (right to education)…', meta: 'Polity · Fundamental Rights', saved: false },
  ];
  return (
    <div className="ln-scr ln-scr-bank">
      <div className="ln-scr-search"><Search size={16} /><span>{full.slice(0, typed)}<i className="ln-scr-caret" /></span></div>
      <div className="ln-scr-chips"><span data-on>Polity</span><span data-on>Fundamental Rights</span><span>History</span><span>Economy</span></div>
      <ul className="ln-scr-rows">
        {rows.map((r, i) => (
          <li key={r.q} style={{ '--n': i } as CSSProperties}>
            <span><b>{r.q}</b><small>{r.meta}</small></span>
            <span className="ln-scr-save" data-on={r.saved || undefined}><Bookmark size={15} /></span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function AiScreen() {
  return (
    <div className="ln-scr ln-scr-ai">
      <div className="ln-scr-msg ln-scr-me">Explain Article 21 in simple words, with an example.</div>
      <div className="ln-scr-reply">
        <div className="ln-scr-typing"><i /><i /><i /></div>
        <div className="ln-scr-msg ln-scr-bot">
        <b>Pariksha AI</b>
        Article 21 says the government cannot take away your life or personal freedom unless it follows a fair procedure set by law.
        <span>Example: the Supreme Court has held that the right to privacy is part of Article 21.</span>
        </div>
      </div>
      <div className="ln-scr-ask"><span>Ask a follow-up…</span><i><MessageCircle size={15} /></i></div>
    </div>
  );
}
