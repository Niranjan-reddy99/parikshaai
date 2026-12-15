import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { HomeView } from './views/HomeView';
import { DashboardView } from './views/DashboardView';
import { Navbar } from './components/Navbar';
import { BookOpen, Home, Layers, BarChart3, Bookmark, Menu } from 'lucide-react';
import { getStats, localDateStr } from './lib/stats';
import type { View } from './types';
import './index.css';
import './styles/android/navigation.css';
import './styles/study-design.css';
const params = new URLSearchParams(location.search);
document.documentElement.dataset.theme = params.get('theme') || 'light';
const stats = getStats('design-fixture');
if (!params.has('empty')) {
  stats.totalAnswered = 148;
  stats.bySubject = { Polity:{ correct:38,total:50 },History:{correct:20,total:40},Geography:{correct:27,total:33},Economy:{correct:18,total:25} };
  stats.byTopic = { 'History::Modern India':{subject:'History',topic:'Modern India',subtopic:'',correct:8,total:16},'Polity::Parliament':{subject:'Polity',topic:'Parliament',subtopic:'',correct:4,total:9},'Economy::Inflation':{subject:'Economy',topic:'Inflation',subtopic:'',correct:5,total:10} };
  [12,0,20,15,24,10,8].forEach((n,i)=>{const d=new Date();d.setDate(d.getDate()-6+i);stats.dailyActivity[localDateStr(d)]=n;});
  stats.recentAttempts=[{q:'Which of the following best describes the role of the Public Accounts Committee?',correct:false,subject:'Polity',topic:'Parliament',time:'42s'},{q:'The permanent settlement was first introduced in which region?',correct:true,subject:'History',topic:'Modern India',time:'28s'}];
}
const catalog = { total_questions:13229, commissions:['UPSC','APPSC','TSPSC','TSLPRB','APSLPRB','SSC'].map(c=>({commission:c,full_name:c,questions:1000,years:5,papers:10})) };
const user={uid:'visual-review-only',displayName:'Niranjan Reddy',email:null,photoURL:null,emailVerified:true,isAnonymous:false,getIdToken:async()=>''};
function Preview(){
const [view,setView]=useState<View>(params.get('view')==='dashboard'?'dashboard':'home');
const [mobileNav,setMobileNav]=useState(false);
const mobile=innerWidth<1101;
const nav=<Navbar user={user} view={view} commissionMap={{}} dataLoading={false} examDropdownOpen={false} setExamDropdownOpen={()=>{}} dropdownHoveredCommission="" setDropdownHoveredCommission={()=>{}} selectedCommission="UPSC" selectedExamType="" selectedYear={0} streak={2} xp={240} setView={setView} openQuestionBankHome={()=>setView('browse')} openCommission={()=>{}} openExam={()=>{}} onComingSoon={()=>{}} openPatternPractice={()=>{}} handleLogout={()=>{}} theme="light" mode={mobile?'drawer':'sidebar'} onNavigate={()=>setMobileNav(false)} />;
return <div className="app-shell study-shell" style={{height:'100dvh',display:'flex',flexDirection:'column',overflow:'hidden'}}>
{mobile&&<header className="app-topbar" style={{padding:'14px 18px',display:'flex',justifyContent:'space-between',alignItems:'center'}}><strong>Pariksha<span style={{color:'#52765b'}}>GPT</span></strong><button aria-label="Menu" onClick={()=>setMobileNav(!mobileNav)} style={{background:'none',border:0,color:'inherit'}}><Menu size={22}/></button></header>}
<div className="app-frame" style={{flex:1,overflow:'hidden',gridTemplateColumns:mobile?'minmax(0,1fr)':undefined}}>{!mobile&&<div className="nav-sidebar">{nav}</div>}<div className="app-content-scroll"><div className="app-content-inner">{view==='dashboard'?<DashboardView user={user} availableSubjects={[]} commissionMap={{}} stats={stats} setView={setView} startPractice={()=>{}}/>:<HomeView userId={user.uid} userDisplayName={user.displayName} catalogSummary={catalog} commissionMap={{}} openExam={()=>{}} startPractice={()=>{}} startCommissionPractice={(commission,count)=>{(window as any).lastPractice={commission,count};}} openFeedWithSubject={(subject)=>{(window as any).lastSubject=subject;}} setView={setView} openQuestionBankHome={()=>setView('browse')} stats={stats}/>}</div></div></div>
{mobile&&<div className="mobile-bottom-nav"><div className="mobile-bottom-nav-grid">{[{v:'home',label:'Home',Icon:Home},{v:'browse',label:'Papers',Icon:BookOpen},{v:'feed',label:'Feed',Icon:Layers},{v:'dashboard',label:'Progress',Icon:BarChart3},{v:'bookmarks',label:'Saved',Icon:Bookmark}].map(({v,label,Icon})=><button key={v} className="mobile-nav-item" data-active={view===v} style={{border:0}} onClick={()=>setView(v as View)}><Icon size={18}/><span>{label}</span></button>)}</div></div>}
{mobileNav&&<div className="mobile-drawer-backdrop" onClick={()=>setMobileNav(false)}><div className="nav-drawer-surface" onClick={e=>e.stopPropagation()}>{nav}</div></div>}
</div>}
createRoot(document.getElementById('root')!).render(<Preview/>);
