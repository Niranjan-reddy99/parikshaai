import { useEffect, useState } from 'react';
import { ArrowRight, BookOpen, CheckCircle2, CircleHelp, Newspaper, Target, PencilLine, Lightbulb } from 'lucide-react';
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

export function PreparationPanel({ stats, dailyGoal, commission, startPractice, setView, openSubject }: Props) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  const plan = preparationSummary(stats, dailyGoal, now);
  const done = plan.remaining === 0;
  const largestDay = Math.max(1, ...plan.week.map(day => day.count));
  function navigate(view: View) {
    phCapture('preparation_action', { action: view, commission });
    setView(view);
  }
  return (
    <section className="prep-panel" aria-label="Today's preparation">
      <div className="prep-daily-topline"><div className="prep-eyebrow"><Target size={14} aria-hidden="true" /> TODAY’S STUDY PLAN</div><span className="prep-commission">{commission}</span></div>
      <div className="prep-heading">
        <div><h2>{done ? 'Today’s goal, complete.' : `Your next ${plan.sessionSize} PYQs.`}</h2>
          <p>{done ? 'Review the reasoning behind your answers, then choose what to revise.' : plan.answered ? `${plan.remaining} questions to reach your daily goal. Keep going with a focused ${commission} session.` : 'One focused session. Understand the answers, then choose your next revision.'}</p></div>
        <div className="prep-session-badge">
          {done ? <CheckCircle2 size={30} aria-label="Daily goal complete" /> : <><strong>{plan.sessionSize}</strong><span>next set</span></>}
        </div>
      </div>
      <div className="prep-progress-label"><span>{plan.answered} / {plan.target} questions today</span><span>Across all exams</span></div>
      <div role="progressbar" aria-label="Daily question goal" aria-valuemin={0} aria-valuemax={plan.target} aria-valuenow={Math.min(plan.answered, plan.target)} className="prep-progress"><span style={{ width: `${plan.percent}%` }} /></div>
      <button type="button" className="prep-primary" disabled={!done && !startPractice} onClick={() => {
        if (done) { navigate('dashboard'); return; }
        phCapture('preparation_action', { action: 'practice', commission, count: plan.sessionSize });
        startPractice?.(commission, plan.sessionSize);
      }}>{done ? 'Review my progress' : `Practice ${plan.sessionSize} questions`}<ArrowRight size={17} /></button>
      <ol className="prep-session-route" aria-label="Your practice flow">
        <li><PencilLine size={16} aria-hidden="true" /><span><small>01</small>Answer</span></li>
        <li><Lightbulb size={16} aria-hidden="true" /><span><small>02</small>Understand</span></li>
        <li><BookOpen size={16} aria-hidden="true" /><span><small>03</small>Revise</span></li>
      </ol>
      <div className="prep-week-heading"><strong>Your last 7 days</strong><span>{plan.activeDays} active {plan.activeDays === 1 ? 'day' : 'days'}</span></div>
      <div className="prep-week" aria-label="Practice activity over the last seven days">
        {plan.week.map(day => <div key={day.key} className="prep-day" data-active={day.count > 0} aria-current={day.key === plan.today ? 'date' : undefined} title={`${day.key}: ${day.count} questions`}>
          <span>{day.label}</span><div className="prep-day-chart" aria-hidden="true"><i style={{ height: day.count ? `${Math.max(6, day.count / largestDay * 26)}px` : '3px' }} /></div><strong>{day.count || '—'}</strong><small>{day.key === plan.today ? 'Today' : day.key.slice(8)}</small>
        </div>)}
      </div>
      <p className="prep-caption">{plan.activeDays ? 'Each bar is your actual question activity. Build on your last session.' : 'Your week starts with the first question.'}</p>
      <div className="prep-revision">
        <div className="prep-eyebrow"><BookOpen size={14} /> YOUR NEXT REVISION</div>
        <h3>{plan.focus ? plan.focus.topic : plan.recentMistakes.length ? 'Revisit a recent mistake' : 'Find your starting point'}</h3>
        <p>{plan.focus ? `${plan.focus.correct} of ${plan.focus.total} attempts correct in ${plan.focus.subject}. A useful place to practise again; this is a sample, not a mastery score.` : plan.recentMistakes.length ? 'Try recalling the method before opening your performance review.' : 'Answer a few PYQs. Your topic results will help suggest what to revise next.'}</p>
        {plan.recentMistakes[0] && <blockquote>{plan.recentMistakes[0].q}<small>Recent question excerpt · {plan.recentMistakes[0].subject}</small></blockquote>}
        <button type="button" className="prep-link" onClick={() => {
          if (plan.focus && openSubject) {
            phCapture('preparation_action', { action: 'revise_subject', commission });
            openSubject(plan.focus.subject);
          } else navigate('dashboard');
        }}>{plan.focus && openSubject ? `Explore ${plan.focus.subject} PYQs` : 'Open performance review'}<ArrowRight size={15} /></button>
      </div>
      <div className="prep-actions">
        <button type="button" onClick={() => navigate('current-affairs')}><Newspaper size={18} /><span><strong>Current affairs</strong><small>Connect news to your syllabus</small></span><ArrowRight size={14} /></button>
        <button type="button" onClick={() => navigate('ai-copilot')}><CircleHelp size={18} /><span><strong>Resolve a doubt</strong><small>Ask about a difficult concept</small></span><ArrowRight size={14} /></button>
      </div>
      <p className="prep-caption">Next visit: continue your daily target and revisit the topics you found difficult.</p>
    </section>
  );
}
