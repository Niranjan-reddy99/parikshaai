import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowUpRight, Bell, BookOpen, Brain, Check, ChevronRight, CircleHelp, Compass, Flame, Gauge, Grid2X2, Layers3, Menu, Play, Search, Settings2, Sparkles, Target, X } from 'lucide-react';
import './styles/study-prototype-v2.css';

const nav = [
  { label: 'Command centre', icon: Grid2X2 },
  { label: 'Practice rooms', icon: Target },
  { label: 'Revision vault', icon: Layers3 },
  { label: 'AI mentor', icon: Brain },
];
const routine = [
  ['01', 'Warm up with PYQs', '10 questions · approx. 8 min'],
  ['02', 'Repair one concept', 'Parliament · your review queue'],
  ['03', 'Make the news useful', 'Current affairs · 6 min read'],
];

function App() {
  const [active, setActive] = useState(0);
  const [menu, setMenu] = useState(false);
  const [done, setDone] = useState<number[]>([]);
  const [started, setStarted] = useState(false);
  const complete = (index: number) => setDone(prev => prev.includes(index) ? prev.filter(x => x !== index) : [...prev, index]);
  return <div className="proto-app">
    <aside className={`proto-rail ${menu ? 'open' : ''}`}>
      <div className="proto-brand"><span className="proto-brand-mark"><Compass size={19} /></span><strong>pariksha<span>GPT</span></strong></div>
      <div className="proto-rail-caption">STUDY OS / 01</div>
      <nav>{nav.map(({label, icon: Icon}, index) => <button key={label} data-active={active === index} onClick={() => { setActive(index); setMenu(false); }}><Icon size={18}/><span>{label}</span><i /></button>)}</nav>
      <div className="proto-rail-footer"><div className="proto-streak"><Flame size={17}/><span><strong>06</strong><small>day rhythm</small></span></div><button><Settings2 size={17}/><span>Settings</span></button><div className="proto-avatar">NR</div></div>
    </aside>
    {menu && <button className="proto-dim" aria-label="Close menu" onClick={() => setMenu(false)} />}
    <main className="proto-main">
      <header className="proto-top"><button className="proto-menu" onClick={() => setMenu(true)}><Menu size={22}/></button><span className="proto-location"><i /> INDIA'S EXAM INTELLIGENCE ENGINE</span><div className="proto-top-actions"><button aria-label="Search"><Search size={18}/></button><button aria-label="Notifications" className="proto-notify"><Bell size={18}/><i /></button><span>Friday, 09 Oct</span></div></header>
      <section className="proto-intro"><div><p>WELCOME BACK, NIRANJAN</p><h1>The work that<br/><em>changes your rank.</em></h1></div><div className="proto-intro-meta"><span>FOCUS EXAM</span><strong>TSLPRB SI <ChevronRight size={14}/></strong></div></section>
      <section className="proto-hero">
        <div className="proto-hero-copy"><span className="proto-live"><i /> TODAY'S MISSION</span><h2>{started ? <>You’re in motion.<br/>Keep the <em>signal clean.</em></> : <>One focused set.<br/>A sharper <em>tomorrow.</em></>}</h2><p>{started ? 'You have started your practice session. The next useful step will appear when you return.' : 'The goal is not more screen time. It is a short, honest set of questions and one useful review.'}</p><button className="proto-start" onClick={() => setStarted(true)}>{started ? 'Continue your set' : 'Enter practice room'} <Play size={15} fill="currentColor"/></button><small><Gauge size={14}/> 10 PYQs · adaptive review after the set</small></div>
        <div className="proto-signal" aria-label="Today 8 of 20 questions"><div className="proto-signal-top"><span>LIVE STUDY SIGNAL</span><span>08 / 20</span></div><div className="proto-radar"><div className="proto-radar-core"><strong>40<small>%</small></strong><span>mission progress</span></div><i className="proto-radar-line"/><i className="proto-radar-ping one"/><i className="proto-radar-ping two"/></div><div className="proto-signal-bottom"><span><i/> ON TRACK</span><span>12 questions remain</span></div></div>
        <div className="proto-hero-code">PG / MISSION 042</div>
      </section>
      <section className="proto-grid">
        <article className="proto-routine"><div className="proto-section-head"><span>01 — THE LOOP</span><strong>Make returning<br/>feel obvious.</strong><small>{done.length}/3 complete</small></div><div className="proto-routine-list">{routine.map(([number,title,description], index) => <button key={number} data-done={done.includes(index)} onClick={() => complete(index)}><span>{done.includes(index) ? <Check size={15}/> : number}</span><div><strong>{title}</strong><small>{description}</small></div><ArrowUpRight size={16}/></button>)}</div><p>Tap a step when you finish it. Your list resets tomorrow.</p></article>
        <article className="proto-weak"><div className="proto-section-head"><span>02 — RECOVER MARKS</span><strong>Not weak.<br/>Just next.</strong><button><ArrowUpRight size={16}/></button></div><div className="proto-topic"><div className="proto-topic-ring"><span>44%</span></div><div><small>YOUR LAST 9 ATTEMPTS</small><strong>Parliament & Constitution</strong><p>4 correct · You are closer than it feels.</p></div></div><button className="proto-outline">Open revision brief <ArrowUpRight size={15}/></button></article>
        <article className="proto-pulse"><div className="proto-section-head"><span>03 — RHYTHM</span><strong>Show up.<br/>That is the flex.</strong></div><div className="proto-days">{[['S',45],['M',72],['T',38],['W',95],['T',53],['F',30],['S',12]].map(([day,height], index) => <div key={`${day}-${index}`}><i style={{height:`${height}%`}} data-today={index===6}/><small>{day}</small></div>)}</div><div className="proto-pulse-footer"><strong>6 / 7</strong><span>active days<br/>this week</span><button>See progress <ArrowUpRight size={14}/></button></div></article>
      </section>
      <section className="proto-launchpad"><div><span>OPEN A NEW ROOM</span><h3>Follow your curiosity,<br/>but keep it exam-first.</h3></div><div className="proto-launches"><button className="proto-launch coral"><BookOpen size={24}/><strong>PYQ archive</strong><small>13,229 verified questions</small><ArrowUpRight size={17}/></button><button className="proto-launch blue"><Sparkles size={24}/><strong>Ask your mentor</strong><small>Clarify one difficult idea</small><ArrowUpRight size={17}/></button><button className="proto-launch lime"><CircleHelp size={24}/><strong>Current affairs</strong><small>Read beyond the headline</small><ArrowUpRight size={17}/></button></div></section>
    </main>
  </div>;
}
createRoot(document.getElementById('root')!).render(<App/>);
