import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from 'motion/react';
import { ArrowLeft, ArrowRight, Check, CheckCircle2, Clock3, Pause, Play, Sparkles } from 'lucide-react';
import { AspirantAvatar, StudyScene } from './landing/LearningIllustrations';
import './landing/learning-experience.css';
import './onboarding/onboarding-journey.css';

interface OnboardingModalProps { userName: string; onComplete: () => void }
const chapters = [
  { label: 'Find your paper', title: 'Big dreams. One paper to begin.', description: 'Start with verified previous-year papers from your exam. Familiar questions, a clear starting point, and one free paper to explore.', note: 'Your first small step', tip: 'Pick an exam below to try the tour.', badge: 'Official previous-year papers' },
  { label: 'Make it click', title: 'A little practice. A lot more clarity.', description: 'Learn at your pace with answers and explanations, or put yourself to the test with a timed paper. Every attempt stays in your history.', note: 'Find your rhythm', tip: 'Try both modes below.', badge: 'Practice → understand → repeat' },
  { label: 'Keep moving', title: 'Every mistake is a next step.', description: 'Review your attempts, spot weaker topics, and return with a focused plan. Progress starts with knowing what to practise next.', note: 'Small steps add up', tip: 'Try checking off a revision step.', badge: 'A clearer plan for tomorrow' },
];

export function OnboardingModal({ userName, onComplete }: OnboardingModalProps) {
  const [step, setStep] = useState(0);
  const [exam, setExam] = useState('UPSC');
  const [mode, setMode] = useState('Practice');
  const [reviewed, setReviewed] = useState(false);
  const [paused, setPaused] = useState(false);
  const reduced = useReducedMotion();
  const dialog = useRef<HTMLDivElement>(null);
  const primary = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const complete = useRef(onComplete);
  complete.current = onComplete;
  const slide = chapters[step];
  const firstName = userName?.trim().split(/\s+/)[0] || 'Aspirant';

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    primary.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); complete.current(); }
      if (event.key !== 'Tab') return;
      const elements = Array.from(dialog.current?.querySelectorAll<HTMLElement>('button:not(:disabled), [tabindex="0"]') || []);
      const first = elements[0]; const last = elements[elements.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => { document.body.style.overflow = overflow; document.removeEventListener('keydown', onKeyDown); previous?.focus(); };
  }, []);

  const go = (next: number) => { setStep(next); requestAnimationFrame(() => heading.current?.focus()); };
  return createPortal(
    <MotionConfig reducedMotion="user">
      <div className="oj-backdrop">
        <motion.div className="oj-shell" ref={dialog} role="dialog" aria-modal="true" aria-label="Welcome to ParikshaGPT" initial={{ opacity: 0, y: reduced ? 0 : 18 }} animate={{ opacity: 1, y: 0 }}>
          <header className="oj-header"><span className="oj-brand"><img src="/pwa-192x192.png" alt="" />ParikshaGPT</span><button onClick={onComplete} type="button" className="oj-skip">Skip tour <ArrowRight size={15}/></button></header>
          <div className="oj-main">
            <section className="oj-art la-hero-experience" data-motion={paused || reduced ? 'paused' : 'active'} aria-label="Illustrated study journey">
              <div className="oj-handnote"><Sparkles size={17}/>{slide.note}</div>
              <div className="oj-scene"><StudyScene chapter={step}/><span className="oj-sticker"><CheckCircle2 size={16}/>{slide.badge}</span></div>
              <div className="oj-companions"><span className="oj-avatars">{[0, 1, 2].map(variant => <span key={variant}><AspirantAvatar variant={variant}/></span>)}</span><span>Your ambition.<br/><strong>Your own pace.</strong></span></div>
              <button type="button" className="oj-pause" disabled={!!reduced} aria-label={paused ? 'Play animations' : 'Pause animations'} aria-pressed={paused} onClick={() => setPaused(!paused)}>{paused || reduced ? <Play size={16}/> : <Pause size={16}/>}</button>
            </section>
            <section className="oj-content">
              <div className="oj-eyebrow">Hi {firstName} <span>·</span> A quick tour</div>
              <nav className="oj-progress" aria-label="Tour steps">{chapters.map((chapter, index) => <button type="button" key={chapter.label} aria-label={`Step ${index + 1}: ${chapter.label}`} aria-current={index === step ? 'step' : undefined} onClick={() => go(index)}><span>{index < step ? <Check size={13}/> : `0${index + 1}`}</span>{chapter.label}</button>)}</nav>
              <h2 ref={heading} tabIndex={-1}>{slide.title}</h2>
              <p className="oj-description">{slide.description}</p>
              <AnimatePresence mode="wait" initial={false}>
                <motion.div className="oj-demo" key={step} initial={{ opacity: 0, x: reduced ? 0 : 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: reduced ? 0 : -12 }} transition={{ duration: .18 }}>
                  <div className="oj-demo-label"><Sparkles size={14}/>{slide.tip}<small>Demo</small></div>
                  {step === 0 && <><div className="oj-options">{['UPSC', 'APPSC', 'TSPSC'].map(item => <button type="button" key={item} aria-pressed={exam === item} onClick={() => setExam(item)}>{item}{exam === item && <Check size={14}/>}</button>)}</div><div className="oj-paper"><span className="oj-paper-icon">✎</span><div><strong>{exam} · Previous-year papers</strong><span>Choose a paper. Take your first step.</span></div><ArrowRight size={18}/></div></>}
                  {step === 1 && <><div className="oj-options">{['Practice', 'Exam'].map(item => <button type="button" key={item} aria-pressed={mode === item} onClick={() => setMode(item)}>{item === 'Exam' ? <Clock3 size={15}/> : <Sparkles size={15}/>}{item}</button>)}</div><div className="oj-mode" aria-live="polite"><strong>{mode === 'Practice' ? 'Understand the why.' : 'Test your exam rhythm.'}</strong><p>{mode === 'Practice' ? 'See the answer and explanation after each question.' : 'Attempt a timed paper, then review your results.'}</p><span className="oj-demo-line"/><span className="oj-demo-line short"/></div></>}
                  {step === 2 && <><button className="oj-checklist" type="button" aria-pressed={reviewed} onClick={() => setReviewed(!reviewed)}><span className="oj-check">{reviewed && <Check size={16}/>}</span><span><strong>Review a recent mistake</strong><small>{reviewed ? 'One small step, done. Keep going!' : 'Understand what you missed and why.'}</small></span></button><div className="oj-next-task"><span>02</span>Practise a weak topic<ArrowRight size={16}/></div></>}
                </motion.div>
              </AnimatePresence>
              <footer className="oj-footer"><button type="button" className="oj-back" disabled={step === 0} onClick={() => go(step - 1)}><ArrowLeft size={16}/>Back</button><span>{step + 1} / 3</span><button ref={primary} type="button" className="oj-primary" onClick={() => step === 2 ? onComplete() : go(step + 1)}>{step === 2 ? 'Start practice' : 'Continue'}<ArrowRight size={17}/></button></footer>
              <p className="oj-footnote">A tour of the tools. Choose your actual paper after this.</p>
            </section>
          </div>
        </motion.div>
      </div>
    </MotionConfig>, document.body,
  );
}
