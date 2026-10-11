import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, MotionConfig, useReducedMotion } from 'motion/react';
import { ArrowLeft, ArrowRight, Check, Pause, Play, X } from 'lucide-react';
import { StudyBuddy, ClubPicker, ClubSticker, type BuddyMood } from './study/StudyBuddy';
import './study/welcome-tour.css';

interface OnboardingModalProps { userName: string; onComplete: () => void }
const moods = ['Just starting', 'Back after a break', 'Exam is close'];
const stepNames = ['Your starting point', 'A tiny warm-up', 'Your next small win'];

export function OnboardingModal({ userName, onComplete }: OnboardingModalProps) {
  const [step, setStep] = useState(0);
  const [exam, setExam] = useState('UPSC');
  const [avatar, setAvatar] = useState(0);
  const [feeling, setFeeling] = useState(moods[0]);
  const [answer, setAnswer] = useState<number | null>(null);
  const [ready, setReady] = useState(false);
  const [paused, setPaused] = useState(false);
  const reduced = useReducedMotion();
  const dialog = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const previousStep = useRef(0);
  const close = useRef<HTMLButtonElement>(null);
  const complete = useRef(onComplete);
  complete.current = onComplete;
  const firstName = userName?.trim().split(/\s+/)[0] || 'friend';
  const buddyMood: BuddyMood = step === 2 ? ready ? 'celebrate' : 'hello' : step === 1 ? answer === 1 ? 'celebrate' : answer !== null ? 'encourage' : 'thinking' : 'hello';
  const target = feeling === 'Back after a break' ? 'Try five questions. Find your rhythm again.' : feeling === 'Exam is close' ? 'Review one weak topic. Then test yourself.' : 'Pick a free paper. Try your first five questions.';
  const bubble = step === 0 ? feeling === 'Back after a break' ? 'Welcome back. Your books missed you. No guilt, okay?' : feeling === 'Exam is close' ? 'Deep breath. Let’s work on what you can do today.' : 'Big syllabus, tiny first step. We can do that.' : step === 1 ? answer === null ? 'I always mix these up. Want to have a go?' : answer === 1 ? 'Seventeen! You’ve got it. That’s one in the bag.' : 'Close company, different jobs. This one is Article 17.' : ready ? 'There we go. A little plan with your name on it.' : 'A small start beats a perfect plan. Shall we?';

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const background = Array.from(document.body.children).filter((element): element is HTMLElement => element instanceof HTMLElement && !element.contains(dialog.current));
    const inertBefore = background.map(element => element.inert);
    background.forEach(element => { element.inert = true; });
    close.current?.focus();
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') { event.preventDefault(); complete.current(); }
      if (event.key !== 'Tab') return;
      const elements = Array.from(dialog.current?.querySelectorAll<HTMLElement>('button:not(:disabled), [tabindex="0"]') || []);
      const first = elements[0], last = elements[elements.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    }
    document.addEventListener('keydown', onKeyDown);
    return () => { document.body.style.overflow = overflow; background.forEach((element,index) => { element.inert = inertBefore[index]; }); document.removeEventListener('keydown', onKeyDown); if (previous?.isConnected) previous.focus(); };
  }, []);
  useEffect(() => {
    if (previousStep.current !== step) heading.current?.focus();
    previousStep.current = step;
  }, [step]);

  return createPortal(<MotionConfig reducedMotion="user"><div className="wt-backdrop">
    <motion.div ref={dialog} role="dialog" aria-modal="true" aria-labelledby="welcome-heading" className="wt-shell" initial={{opacity:0,y:reduced?0:16}} animate={{opacity:1,y:0}} data-motion={!paused && !reduced ? 'active' : 'paused'}>
      <header className="wt-header"><span><img src="/pwa-192x192.png" alt=""/>ParikshaGPT</span><button ref={close} type="button" className="wt-close" onClick={onComplete} aria-label="Close welcome tour"><X size={19}/></button></header>
      <div className="wt-layout">
        <aside className="wt-art"><span className="wt-margin-note">welcome to the study club <svg viewBox="0 0 90 40" aria-hidden="true"><path d="M5 5q60-12 72 27m-12-9 13 10 1-17" stroke="currentColor" strokeWidth="2" fill="none"/></svg></span><div className="wt-bubble" aria-live="polite">{bubble}</div><div className="wt-character"><StudyBuddy key={`${buddyMood}-${avatar}`} mood={buddyMood} variant={avatar}/></div><div className="wt-club-picker"><span>Pick your study avatar</span><ClubPicker value={avatar} onChange={setAvatar}/></div><div className="wt-club-sticker"><ClubSticker earned={(step===1 && answer===1) || (step===2 && ready)}/></div><span className="wt-scribble" aria-hidden="true"><svg viewBox="0 0 180 55"><path d="M8 37q-15-27 10-30t10 32q-13 25-20-4m21 4q60 15 129-8m-12-6 13 6-9 12" fill="none" stroke="currentColor" strokeWidth="2"/></svg></span><button type="button" className="wt-motion" disabled={!!reduced} aria-label={paused ? 'Play animations' : 'Pause animations'} aria-pressed={paused} onClick={()=>setPaused(!paused)}>{paused || reduced ? <Play size={15}/> : <Pause size={15}/>}</button></aside>
        <section className="wt-copy">
          <div className="wt-eyebrow">Hi {firstName}. Pull up a chair.</div>
          <nav className="wt-progress" aria-label="Welcome tour steps">{stepNames.map((label,index)=><button type="button" key={label} aria-label={label} aria-current={step===index?'step':undefined} onClick={()=>setStep(index)}><span>{index < step ? <Check size={13}/> : index+1}</span></button>)}<small>{stepNames[step]}</small></nav>
          <h2 id="welcome-heading" tabIndex={-1} ref={heading}>{step === 0 ? 'Where are you starting from?' : step === 1 ? 'Let’s wake up those neurons.' : 'That’s enough planning. One small step?'}</h2>
          <p className="wt-intro">{step === 0 ? 'Your exam. Your avatar. Your kind of study day. First attempt or fifth restart, there’s a seat for you here.' : step === 1 ? 'One question. No clock ticking. Getting it wrong is allowed.' : `Your ${exam} preparation doesn’t need a perfect day. It needs a place to begin.`}</p>
          <motion.div key={step} className="wt-interaction" initial={{opacity:0,x:reduced?0:10}} animate={{opacity:1,x:0}} transition={{duration:.2}}>
            {step === 0 ? <><fieldset><legend>I’m preparing for</legend><div className="wt-options">{['UPSC','APPSC','TSPSC','Police exams'].map(item=><button type="button" key={item} aria-pressed={exam===item} onClick={()=>setExam(item)}>{item}{exam===item && <Check size={14}/>}</button>)}</div></fieldset><fieldset><legend>Today, I’m…</legend><div className="wt-feelings">{moods.map((item,index)=><button key={item} type="button" aria-pressed={feeling===item} onClick={()=>setFeeling(item)}><span aria-hidden="true">{['✎','↺','◷'][index]}</span>{item}{feeling===item && <Check size={14}/>}</button>)}</div></fieldset></> : step === 1 ? <div className="wt-question"><span>A quick Polity warm-up · sample question</span><strong>Which Article abolishes untouchability?</strong><div className="wt-options">{['Article 14','Article 17','Article 21'].map((item,index)=><button key={item} type="button" aria-pressed={answer===index} onClick={()=>setAnswer(index)}>{item}{answer!==null && index===1 && <Check size={14}/>}</button>)}</div><p aria-live="polite">{answer===null ? 'Take a guess, or continue when you’re ready.' : 'Article 17 abolishes untouchability. Article 14 is equality; Article 21 protects life and personal liberty.'}</p></div> : <div className="wt-plan"><span>YOUR FIRST LITTLE PLAN</span><strong>{target}</strong><button type="button" aria-pressed={ready} onClick={()=>setReady(!ready)}><span className="wt-checkbox">{ready && <Check size={17}/>}</span>{ready ? 'Okay. I can do this.' : 'That feels doable.'}</button><p>You’ll choose your actual paper in the exam catalog.</p></div>}
          </motion.div>
          <footer className="wt-footer"><button type="button" className="wt-back" disabled={step===0} onClick={()=>setStep(n=>n-1)}><ArrowLeft size={16}/>Back</button><button type="button" className="wt-next" onClick={()=>step===2 ? onComplete() : setStep(n=>n+1)}>{step===2 ? 'Let’s begin' : step===0 ? 'Meet your first question' : 'Make a tiny plan'}<ArrowRight size={16}/></button></footer>
          <p className="wt-footnote">A quick tour. These choices aren’t saved to your account.</p>
        </section>
      </div>
    </motion.div>
  </div></MotionConfig>, document.body);
}
