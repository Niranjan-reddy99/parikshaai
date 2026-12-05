import type { CSSProperties } from 'react';
import { Check } from 'lucide-react';

/* Small product illustrations for the landing page. They use example data and
   the page says so; none of it claims to be a real user's result. */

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
