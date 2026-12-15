import { useEffect, useState, type CSSProperties } from 'react';
import { ArrowRight, ArrowUpRight, BookOpen, Bookmark, Check, CheckCircle2, ChevronRight, Clock3, Compass, GraduationCap, Layers, Newspaper, Search, Settings2, Sparkles, Target } from 'lucide-react';
import type { CatalogSummary, CommissionMap, View } from '../types';
import { type UserStats, localDateStr } from '../lib/stats';
import { preparationSummary } from '../lib/preparation';
import { readStudyPlan, saveStudyPlan, readStudyPreference, type StudyPlan } from '../lib/studyPlan';
import { phCapture } from '../lib/posthog';
import { ActivityChart, ProgressOrbit } from '../components/study/StudyVisuals';
import '../styles/study-design.css';

export interface StudyWorkspaceProps {
  catalogSummary?: CatalogSummary | null; commissionMap: CommissionMap;
  openCommission?: (commission: string) => void;
  openExam: (examName: string, commission: string, examType: string, preferredYear?: number) => void;
  startPractice: (examName: string, year: number, subject?: string, topic?: string) => void;
  startCommissionPractice?: (commission: string, count: number) => void;
  startTopicPractice?: (subject: string, topic: string) => void;
  setView: (view: View) => void; openQuestionBankHome: () => void;
  openFeedWithSubject?: (subject: string) => void;
  stats: UserStats; userDisplayName: string | null; userId: string;
}

const subjects = ['Polity', 'History', 'Geography', 'Economy', 'Science & Technology', 'Environment'];
const commissionNames: Record<string, string> = { UPSC: 'Civil services', APPSC: 'Andhra Pradesh', TSPSC: 'Telangana', TSLPRB: 'Telangana police', APSLPRB: 'Andhra Pradesh police', SSC: 'Staff selection' };

export function StudyWorkspace(props: StudyWorkspaceProps) {
  // Account-keyed child prevents one learner's settings appearing for another.
  return <Workspace key={props.userId} {...props} />;
}

function Workspace({ catalogSummary, commissionMap, openCommission, startCommissionPractice, startTopicPractice, setView, openQuestionBankHome, openFeedWithSubject, stats, userDisplayName, userId }: StudyWorkspaceProps) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const timer = setInterval(() => setNow(new Date()), 60000); return () => clearInterval(timer); }, []);
  const today = localDateStr(now);
  const [plan, setPlan] = useState(() => readStudyPlan(userId, today));
  useEffect(() => setPlan(readStudyPlan(userId, today)), [today, userId]);
  const [savedCommission, setCommission] = useState(() => readStudyPreference(userId, 'targetcommission', 'UPSC'));
  const [goal, setGoal] = useState(() => {
    const value = Number(readStudyPreference(userId, 'dailygoal', '20'));
    return [10, 15, 20, 25, 30, 40, 50].includes(value) ? value : 20;
  });
  const [storageError, setStorageError] = useState(false);
  const [query, setQuery] = useState('');
  const [showAllExams, setShowAllExams] = useState(false);
  const commissions = catalogSummary?.commissions.map(c => c.commission) || Object.keys(commissionMap);
  const commission = commissions.includes(savedCommission) ? savedCommission : commissions[0] || savedCommission;
  const summary = preparationSummary(stats, goal, now);
  const todayPlan = plan.day === today ? plan : { ...plan, day: today, read: false, reviewed: false };
  const completed = Number(summary.remaining === 0) + Number(todayPlan.read) + Number(todayPlan.reviewed);
  const topics = Object.entries(stats.byTopic || {}).filter(([, t]) => t.total >= 5 && t.correct / t.total < .7)
    .sort(([, a], [, b]) => a.correct / a.total - b.correct / b.total).slice(0, 3);
  const pinned = stats.byTopic?.[plan.nextTopic];
  const weekTotal = summary.week.reduce((n, d) => n + d.count, 0);
  const firstName = userDisplayName?.trim().split(/\s+/)[0] || 'Aspirant';
  function updatePlan(change: Partial<StudyPlan>) {
    const next = { ...todayPlan, ...change };
    setPlan(next); setStorageError(!saveStudyPlan(userId, next));
  }
  function preference(name: string, value: string) {
    try { localStorage.setItem(`pyq_${name}_${userId}`, value); setStorageError(false); } catch { setStorageError(true); }
  }
  function navigate(view: View) { phCapture('study_workspace_action', { action: view, commission }); setView(view); }
  function start() {
    phCapture('study_workspace_action', { action: 'practice', commission, count: summary.sessionSize });
    startCommissionPractice?.(commission, summary.sessionSize);
  }
  function revise(subject: string, topic: string) {
    phCapture('study_workspace_action', { action: 'topic_revision', commission });
    if (startTopicPractice) startTopicPractice(subject, topic);
    else if (openFeedWithSubject) openFeedWithSubject(subject);
    else openQuestionBankHome();
  }

  return <main className="studio-page">
    <header className="studio-page-header studio-enter">
      <div><span className="studio-eyebrow">YOUR PREPARATION, WITH PURPOSE</span><h1>A little closer, {firstName}.</h1><p>{now.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })} <span className="studio-dot">·</span> Make today count.</p></div>
      <button className="studio-icon-button" aria-label="Open saved questions" onClick={() => navigate('bookmarks')}><Bookmark size={19} /><span>Saved questions</span></button>
    </header>

    <div className="studio-toolbar studio-enter">
      <label className="studio-exam-select"><GraduationCap size={18} /><span>Preparing for</span><select aria-label="Target commission" value={commission} onChange={e => { setCommission(e.target.value); preference('targetcommission', e.target.value); }}>{(commissions.length ? commissions : [commission]).map(c => <option key={c}>{c}</option>)}</select></label>
      <label className="studio-goal-select"><Settings2 size={16} /><span>Daily goal</span><select aria-label="Daily question goal" value={goal} onChange={e => { setGoal(Number(e.target.value)); preference('dailygoal', e.target.value); }}>{[10,15,20,25,30,40,50].map(n => <option value={n} key={n}>{n} questions</option>)}</select></label>
    </div>
    {storageError && <p className="studio-storage-notice" role="status">Your browser could not save these settings. They will last for this visit only.</p>}

    <div className="studio-home-grid">
      <section className="studio-mission studio-enter" aria-labelledby="mission-title">
        <div className="studio-mission-copy"><span className="studio-light-label"><span /> TODAY'S FOCUS · {commission}</span>
          <h2 id="mission-title">{summary.remaining === 0 ? <>Work done.<br /><em>Make it stick.</em></> : <>Build confidence.<br /><em>One PYQ at a time.</em></>}</h2>
          <p>{summary.remaining === 0 ? 'Your question goal is complete. Revisit what challenged you and choose your next focus.' : `A focused set of ${summary.sessionSize} questions. Real exam practice, followed by a clearer idea of what to revise.`}</p>
          <div className="studio-mission-buttons"><button className="studio-button studio-button-lime" disabled={summary.remaining > 0 && (!startCommissionPractice || !commissions.length)} onClick={summary.remaining === 0 ? () => navigate('dashboard') : start}>{summary.remaining === 0 ? 'Review my progress' : `Start ${summary.sessionSize}-question session`}<ArrowRight size={18} /></button><span><Clock3 size={14} /> Your pace. Your progress.</span></div>
          {!commissions.length && <small className="studio-loading-note">Your exam catalog is loading. Practice will be available when it arrives.</small>}
        </div>
        <ProgressOrbit percent={summary.percent} answered={summary.answered} target={summary.target} />
        <div className="studio-mission-footer"><span><CheckCircle2 size={14} /> Previous-year questions</span><span>Daily goal across all exams</span></div>
      </section>

      <section className="studio-card studio-routine studio-enter" style={{ '--stagger': '90ms' } as CSSProperties}>
        <div className="studio-section-heading"><div><span className="studio-eyebrow">A ROUTINE THAT COMPOUNDS</span><h2>Your daily three</h2></div><span className="studio-count">{completed}/3</span></div>
        <div className="studio-routine-track"><span style={{ width: `${completed / 3 * 100}%` }} /></div>
        <div className="studio-task"><span className="studio-task-number" data-done={summary.remaining === 0}>{summary.remaining === 0 ? <Check size={15} /> : '01'}</span><button onClick={summary.remaining === 0 ? () => navigate('dashboard') : start} disabled={!startCommissionPractice || !commissions.length}><strong>Practise your PYQs</strong><small>{summary.answered}/{goal} questions today</small></button><ArrowUpRight size={16} /></div>
        <div className="studio-task"><button className="studio-task-number" data-done={todayPlan.reviewed} aria-label="Mark revision complete" aria-pressed={todayPlan.reviewed} onClick={() => updatePlan({ reviewed: !todayPlan.reviewed })}>{todayPlan.reviewed ? <Check size={15} /> : '02'}</button><button onClick={() => navigate('dashboard')}><strong>Understand a mistake</strong><small>Review the reason, not just the answer</small></button><ArrowUpRight size={16} /></div>
        <div className="studio-task"><button className="studio-task-number" data-done={todayPlan.read} aria-label="Mark current affairs reading complete" aria-pressed={todayPlan.read} onClick={() => updatePlan({ read: !todayPlan.read })}>{todayPlan.read ? <Check size={15} /> : '03'}</button><button onClick={() => navigate('current-affairs')}><strong>Connect with current affairs</strong><small>Read one story with your syllabus in mind</small></button><ArrowUpRight size={16} /></div>
        <p className="studio-footnote" aria-live="polite">{completed === 3 ? 'Routine complete. Take a break; your next session is waiting.' : 'Tick revision and reading when you finish. Saved on this device.'}</p>
      </section>

      <section className="studio-card studio-week studio-enter" style={{ '--stagger': '140ms' } as CSSProperties}>
        <div className="studio-section-heading"><div><span className="studio-eyebrow">CONSISTENCY OVER INTENSITY</span><h2>Your week, in motion</h2></div><button className="studio-text-button" onClick={() => navigate('dashboard')}>See progress <ArrowUpRight size={15} /></button></div>
        <div className="studio-week-stats"><strong>{weekTotal}<span>questions practised</span></strong><strong>{summary.activeDays}<span>active days / 7</span></strong></div>
        <ActivityChart stats={stats} />
      </section>

      <section className="studio-card studio-revision studio-enter" style={{ '--stagger': '190ms' } as CSSProperties}>
        <div className="studio-section-heading"><div><span className="studio-eyebrow">TURN MISTAKES INTO MARKS</span><h2>Your revision queue</h2></div><span className="studio-icon-tile"><Layers size={19} /></span></div>
        {topics.length ? <><p className="studio-muted">Topics below 70% accuracy, with at least 5 attempts. Across your exams.</p>{topics.map(([key, topic]) => <div className="studio-revision-row" key={key}><div><span>{topic.subject}</span><strong>{topic.topic}</strong><small>{topic.correct}/{topic.total} correct · {Math.round(topic.correct / topic.total * 100)}% accuracy</small></div><button className="studio-mini-button" onClick={() => revise(topic.subject, topic.topic)} aria-label={`Practise ${topic.topic}`}><ArrowRight size={17} /></button><button className="studio-pin" aria-label={`Save ${topic.topic} for next visit`} aria-pressed={plan.nextTopic === key} onClick={() => updatePlan({ nextTopic: plan.nextTopic === key ? '' : key })}><Bookmark size={16} fill={plan.nextTopic === key ? 'currentColor' : 'none'} /></button></div>)}</> : <div className="studio-empty"><div className="studio-empty-symbol"><Layers size={28} /></div><h3>Your next breakthrough starts here.</h3><p>Practise a few questions in a topic. When there is enough activity, we’ll surface the areas worth revisiting.</p><button className="studio-text-button" onClick={openQuestionBankHome}>Explore the question bank <ArrowRight size={16} /></button></div>}
        {pinned && <div className="studio-next-visit"><Bookmark size={15} /><span>Next visit: <strong>{pinned.topic}</strong></span><button onClick={() => revise(pinned.subject, pinned.topic)}>Start <ArrowRight size={13} /></button></div>}
      </section>
    </div>

    <section className="studio-discover studio-enter" style={{ '--stagger': '220ms' } as CSSProperties}>
      <div className="studio-section-heading"><div><span className="studio-eyebrow">A COMPLETE STUDY DESK</span><h2>What would you like to work on?</h2></div></div>
      <div className="studio-discovery-grid">
        <button className="studio-discovery studio-discovery-sand" onClick={openQuestionBankHome}><span className="studio-discovery-top"><BookOpen size={23} /><ArrowUpRight size={19} /></span><strong>Previous-year papers</strong><p>Know the exam through the questions it has actually asked.</p><small>{catalogSummary ? `${catalogSummary.total_questions.toLocaleString('en-IN')} questions in the catalog` : 'Explore the exam catalog'}</small></button>
        <button className="studio-discovery studio-discovery-lilac" onClick={() => navigate('ai-copilot')}><span className="studio-discovery-top"><Sparkles size={23} /><ArrowUpRight size={19} /></span><strong>A clearer explanation</strong><p>Bring a difficult concept. Work through it with Pariksha AI.</p><small>Ask a doubt <ArrowRight size={14} /></small></button>
        <button className="studio-discovery studio-discovery-blue" onClick={() => navigate('current-affairs')}><span className="studio-discovery-top"><Newspaper size={23} /><ArrowUpRight size={19} /></span><strong>Beyond the headlines</strong><p>Read current affairs with context for your preparation.</p><small>Open current affairs <ArrowRight size={14} /></small></button>
      </div>
    </section>

    <section className="studio-card studio-library studio-enter">
      <div className="studio-section-heading"><div><span className="studio-eyebrow">CHOOSE YOUR DIRECTION</span><h2>The exam library</h2></div><label className="studio-search"><Search size={16} /><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Find an exam commission" aria-label="Find an exam commission" /></label></div>
      <div className="studio-commission-grid">{commissions.filter(c => `${c} ${commissionNames[c] || ''}`.toLowerCase().includes(query.toLowerCase())).slice(0, showAllExams ? undefined : 6).map((c, i) => <button key={c} className="studio-commission" onClick={() => openCommission ? openCommission(c) : openQuestionBankHome()}><span className={`studio-commission-mark studio-tone-${i % 3}`}><GraduationCap size={21} /></span><span><strong>{c}</strong><small>{commissionNames[c] || 'Competitive examinations'}</small></span><ChevronRight size={17} /></button>)}</div>
      {commissions.length === 0 && <p className="studio-muted">Loading your exam catalog…</p>}
      {!!commissions.length && !commissions.some(c => `${c} ${commissionNames[c] || ''}`.toLowerCase().includes(query.toLowerCase())) && <p className="studio-muted">No matching commission. Try another name.</p>}
      {commissions.length > 6 && <button className="studio-text-button" onClick={() => setShowAllExams(!showAllExams)}>{showAllExams ? 'Show fewer' : 'Explore all commissions'} <ArrowRight size={15} /></button>}
      <div className="studio-subject-row"><span>Or explore by subject</span>{subjects.map(subject => <button key={subject} onClick={() => openFeedWithSubject ? openFeedWithSubject(subject) : openQuestionBankHome()}>{subject}<ArrowUpRight size={12} /></button>)}</div>
    </section>
    <footer className="studio-footer"><Compass size={16} /><span>Practice with purpose. Return with a plan.</span><span>ParikshaGPT · Your study workspace</span></footer>
  </main>;
}
