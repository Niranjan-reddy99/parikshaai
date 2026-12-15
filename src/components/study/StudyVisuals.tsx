import type { CSSProperties } from 'react';
import { Check, ArrowUpRight } from 'lucide-react';
import { localDateStr, type UserStats } from '../../lib/stats';

export function ActivityChart({ stats, days = 7 }: { stats: UserStats; days?: number }) {
  const activity = Array.from({ length: days }, (_, i) => {
    const date = new Date(); date.setDate(date.getDate() - days + 1 + i);
    return { day: localDateStr(date), label: date.toLocaleDateString('en-IN', { weekday: 'short' }), count: stats.dailyActivity?.[localDateStr(date)] || 0 };
  });
  const max = Math.max(1, ...activity.map(d => d.count));
  return <div className="studio-chart" aria-label={`Question attempts over the last ${days} days`}>
    {activity.map((d, i) => <div className="studio-chart-column" key={d.day} title={`${d.day}: ${d.count} questions`}>
      <span>{d.count || '—'}</span>
      <div className="studio-chart-track"><div className="studio-chart-bar" data-today={i === days - 1} style={{ height: `${Math.max(d.count ? 8 : 2, d.count / max * 100)}%`, '--delay': `${i * 45}ms` } as CSSProperties} /></div>
      <small>{days > 7 ? d.day.slice(8) : d.label}</small>
    </div>)}
  </div>;
}

export function ProgressOrbit({ percent, answered, target }: { percent: number; answered: number; target: number }) {
  return <div className="studio-orbit" aria-label={`${answered} of ${target} questions completed today`}>
    <div className="studio-orbit-guide" />
    <svg viewBox="0 0 220 220" aria-hidden="true"><circle cx="110" cy="110" r="88" className="studio-orbit-track" /><circle cx="110" cy="110" r="88" className="studio-orbit-fill" pathLength="100" strokeDasharray="100" style={{ '--offset': 100 - percent } as CSSProperties} /></svg>
    <div className="studio-orbit-value"><span>TODAY'S GOAL</span><strong>{answered}<small>/{target}</small></strong><p>{percent >= 100 ? 'Goal complete' : 'questions practised'}</p></div>
    <div className="studio-orbit-spark"><ArrowUpRight size={19} /></div>
    <div className="studio-orbit-check"><Check size={16} /></div>
  </div>;
}
