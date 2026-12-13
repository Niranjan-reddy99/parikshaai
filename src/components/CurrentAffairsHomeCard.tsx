import { ArrowRight, ChevronRight, Newspaper } from 'lucide-react';
import '../styles/play/current-affairs.css';

export interface CaStatus {
  live: boolean;
  preview?: boolean;
  latest?: string | null;
  count?: number;
  today?: string;
}

/** Home-page entry to the daily current affairs page. Shown only once an edition exists.
 *  It sits inside the home layout, under the greeting, styled like the other home cards. */
export function CurrentAffairsHomeCard({ status, onOpen }: { status: CaStatus; onOpen: () => void }) {
  if (!status.latest) return null;
  const isToday = status.latest === status.today;
  const when = isToday
    ? 'Today'
    : new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${status.latest}T00:00:00Z`));
  return (
    <button type="button" className="ca-home" onClick={onOpen}>
      <span className="ca-home-icon" aria-hidden><Newspaper size={20} /></span>
      <span className="ca-home-text">
        <strong>
          {isToday ? 'Today’s current affairs' : 'Current affairs'}
          {isToday ? <span className="ca-home-new">NEW</span> : null}
          {status.preview ? <span className="ca-home-new" data-tone="amber">PREVIEW</span> : null}
        </strong>
        <span>
          {when} · {status.count || 10} exam-focused updates + a quick quiz · English & తెలుగు
        </span>
      </span>
      <span className="ca-home-cta" aria-hidden>Read now <ArrowRight size={14} /></span>
      <ChevronRight size={20} className="ca-home-go" aria-hidden />
    </button>
  );
}
