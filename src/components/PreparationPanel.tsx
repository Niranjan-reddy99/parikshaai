import { ArrowRight, BookOpen, CheckCircle2, Sparkles } from 'lucide-react';
import type { UserStats } from '../lib/stats';
import type { View } from '../types';
import { preparationSummary } from '../lib/preparation';
import { phCapture } from '../lib/posthog';
import './preparation-panel.css';

interface Props {
  stats: UserStats;
  dailyGoal: number;
  commission: string;
  startPractice?: (commission: string, count: number) => void;
  setView: (view: View) => void;
  openSubject?: (subject: string) => void;
}

/** A visual cue for the next study action — deliberately not another progress widget. */
export function PreparationPanel({ stats, dailyGoal, commission, setView, openSubject }: Props) {
  const plan = preparationSummary(stats, dailyGoal);
  const done = plan.remaining === 0;
  const stage = done ? 3 : plan.answered > 0 ? 2 : 1;
  const routeOffset = 252 - Math.round((252 * Math.max(8, plan.percent)) / 100);
  const headline = done
    ? 'Today’s trail is complete'
    : stage === 2
      ? 'Turn practice into recall'
      : 'Take the first small step';
  const description = done
    ? 'A short review now will make today’s effort stick.'
    : stage === 2
      ? 'You have started. Review the misses before your next session.'
      : `Begin with a short ${commission} PYQ sprint. Momentum follows action.`;

  const openNext = () => {
    if (stage === 2 && plan.focus && openSubject) {
      phCapture('preparation_action', { action: 'trail_revise_subject', commission });
      openSubject(plan.focus.subject);
      return;
    }
    phCapture('preparation_action', { action: 'trail_dashboard', commission });
    setView('dashboard');
  };

  return (
    <section className="prep-panel" aria-label="Study trail">
      <div className="prep-eyebrow"><Sparkles size={13} aria-hidden="true" /> YOUR STUDY TRAIL</div>
      <div className="prep-trail-art" aria-hidden="true">
        <svg viewBox="0 0 300 132" role="presentation">
          <path className="prep-trail-route" d="M25 96 C70 115 90 34 142 68 S218 122 276 34" pathLength="252" />
          <path className="prep-trail-route-fill" d="M25 96 C70 115 90 34 142 68 S218 122 276 34" pathLength="252" style={{ strokeDashoffset: routeOffset }} />
          <circle className="prep-trail-node" cx="25" cy="96" r="8" data-active={stage >= 1} />
          <circle className="prep-trail-node" cx="142" cy="68" r="8" data-active={stage >= 2} />
          <circle className="prep-trail-node" cx="276" cy="34" r="8" data-active={stage >= 3} />
          <path className="prep-trail-flag" d="M276 27v-18m0 0 14 5-14 6" />
          <path className="prep-trail-book" d="M13 90c5-4 10-4 15 0v13c-5-4-10-4-15 0zm15 0c5-4 10-4 15 0v13c-5-4-10-4-15 0z" />
          <g className="prep-trail-sparkles"><path d="M102 24v12m-6-6h12M215 20v10m-5-5h10" /></g>
        </svg>
        <span className="prep-trail-label prep-trail-label-one">Practice</span>
        <span className="prep-trail-label prep-trail-label-two">Review</span>
        <span className="prep-trail-label prep-trail-label-three">Retain</span>
      </div>
      <div className="prep-trail-copy">
        <div>
          <h2>{headline}</h2>
          <p>{description}</p>
        </div>
        <span className="prep-stage" aria-label={`Stage ${stage} of 3`}>{done ? <CheckCircle2 size={18} /> : `0${stage}`}<small>/03</small></span>
      </div>
      <button type="button" className="prep-insight" onClick={openNext}>
        <BookOpen size={16} />
        <span>{stage === 2 && plan.focus && openSubject ? `Revise ${plan.focus.topic}` : done ? 'Review today’s performance' : 'See your study plan'}</span>
        <ArrowRight size={15} />
      </button>
    </section>
  );
}
