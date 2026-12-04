import { useMemo } from 'react';
import { Zap } from 'lucide-react';
import { phCapture } from '../../lib/posthog';
import { isNativeRuntime } from '../../lib/platform';
import { istDate } from '../../sprint/rng';
import { readDaily } from '../../sprint/storage';
import './sprint-card.css';

/** Where Sprint lives: a separate page (inside the Android app it is the bundled file). */
export const SPRINT_URL = isNativeRuntime ? '/sprint/index.html' : '/sprint';

/**
 * The Daily Sprint invitation on the app's home screen: one compact card that
 * says what it is and opens it. Once today's challenge is played on this device,
 * it shows the score and opens the leaderboard instead.
 */
export function SprintCard({ placement }: { placement: 'home-phone' | 'home-desktop' }) {
  const today = useMemo(() => istDate(), []);
  const played = useMemo(() => readDaily(today), [today]);

  const open = () => {
    phCapture('sprint_card_clicked', { placement, played: Boolean(played) });
    window.location.assign(SPRINT_URL);
  };

  return (
    <button type="button" className={`pg-sprint-card${played ? ' is-done' : ''}`} onClick={open}>
      <span className="pg-sprint-card-icon" aria-hidden="true">
        <Zap size={22} strokeWidth={2.4} />
        <i>÷</i><i>×</i><i>%</i>
      </span>
      <span className="pg-sprint-card-text">
        <span className="pg-sprint-card-title">
          Daily Sprint
          {played ? <em className="is-done">Done ✓</em> : <em><b aria-hidden="true" />Live</em>}
        </span>
        <span className="pg-sprint-card-sub">
          {played
            ? `You scored ${played.score} today. See where you rank.`
            : '3 minutes of maths, reasoning and GK. Same challenge for everyone.'}
        </span>
      </span>
      <span className="pg-sprint-card-go">{played ? 'Rank' : 'Play'}<span aria-hidden="true">→</span></span>
    </button>
  );
}
