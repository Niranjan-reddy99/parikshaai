import { useState, type CSSProperties } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { SCORE_MAX, SCORE_MIN, type ParikshaScore } from '../../lib/parikshaScore';
import './score-card.css';

/* Pariksha Score card: a half-circle gauge with the score, its band, one tip,
   and (open on laptop, tap to open on phone) the four parts it is made of. */

const ARC = Math.PI * 80; // length of the half circle (radius 80)

export function ScoreCard({ result, onOpenProgress, compact = false, className = '', style }: {
  result: ParikshaScore;
  /** Omit to hide the "My progress" link (e.g. on the progress page itself). */
  onOpenProgress?: () => void;
  compact?: boolean;
  className?: string;
  style?: CSSProperties;
}) {
  const [open, setOpen] = useState(!compact);
  const share = (result.score - SCORE_MIN) / (SCORE_MAX - SCORE_MIN);

  return (
    <section className={`sc ${className}`} style={style} aria-labelledby="sc-title">
      <div className="sc-head">
        <h2 id="sc-title">Pariksha Score</h2>
        {onOpenProgress && (
          <button type="button" className="sc-link" onClick={onOpenProgress}>My progress <ChevronRight size={14} /></button>
        )}
      </div>

      <div className="sc-body">
        <div className="sc-gauge" role="img" aria-label={`Pariksha Score ${result.score} out of ${SCORE_MAX}: ${result.band}`}>
          <svg viewBox="0 0 200 112" width="100%" aria-hidden="true">
            <defs>
              <linearGradient id="sc-grad" x1="0" x2="1" y1="0" y2="0">
                <stop offset="0%" stopColor="#f59e0b" />
                <stop offset="50%" stopColor="#14b8a6" />
                <stop offset="100%" stopColor="#22c55e" />
              </linearGradient>
            </defs>
            <path d="M20 100 A80 80 0 0 1 180 100" className="sc-track" />
            <path d="M20 100 A80 80 0 0 1 180 100" className="sc-fill" style={{ '--len': ARC, '--off': ARC * (1 - share) } as CSSProperties} />
          </svg>
          <div className="sc-number">
            <strong>{result.score}</strong>
            <small>out of {SCORE_MAX}</small>
          </div>
        </div>
        <div className="sc-side">
          <span className="sc-band" data-band={result.band}>{result.band}</span>
          <p className="sc-tip">{result.tip}</p>
        </div>
      </div>

      {compact && (
        <button type="button" className="sc-toggle" aria-expanded={open} onClick={() => setOpen(v => !v)}>
          How it’s worked out <ChevronDown size={15} />
        </button>
      )}
      {open && (
        <ul className="sc-parts">
          {result.parts.map((part, i) => (
            <li key={part.key}>
              <span className="sc-part-label">{part.label}<small>{part.detail}</small></span>
              <span className="sc-part-bar"><i style={{ '--w': `${part.value}%`, '--n': i } as CSSProperties} /></span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
