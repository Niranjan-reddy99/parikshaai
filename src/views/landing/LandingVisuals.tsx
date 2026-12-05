import type { CSSProperties } from 'react';
import { Check, Flame, Lightbulb, Timer } from 'lucide-react';
import { Chiluka } from '../../components/mascot/Chiluka';

/* Small product illustrations for the landing page. They use example data and
   the page says so under the hero; none of it claims to be a real user's result. */

const OPTIONS = ['1 only', '2 only', 'Both 1 and 2', 'Neither 1 nor 2'];

export function HeroStage() {
  return (
    <div className="ln-stage" aria-hidden="true">
      <div className="ln-qcard">
        <div className="ln-qcard-head">
          <span className="ln-qno">Q14</span>
          <span className="ln-tag">Modern History</span>
          <span className="ln-tag ln-tag-level">Medium</span>
        </div>
        <p className="ln-qtext">Consider the following statements about the Regulating Act, 1773:</p>
        <ol className="ln-statements">
          <li>It made the Governor of Bengal the Governor-General of Bengal.</li>
          <li>It set up a Supreme Court at Calcutta.</li>
        </ol>
        <p className="ln-qtext ln-qstem">Which of the statements given above is/are correct?</p>
        <ul className="ln-opts">
          {OPTIONS.map((option, index) => (
            <li key={option} data-correct={index === 2 || undefined}>
              <b>{'ABCD'[index]}</b>
              <span>{option}</span>
              {index === 2 && <Check size={16} className="ln-opt-tick" />}
            </li>
          ))}
        </ul>
        <div className="ln-feedback"><Check size={15} /> Correct! Both statements are right.</div>
      </div>

      <div className="ln-float ln-float-score">
        <ScoreGauge value={633} />
        <span><b>Pariksha Score</b><small>On track</small></span>
      </div>
      <div className="ln-float ln-float-streak"><Flame size={16} /> 4-day streak</div>
      <div className="ln-float ln-float-expl">
        <span className="ln-float-icon"><Lightbulb size={15} /></span>
        <span><b>Why this is right</b><small>The Act made Warren Hastings the first Governor-General of Bengal and set up a Supreme Court in 1774.</small></span>
      </div>
      <Chiluka mood="wave" size={92} className="ln-hero-mascot" />
    </div>
  );
}

export function ScoreGauge({ value, size = 64 }: { value: number; size?: number }) {
  const arc = Math.PI * 40;
  const share = (value - 300) / 600;
  return (
    <span className="ln-gauge" style={{ width: size }}>
      <svg viewBox="0 0 100 58" width={size}>
        <path d="M10 50 A40 40 0 0 1 90 50" className="ln-gauge-track" />
        <path d="M10 50 A40 40 0 0 1 90 50" className="ln-gauge-fill" style={{ strokeDasharray: arc, strokeDashoffset: arc * (1 - share) } as CSSProperties} />
      </svg>
      <b>{value}</b>
    </span>
  );
}

/* Tiny pictures inside the "How it works" steps and feature tiles. */

export function MiniExamChips({ labels }: { labels: string[] }) {
  return (
    <div className="ln-mini ln-mini-chips" aria-hidden="true">
      {labels.map((label, i) => <span key={label} data-on={i === 1 || undefined}>{label}</span>)}
    </div>
  );
}

export function MiniOptions() {
  return (
    <div className="ln-mini ln-mini-opts" aria-hidden="true">
      <span><b>A</b>Article 14</span>
      <span data-state="ok"><b>B</b>Article 21 <Check size={13} /></span>
      <span><b>C</b>Article 32</span>
    </div>
  );
}

export function MiniBars({ rows }: { rows: [string, number, string][] }) {
  return (
    <div className="ln-mini ln-mini-bars" aria-hidden="true">
      {rows.map(([label, value, color], i) => (
        <div key={label}>
          <span>{label}<b>{value}%</b></span>
          <i><em style={{ width: `${value}%`, background: color, '--n': i } as CSSProperties} /></i>
        </div>
      ))}
    </div>
  );
}

export function MiniTimer() {
  return (
    <div className="ln-mini ln-mini-timer" aria-hidden="true">
      <span className="ln-mini-clock"><Timer size={15} /> 1:42:10</span>
      <span className="ln-mini-dots">
        {Array.from({ length: 15 }, (_, i) => <i key={i} data-state={i < 6 ? 'done' : i === 6 ? 'now' : i === 9 ? 'mark' : undefined} />)}
      </span>
    </div>
  );
}

export function MiniSteps() {
  return (
    <ol className="ln-mini ln-mini-steps" aria-hidden="true">
      <li data-tone="sky"><b>Key idea</b>Fundamental Rights are in Part III (Articles 12–35).</li>
      <li data-tone="green"><b>Why this is right</b>Article 21 protects life and personal liberty.</li>
      <li data-tone="amber"><b>Why the others are wrong</b>Article 14 is equality before law; Article 32 is the right to go to the Supreme Court.</li>
    </ol>
  );
}

export function MiniTags() {
  return (
    <div className="ln-mini ln-mini-tags" aria-hidden="true">
      <span data-tone="teal">statement-based</span>
      <span data-tone="amber">trap: “always”</span>
      <span data-tone="sky">skill: elimination</span>
    </div>
  );
}

export function MiniWeek() {
  const days = [40, 0, 70, 35, 90, 55, 80];
  return (
    <div className="ln-mini ln-mini-week" aria-hidden="true">
      {days.map((h, i) => <i key={i} data-today={i === 6 || undefined} style={{ '--h': `${Math.max(h, 6)}%`, '--n': i } as CSSProperties} />)}
    </div>
  );
}
