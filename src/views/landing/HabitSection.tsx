import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { motion, useInView, useReducedMotion } from 'motion/react';
import { Bot, Flame, Medal, Swords, Timer, Trophy } from 'lucide-react';
import { Chiluka } from '../../components/mascot/Chiluka';
import { useCountUp } from './landingHooks';

/* "Make it a daily habit": Battle, Daily 10, Badges, Leaderboard and Study Hall.
   Each card animates once it scrolls into view. Example data; the section says so. */

const rise = (i: number) => ({ '--i': i } as CSSProperties);

export function HabitSection() {
  return (
    <section className="ln-section ln-section-alt ln-habit-wrap" id="play" aria-labelledby="ln-habit-title">
      <div className="ln-inner">
        <div className="ln-head">
          <span className="ln-kicker">Stay consistent</span>
          <h2 id="ln-habit-title">Make practice a daily habit</h2>
          <p>Short games, streaks and badges keep you coming back, so a little practice every day adds up before exam day.</p>
        </div>
        <div className="ln-habit">
          <BattleCard />
          <DailyCard />
          <LeaderboardCard />
          <BadgesCard />
          <FocusCard />
        </div>
        <p className="ln-caption">Pictures use example data.</p>
      </div>
    </section>
  );
}

function useCardInView() {
  const ref = useRef<HTMLElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.35 });
  const reduce = useReducedMotion() ?? false;
  return { ref, on: inView || reduce, reduce };
}

/* ── Battle ─────────────────────────────────────────────────── */

const ROUNDS: ('you' | 'bot' | 'both')[] = ['you', 'both', 'you', 'bot', 'you', 'both', 'you'];

function BattleCard() {
  const { ref, on, reduce } = useCardInView();
  const you = useCountUp(640, on, 1800, reduce);
  const bot = useCountUp(520, on, 1800, reduce);
  return (
    <article ref={ref} className="ln-hcard ln-hcard-battle ln-reveal" data-tone="violet" data-in={on || undefined} style={rise(0)}>
      <div className="ln-hcard-copy">
        <span className="ln-tile-label"><Swords size={13} /> Battle</span>
        <h3>Duel ParikshaBot in 7 questions</h3>
        <p>Real exam questions, 15 seconds each. The faster you answer correctly, the more points you score. ParikshaBot is our practice bot, not a real player.</p>
      </div>
      <div className="ln-vs" aria-hidden="true">
        <div className="ln-vs-side">
          <span className="ln-vs-avatar ln-vs-you">You</span>
          <b>{you}</b>
          <i className="ln-vs-bar"><em style={{ '--h': '100%' } as CSSProperties} /></i>
        </div>
        <div className="ln-vs-mid">
          <span className="ln-vs-badge">VS</span>
          <ol className="ln-vs-rounds">
            {ROUNDS.map((r, i) => <li key={i} data-win={r} style={{ '--n': i } as CSSProperties} />)}
          </ol>
          {on && <span className="ln-vs-result">You win!</span>}
        </div>
        <div className="ln-vs-side">
          <span className="ln-vs-avatar ln-vs-bot"><Bot size={20} /></span>
          <b>{bot}</b>
          <i className="ln-vs-bar ln-vs-bar-bot"><em style={{ '--h': '81%' } as CSSProperties} /></i>
        </div>
      </div>
    </article>
  );
}

/* ── Daily 10 ───────────────────────────────────────────────── */

function DailyCard() {
  const { ref, on, reduce } = useCardInView();
  const streak = useCountUp(7, on, 1400, reduce);
  const done = useCountUp(10, on, 1600, reduce);
  const circ = 2 * Math.PI * 40;
  const days = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
  return (
    <article ref={ref} className="ln-hcard ln-hcard-daily ln-reveal" data-tone="amber" data-in={on || undefined} style={rise(1)}>
      <span className="ln-tile-label"><Flame size={13} /> Daily 10</span>
      <h3>Ten questions a day</h3>
      <p>A short set every day keeps your streak alive.</p>
      <div className="ln-daily" aria-hidden="true">
        <div className="ln-daily-ring">
          <svg viewBox="0 0 100 100" width="104" height="104">
            <circle cx="50" cy="50" r="40" className="ln-daily-track" />
            <circle cx="50" cy="50" r="40" className="ln-daily-fill" style={{ strokeDasharray: circ, strokeDashoffset: circ * (1 - done / 10) }} />
          </svg>
          <span><b>{done}/10</b><small>today</small></span>
        </div>
        <div className="ln-daily-streak">
          <span className="ln-daily-flame"><Flame size={22} /></span>
          <b>{streak}-day</b><small>streak</small>
        </div>
      </div>
      <ol className="ln-daily-week" aria-hidden="true">
        {days.map((d, i) => <li key={i} data-on={i < 7 || undefined} style={{ '--n': i } as CSSProperties}><i />{d}</li>)}
      </ol>
    </article>
  );
}

/* ── Leaderboard ────────────────────────────────────────────── */

// Example names: the section is captioned "Pictures use example data".
const OTHERS = [
  { id: 'a', name: 'Sravani', pts: 1320, hue: 172 },
  { id: 'b', name: 'Karthik', pts: 1245, hue: 262 },
  { id: 'c', name: 'Lavanya', pts: 1180, hue: 32 },
  { id: 'd', name: 'Mahesh', pts: 1090, hue: 200 },
  { id: 'e', name: 'Divya', pts: 1015, hue: 340 },
];

function LeaderboardCard() {
  const { ref, on, reduce } = useCardInView();
  const [youPts, setYouPts] = useState(reduce ? 1210 : 960);
  useEffect(() => {
    if (!on || reduce) return;
    const t = window.setTimeout(() => setYouPts(1210), 900);
    return () => window.clearTimeout(t);
  }, [on, reduce]);
  const rows = [...OTHERS.map(o => ({ ...o, you: false })), { id: 'you', name: 'You', pts: youPts, hue: 0, you: true }]
    .sort((x, y) => y.pts - x.pts)
    .slice(0, 5);
  return (
    <article ref={ref} className="ln-hcard ln-hcard-board ln-reveal" data-tone="teal" data-in={on || undefined} style={rise(2)}>
      <span className="ln-tile-label"><Trophy size={13} /> Leaderboard</span>
      <h3>Climb the weekly ranks</h3>
      <p>+10 points for a right answer, +2 for any other try.</p>
      <ol className="ln-board" aria-hidden="true">
        {rows.map((r, i) => (
          <motion.li key={r.id} layout={!reduce} transition={{ type: 'spring', stiffness: 260, damping: 26 }} data-you={r.you || undefined}>
            <span className="ln-board-rank">{i + 1}</span>
            {r.you
              ? <span className="ln-board-avatar ln-board-me">You</span>
              : <span className="ln-board-avatar ln-board-initial" style={{ '--h': r.hue } as CSSProperties}>{r.name[0]}</span>}
            <b className="ln-board-name">{r.name}</b>
            <span className="ln-board-pts">{r.pts.toLocaleString('en-IN')}</span>
          </motion.li>
        ))}
      </ol>
    </article>
  );
}

/* ── Badges ─────────────────────────────────────────────────── */

const BADGES = [
  { icon: '🎯', name: 'First Steps', done: true },
  { icon: '🔥', name: 'Week Warrior', done: true },
  { icon: '🏹', name: 'Sharp Shooter', done: true },
  { icon: '💯', name: 'Century', done: false, progress: 62 },
];

function BadgesCard() {
  const { ref, on } = useCardInView();
  return (
    <article ref={ref} className="ln-hcard ln-hcard-badges ln-reveal" data-tone="sky" data-in={on || undefined} style={rise(3)}>
      <span className="ln-tile-label"><Medal size={13} /> Badges</span>
      <h3>Unlock 12 badges</h3>
      <p>For practice, streaks, accuracy and levels.</p>
      <ul className="ln-badges" aria-hidden="true">
        {BADGES.map((b, i) => (
          <li key={b.name} data-done={b.done || undefined} style={{ '--n': i } as CSSProperties}>
            <span className="ln-badge-medal">{b.icon}</span>
            <b>{b.name}</b>
            {b.done ? <small>Unlocked</small> : (
              <small className="ln-badge-progress"><i><em style={{ width: `${b.progress}%` }} /></i>{b.progress}/100</small>
            )}
          </li>
        ))}
      </ul>
    </article>
  );
}

/* ── Study Hall ─────────────────────────────────────────────── */

function FocusCard() {
  const { ref, on, reduce } = useCardInView();
  const [left, setLeft] = useState(25 * 60 - 1);
  useEffect(() => {
    if (!on || reduce) return;
    const t = window.setInterval(() => setLeft(s => (s <= 0 ? 25 * 60 : s - 1)), 1000);
    return () => window.clearInterval(t);
  }, [on, reduce]);
  const mm = String(Math.floor(left / 60)).padStart(2, '0');
  const ss = String(left % 60).padStart(2, '0');
  return (
    <article ref={ref} className="ln-hcard ln-hcard-focus ln-reveal" data-tone="green" data-in={on || undefined} style={rise(4)}>
      <div className="ln-hcard-copy">
        <span className="ln-tile-label"><Timer size={13} /> Study Hall</span>
        <h3>A focus timer for deep study</h3>
        <p>Pick 25, 50 or 90 minutes, put the phone down and study. Your focus minutes add up through the week.</p>
        <div className="ln-focus-modes" aria-hidden="true"><span data-on>25 min</span><span>50 min</span><span>90 min</span></div>
      </div>
      <div className="ln-focus" aria-hidden="true">
        <div className="ln-focus-ring">
          <span className="ln-focus-time"><b>{mm}:{ss}</b><small>Focus</small></span>
        </div>
        <Chiluka mood="idle" size={64} className="ln-focus-bird" />
      </div>
    </article>
  );
}
