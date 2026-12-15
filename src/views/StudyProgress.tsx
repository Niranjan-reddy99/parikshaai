import { useState, type CSSProperties } from 'react';
import { ArrowRight, ArrowUpRight, BookOpen, Check, CircleHelp, Layers, Target, TrendingUp, X } from 'lucide-react';
import type { CommissionMap, View } from '../types';
import type { UserStats } from '../lib/stats';
import { preparationSummary } from '../lib/preparation';
import { ActivityChart } from '../components/study/StudyVisuals';
import '../styles/study-design.css';

interface Props {
  user: { displayName: string | null; uid: string }; availableSubjects: string[]; commissionMap: CommissionMap;
  stats: UserStats; setView: (view: View) => void; openCommission?: (commission: string) => void;
  startPractice: (examName: string, year: number, subject?: string, topic?: string) => void;
  onOpenFeed?: (subject?: string) => void; startTopicPractice?: (subject: string, topic: string) => void;
}

export function StudyProgress({ stats, setView, onOpenFeed, startTopicPractice }: Props) {
  const [days, setDays] = useState(7);
  const [filter, setFilter] = useState<'all' | 'mistakes'>('mistakes');
  const summary = preparationSummary(stats, 20);
  const subjects = Object.entries(stats.bySubject || {}).sort(([, a], [, b]) => b.total - a.total);
  const total = subjects.reduce((sum, [, s]) => sum + s.total, 0);
  const correct = subjects.reduce((sum, [, s]) => sum + s.correct, 0);
  const accuracy = total ? Math.round(correct / total * 100) : 0;
  const topics = Object.values(stats.byTopic || {}).filter(t => t.total >= 5 && t.correct / t.total < .7).sort((a,b) => a.correct / a.total - b.correct / b.total).slice(0,4);
  const attempts = (stats.recentAttempts || []).filter(a => filter === 'all' || !a.correct);
  const weakest = topics[0];
  function revise(subject: string, topic: string) {
    if (startTopicPractice) startTopicPractice(subject, topic);
    else if (onOpenFeed) onOpenFeed(subject);
    else setView('home');
  }
  return <main className="studio-page">
    <header className="studio-page-header studio-enter"><div><span className="studio-eyebrow">PROGRESS YOU CAN BUILD ON</span><h1>See the work. Find your edge.</h1><p>Your practice, patterns, and next steps in one place.</p></div><button className="studio-button studio-button-green" onClick={() => setView('home')}>Back to practice <ArrowUpRight size={17} /></button></header>
    <div className="studio-metrics studio-enter">
      {[{ icon: BookOpen, label: 'Questions answered', value: total.toLocaleString('en-IN'), note: 'Across all exams' }, { icon: Target, label: 'Answer accuracy', value: total ? `${accuracy}%` : '—', note: `${correct} correct of ${total} attempts` }, { icon: TrendingUp, label: 'Active this week', value: `${summary.activeDays}/7`, note: 'Days with recorded practice' }, { icon: Layers, label: 'Topics to revisit', value: String(Object.values(stats.byTopic || {}).filter(t => t.total >= 5 && t.correct / t.total < .7).length), note: 'At least 5 attempts · below 70%' }].map((metric, i) => <section key={metric.label} className="studio-card studio-metric" style={{ '--stagger': `${i * 60}ms` } as CSSProperties}><div><span>{metric.label}</span><metric.icon size={17} /></div><strong>{metric.value}</strong><p>{metric.note}</p></section>)}
    </div>
    <div className="studio-progress-grid">
      <section className="studio-card studio-enter"><div className="studio-section-heading"><div><span className="studio-eyebrow">SHOWING UP IS A SKILL</span><h2>Your practice rhythm</h2></div><div className="studio-segment" aria-label="Activity period">{[7,14].map(n => <button key={n} aria-pressed={days === n} onClick={() => setDays(n)}>{n} days</button>)}</div></div><ActivityChart key={days} stats={stats} days={days} /><p className="studio-footnote">Questions answered each day, using your local calendar.</p></section>
      <section className="studio-insight studio-enter"><span className="studio-eyebrow">YOUR NEXT BEST STEP</span><span className="studio-insight-symbol"><CircleHelp size={24} /></span><h2>{weakest ? `Make ${weakest.topic} a little clearer.` : total ? 'Keep building your evidence.' : 'Start small. Learn something real.'}</h2><p>{weakest ? `${weakest.correct} of ${weakest.total} attempts were correct in ${weakest.subject}. Revisit the concept, then try a fresh set.` : 'A short practice session helps reveal which concepts you know and which need another look.'}</p><button className="studio-button studio-button-green" onClick={() => weakest ? revise(weakest.subject, weakest.topic) : setView('home')}>{weakest ? 'Practise this topic' : 'Start a session'}<ArrowRight size={16} /></button></section>
      <section className="studio-card studio-enter"><div className="studio-section-heading"><div><span className="studio-eyebrow">KNOW WHERE YOU STAND</span><h2>Subject performance</h2></div><Target size={19} /></div>{subjects.length ? <div className="studio-subject-performance">{subjects.map(([name,s]) => <button key={name} onClick={() => onOpenFeed ? onOpenFeed(name) : setView('home')}><div><strong>{name}</strong><span>{Math.round(s.correct / Math.max(1,s.total) * 100)}% <ArrowUpRight size={12} /></span></div><div className="studio-performance-track"><span style={{ width: `${Math.min(100,s.correct / Math.max(1,s.total) * 100)}%` }} /></div><small>{s.correct} correct / {s.total} attempts{s.total < 5 ? ' · Early sample' : ''}</small></button>)}</div> : <div className="studio-empty"><BookOpen size={28} /><h3>Your subject map starts with practice.</h3><p>Answer questions to see your performance here.</p><button className="studio-text-button" onClick={() => setView('home')}>Choose your first session <ArrowRight size={15} /></button></div>}</section>
      <section className="studio-card studio-enter"><div className="studio-section-heading"><div><span className="studio-eyebrow">REVISIT. RETRY. REMEMBER.</span><h2>Revision priorities</h2></div></div>{topics.length ? topics.map(t => <div className="studio-revision-row" key={`${t.subject}:${t.topic}`}><div><span>{t.subject}</span><strong>{t.topic}</strong><small>{t.correct}/{t.total} correct</small></div><button className="studio-mini-button" onClick={() => revise(t.subject,t.topic)} aria-label={`Practise ${t.topic}`}><ArrowRight size={17} /></button></div>) : <div className="studio-empty"><Check size={28} /><h3>{total ? 'Keep sampling your subjects.' : 'No revision priorities yet.'}</h3><p>We need at least five attempts in a topic before suggesting it for revision.</p></div>}<p className="studio-footnote">Practice signals guide revision; they are not predictions of exam rank or readiness.</p></section>
    </div>
    <section className="studio-card studio-attempts studio-enter"><div className="studio-section-heading"><div><span className="studio-eyebrow">LEARNING LIVES IN THE REVIEW</span><h2>Recent practice notes</h2></div><div className="studio-segment">{(['mistakes','all'] as const).map(value => <button key={value} aria-pressed={filter === value} onClick={() => setFilter(value)}>{value === 'mistakes' ? 'Mistakes' : 'All attempts'}</button>)}</div></div>
      {attempts.length ? <div className="studio-attempt-list">{attempts.map((attempt,i) => <article key={`${attempt.q}-${i}`}><span className="studio-attempt-result" data-correct={attempt.correct}>{attempt.correct ? <Check size={15} /> : <X size={15} />}</span><div><span>{attempt.subject} · {attempt.topic || 'General'}</span><p>{attempt.q}</p><small>Question excerpt · {attempt.time || 'Time unavailable'}</small></div><button className="studio-text-button" onClick={() => revise(attempt.subject,attempt.topic)} aria-label={`Revise ${attempt.topic || attempt.subject}`}>Revise topic <ArrowUpRight size={14} /></button></article>)}</div> : <div className="studio-empty"><h3>{total ? 'No mistakes in your recent activity.' : 'Your practice story begins here.'}</h3><p>{total ? 'Switch to all attempts to review your recent work.' : 'Start a PYQ session to build your personal review history.'}</p></div>}
    </section>
    <footer className="studio-footer"><span>Based on the practice history available on this device.</span><span>One clearer concept is progress.</span></footer>
  </main>;
}
