import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { ArrowLeft, Pause, Play, Square, Users } from 'lucide-react';
import { type View } from '../types';
import { Chiluka } from '../components/mascot/Chiluka';
import { Confetti } from '../components/ui/Confetti';
import { phCapture } from '../lib/posthog';
import { addFocusMinutes, focusWeek, formatMinutes, readFocusRun, saveFocusRun, type FocusRun } from '../lib/studyHall';
import '../styles/play/study-hall.css';

/* Study Hall: a calm focus timer. Finished minutes are saved on this device and
   shown as today's and this week's focus time. A live room with other aspirants
   comes later and is described as "coming soon". */

const LENGTHS = [
  { minutes: 25, label: '25 min', hint: 'Quick session' },
  { minutes: 50, label: '50 min', hint: 'Deep focus' },
  { minutes: 90, label: '90 min', hint: 'Exam length' },
];

const TIPS = [
  'Put your phone face down and keep only your notes open.',
  'Pick one topic before you start, and stick to it.',
  'When the timer ends, take a 5–10 minute break away from screens.',
];

function remainingOf(run: FocusRun | null, now: number) {
  if (!run) return 0;
  return run.endsAt === null ? run.remainingMs : Math.max(0, run.endsAt - now);
}

export function StudyHallView({ userId, setView }: { userId: string; setView: (view: View) => void }) {
  const [run, setRun] = useState<FocusRun | null>(() => readFocusRun(userId));
  const [length, setLength] = useState(() => readFocusRun(userId)?.minutes ?? 25);
  const [now, setNow] = useState(() => Date.now());
  const [justFinished, setJustFinished] = useState<number | null>(null);
  const [weekVersion, setWeekVersion] = useState(0);

  const running = Boolean(run && run.endsAt !== null);
  const remaining = remainingOf(run, now);

  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, [running]);

  // The timer reached zero (also if it ended while the student was on another page).
  useEffect(() => {
    if (!run || run.endsAt === null || remaining > 0) return;
    addFocusMinutes(userId, run.minutes);
    saveFocusRun(userId, null);
    setRun(null);
    setJustFinished(run.minutes);
    setWeekVersion(v => v + 1);
    phCapture('study_hall_finished', { minutes: run.minutes });
  }, [run, remaining, userId]);

  const update = (next: FocusRun | null) => {
    saveFocusRun(userId, next);
    setRun(next);
    setNow(Date.now());
  };

  const startTimer = () => {
    setJustFinished(null);
    update({ minutes: length, endsAt: Date.now() + length * 60_000, remainingMs: length * 60_000 });
    phCapture('study_hall_started', { minutes: length });
  };
  const pause = () => run && update({ ...run, endsAt: null, remainingMs: remainingOf(run, Date.now()) });
  const resume = () => run && update({ ...run, endsAt: Date.now() + run.remainingMs });
  const stop = () => {
    if (!run) return;
    const done = Math.floor((run.minutes * 60_000 - remainingOf(run, Date.now())) / 60_000);
    addFocusMinutes(userId, done);
    update(null);
    setWeekVersion(v => v + 1);
  };

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const week = useMemo(() => focusWeek(userId), [userId, weekVersion]);
  const today = week[6]?.minutes ?? 0;
  const weekTotal = week.reduce((sum, day) => sum + day.minutes, 0);
  const maxDay = Math.max(30, ...week.map(day => day.minutes));

  const totalMs = (run?.minutes ?? length) * 60_000;
  const shownMs = run ? remaining : length * 60_000;
  const mm = String(Math.floor(shownMs / 60_000)).padStart(2, '0');
  const ss = String(Math.floor((shownMs % 60_000) / 1000)).padStart(2, '0');
  const pct = run ? (remaining / totalMs) * 100 : 100;
  const mood = justFinished ? 'cheer' : running ? 'think' : 'idle';
  const tip = TIPS[new Date().getDate() % TIPS.length];

  return (
    <div className="sh">
      {justFinished && <Confetti />}
      <div className="sh-top">
        <button type="button" className="sh-back" onClick={() => setView('home')} aria-label="Back to home"><ArrowLeft size={18} /></button>
        <h1>Study Hall</h1>
        <span className="sh-today-chip">Today: {formatMinutes(today)}</span>
      </div>

      <div className="sh-grid">
        <section className="sh-card sh-timer ph-rise" data-running={running || undefined} style={{ '--i': 0 } as CSSProperties} aria-label="Focus timer">
          <div className="sh-ring" style={{ '--pct': pct } as CSSProperties}>
            <div className="sh-ring-inner">
              <Chiluka mood={mood} size={84} />
              <strong className="sh-time" aria-live="off">{mm}:{ss}</strong>
              <small>{justFinished ? `${justFinished} minutes done 🎉` : running ? 'Focusing…' : run ? 'Paused' : 'Ready when you are'}</small>
            </div>
          </div>

          {!run && (
            <div className="sh-lengths" role="radiogroup" aria-label="Session length">
              {LENGTHS.map(item => (
                <button type="button" key={item.minutes} role="radio" aria-checked={length === item.minutes} data-active={length === item.minutes || undefined} onClick={() => setLength(item.minutes)}>
                  <strong>{item.label}</strong>
                  <small>{item.hint}</small>
                </button>
              ))}
            </div>
          )}

          <div className="sh-controls">
            {!run && <button type="button" className="sh-btn sh-btn-big" onClick={startTimer}><Play size={17} fill="currentColor" /> Start focus</button>}
            {run && running && <button type="button" className="sh-btn" onClick={pause}><Pause size={16} /> Pause</button>}
            {run && !running && <button type="button" className="sh-btn" onClick={resume}><Play size={16} fill="currentColor" /> Resume</button>}
            {run && <button type="button" className="sh-btn sh-btn-ghost" onClick={stop}><Square size={14} /> End session</button>}
          </div>
          <p className="sh-tip">💡 {tip}</p>
        </section>

        <div className="sh-side">
          <section className="sh-card ph-rise" style={{ '--i': 1 } as CSSProperties} aria-labelledby="sh-week-title">
            <div className="sh-card-head">
              <h2 id="sh-week-title">Your focus this week</h2>
              <strong>{formatMinutes(weekTotal)}</strong>
            </div>
            <div className="sh-bars">
              {week.map((day, i) => (
                <div key={day.key} className="sh-bar" data-today={day.isToday || undefined} title={`${day.minutes} minutes`}>
                  <span className="sh-bar-track"><span style={{ '--h': `${day.minutes ? Math.max(8, (day.minutes / maxDay) * 100) : 0}%`, '--n': i } as CSSProperties} /></span>
                  <small>{day.isToday ? 'Today' : day.label}</small>
                </div>
              ))}
            </div>
          </section>

          <section className="sh-soon ph-rise" style={{ '--i': 2 } as CSSProperties}>
            <span className="sh-soon-icon" aria-hidden="true"><Users size={18} /></span>
            <div>
              <strong>Study with others · coming soon</strong>
              <p>A live room where you can see other aspirants studying at the same time, like a library.</p>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
