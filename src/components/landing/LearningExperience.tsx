import { useRef, useState } from 'react';
import { AnimatePresence, motion, useInView, useReducedMotion } from 'motion/react';
import { ArrowRight, BookOpenCheck, CheckCircle2, Lightbulb, Pause, Play, Sparkles, Target } from 'lucide-react';
import { AspirantAvatar } from './LearningIllustrations';
import { StudyBuddy, ClubPicker, ClubSticker, type BuddyMood } from '../study/StudyBuddy';
import './study-desk.css';
import './learning-experience.css';

const CHAPTERS = [
  { label: 'Practice', icon: BookOpenCheck, note: 'One real paper. One focused session.', title: 'Start with what actually appeared.', detail: 'Choose your commission and work through official previous-year questions at your own pace.', cardLabel: 'YOUR NEXT QUESTION', cardTitle: 'A little curiosity goes a long way.', cardDetail: 'Official papers · Topic practice · Timed mocks' },
  { label: 'Understand', icon: Lightbulb, note: 'That “oh, now I get it” moment.', title: 'Turn a mistake into an insight.', detail: 'Review explanations and question patterns, so you understand the reasoning behind the answer.', cardLabel: 'THE LIGHTBULB MOMENT', cardTitle: 'Understand the why. Remember it.', cardDetail: 'Explanations · Patterns · Examiner traps' },
  { label: 'Improve', icon: Target, note: 'Small steps. Stronger preparation.', title: 'Give your next session a direction.', detail: 'Revisit weak topics and saved attempts. Spend your time on the questions that need your attention.', cardLabel: 'YOUR REVISION LOOP', cardTitle: 'A clearer plan for tomorrow.', cardDetail: 'Weak topics · Mistake review · Saved attempts' },
];

export function LearnerAvatars() {
  return <div className="la-learner-row">
    <div className="la-avatar-stack" aria-hidden="true">{[0, 1, 2].map(variant => <span key={variant}><AspirantAvatar variant={variant} /></span>)}</div>
    <div><strong>Different exams. Shared ambition.</strong><span>For UPSC, state PSC & police exam aspirants.</span></div>
  </div>;
}

export function HeroLearningScene({ onTour }: { onTour?: () => void }) {
  const [chapter, setChapter] = useState(0);
  const [paused, setPaused] = useState(false);
  const [answer, setAnswer] = useState<number | null>(null);
  const [revised, setRevised] = useState(false);
  const [hello, setHello] = useState(0);
  const [avatar, setAvatar] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const visible = useInView(ref);
  const reduced = useReducedMotion();
  const current = CHAPTERS[chapter];
  const mood: BuddyMood = chapter === 2 ? revised ? 'celebrate' : 'hello' : chapter === 1 ? 'thinking' : answer === 0 ? 'celebrate' : answer !== null ? 'encourage' : 'hello';
  const message = chapter === 2 ? revised ? 'A plan you can actually finish. I like it.' : 'We don’t need to finish the whole syllabus today.' : chapter === 1 ? 'The trick? Give each Article a little memory hook.' : answer === 0 ? 'You knew that one! Let’s keep going.' : answer !== null ? 'These two are easy to mix up. Let’s untangle them.' : 'Hey, future officer. Got a minute?';
  return <div ref={ref} className="la-hero-experience sd-desk" data-motion={visible && !paused && !reduced ? 'active' : 'paused'}>
    <div className="sd-desk-note"><span>the study club is in session</span><svg viewBox="0 0 85 28" aria-hidden="true"><path d="M2 5q34-7 72 16m-10-13 11 14-19 0" fill="none" stroke="currentColor" strokeWidth="2"/></svg></div>
    <div className="sd-buddy-row">
      <button type="button" className="sd-buddy-button" aria-label="Say hello to your study companion" onClick={() => setHello(n => n + 1)}><StudyBuddy key={`${mood}-${hello}-${avatar}`} mood={mood} variant={avatar}/></button>
      <div className="sd-speech" aria-live="polite"><span>YOUR STUDY CREW</span><p>{hello > 0 && answer === null && chapter === 0 ? 'Hi back! I’ll hold the page. You try the question.' : message}</p></div>
    </div>
    <div className="sd-club-tools"><ClubPicker value={avatar} onChange={setAvatar}/><ClubSticker earned={answer===0 || revised}/></div>
    <div className="sd-notebook">
      <div className="sd-notebook-meta"><span>THE ONE-QUESTION CHALLENGE</span><span>you’re up!</span></div>
      {chapter === 0 ? <>
        <h3>Equality before the law.<br/>Which Article was that again?</h3>
        <div className="sd-answers" role="group" aria-label="Study corner answers">{['Article 14', 'Article 19', 'Article 21'].map((text,index) => <button type="button" key={text} aria-pressed={answer === index} onClick={() => setAnswer(index)} className={answer !== null && index === 0 ? 'sd-answer-correct' : ''}><span>{String.fromCharCode(65+index)}</span>{text}{answer !== null && index === 0 && <CheckCircle2 size={16}/>}</button>)}</div>
        <p className="sd-answer-note" aria-live="polite">{answer === null ? 'No timer. No marks. Just give it a go.' : '14 = equality. 19 = freedoms. 21 = life and liberty.'}</p>
      </> : chapter === 1 ? <>
        <h3>{current.cardTitle}</h3>
        <div className="sd-memory"><span>14</span><div><strong>Equality</strong><p>Before the law. For everyone.</p></div><svg viewBox="0 0 60 35" aria-hidden="true"><path d="M4 22q25-23 50-5m-9-9 10 10-15 4" fill="none" stroke="currentColor" strokeWidth="2"/></svg></div>
        <p className="sd-answer-note">Make a connection, then try the question again.</p>
      </> : <>
        <h3>{current.cardTitle}</h3><p className="sd-answer-note">One thing. Not everything.</p>
        <button type="button" className="sd-todo" aria-pressed={revised} onClick={() => setRevised(!revised)}><span>{revised && <CheckCircle2 size={18}/>}</span><div><strong>Revisit Articles 14, 19 & 21</strong><small>{revised ? 'A small win. That counts.' : 'Your sample revision plan · tap to tick'}</small></div></button>
      </>}
      <div className="sd-page-corner" aria-hidden="true"/>
    </div>
    <div className="la-scene-controls"><div className="la-chapter-buttons" role="group" aria-label="Explore your preparation journey">{CHAPTERS.map(({label},index)=><button key={label} type="button" aria-label={label} aria-pressed={chapter===index} onClick={()=>setChapter(index)}><span>0{index+1}</span>{label}{chapter===index && <motion.i layoutId="hero-chapter-indicator"/>}</button>)}</div><button type="button" className="la-motion-toggle" disabled={!!reduced} aria-label={paused ? 'Play illustration animations' : 'Pause illustration animations'} aria-pressed={paused} onClick={()=>setPaused(!paused)}>{paused || reduced ? <Play size={14}/> : <Pause size={14}/>}</button></div>
    {onTour && <button type="button" className="sd-tour-link" onClick={onTour}>Try the welcome tour <ArrowRight size={15}/></button>}
  </div>;
}

function JourneyPreview({ chapter }: { chapter: number }) {
  return <motion.div className="la-journey-preview" key={chapter} initial={{opacity:0,y:20}} animate={{opacity:1,y:0}} exit={{opacity:0,y:-12}} transition={{duration:.28}}>
    <div className="la-preview-chrome"><span><i/><i/><i/></span><small>Preparation, made purposeful</small><span>Illustrative preview</span></div>
    {chapter === 0 ? <div className="la-paper-preview">
      <span className="la-preview-eyebrow"><BookOpenCheck size={15}/> YOUR PAPER, YOUR PACE</span>
      <h3>Start with one question.</h3><p>Practice mode for understanding.<br/>Exam mode for the real-paper experience.</p>
      <div className="la-paper-stack"><span>OFFICIAL PYQs</span><BookOpenCheck size={40}/><strong>UPSC · APPSC · TSPSC</strong><small>Choose a paper to begin</small><svg viewBox="0 0 100 40" aria-hidden="true"><path d="M8 30Q48 5 89 20m-12-9 13 9-15 6" fill="none" stroke="currentColor" strokeWidth="2"/></svg></div>
    </div> : chapter === 1 ? <div className="la-review-preview">
      <span className="la-preview-eyebrow"><Lightbulb size={15}/> MORE THAN RIGHT OR WRONG</span>
      <h3>The answer is just the start.</h3><div className="la-review-question">Article 14 → Equality before the law</div>
      <div className="la-review-note"><Sparkles size={20}/><div><strong>Connect it to what you know.</strong><p>14 = equality. 19 = freedoms. Recognising the distinction makes the next question easier.</p></div></div>
      <div className="la-pattern-pills"><span>Question pattern</span><span>Concept clarity</span><span>Revision cue</span></div>
    </div> : <div className="la-revision-preview">
      <span className="la-preview-eyebrow"><Target size={15}/> A CLEAR NEXT STEP</span>
      <h3>Make your next session count.</h3><p>A review becomes a plan you can act on.</p>
      {['Revisit your mistakes', 'Practise a weak topic', 'Attempt the next paper'].map((text,index)=><motion.div className="la-revision-row" key={text} initial={{opacity:0,x:15}} animate={{opacity:1,x:0}} transition={{delay:index*.12}}><span>0{index+1}</span><strong>{text}</strong><ArrowRight size={16}/></motion.div>)}
      <div className="la-loop-note">A little more confident. Every time.</div>
    </div>}
    <div className="la-preview-bottom"><span className="la-preview-status"/> Practice → understand → improve</div>
  </motion.div>;
}

export function LearningJourney({ onLogin }: { onLogin: () => void }) {
  const [chapter,setChapter] = useState(0);
  const ref=useRef<HTMLElement>(null);
  const visible=useInView(ref,{once:true,margin:'-60px'});
  return <section ref={ref} className="lp2-section la-journey-section" id="product">
    <div className="lp2-section-inner">
      <div className="lp2-section-head"><div className="lp2-eyebrow">THE SMALL-STEP ADVANTAGE</div><h2 className="lp2-h2">A better study session.<br/><span className="lp2-h1-accent">From start to next step.</span></h2><p className="lp2-section-p">Click through the journey. See how practice turns into progress.</p></div>
      <div className="la-journey-layout">
        <div className="la-journey-steps">
          {CHAPTERS.map((item,index)=><motion.button key={item.label} type="button" className="la-journey-step" aria-pressed={chapter===index} onClick={()=>setChapter(index)} initial={{opacity:0,x:-20}} animate={visible?{opacity:1,x:0}:{}} transition={{duration:.4,delay:index*.12}}>
            <span className="la-step-number">0{index+1}</span><div><small>{item.label}</small><strong>{item.title}</strong><p>{item.detail}</p></div><ArrowRight className="la-step-arrow" size={18}/>
          </motion.button>)}
          <button type="button" className="lp2-btn-primary la-journey-cta" onClick={onLogin}>Find your first paper <ArrowRight size={16}/></button>
        </div>
        <div className="la-journey-canvas"><svg className="la-journey-doodle" viewBox="0 0 500 420" fill="none" aria-hidden="true"><motion.path d="M20 85C-4 22 73-15 110 38m-12-16 13 17-24-1M437 290q75 49 13 100m-1-18 2 19 19-8" stroke="var(--lp-accent)" strokeWidth="2" initial={{pathLength:0}} animate={visible?{pathLength:1}:{}} transition={{duration:1.5,delay:.3}}/><path d="m414 28 5 12 13 3-11 8v14l-11-8-12 4 5-13-8-10 14 1Z" stroke="var(--lp-accent)" strokeWidth="2"/></svg><AnimatePresence mode="wait" initial={false}><JourneyPreview chapter={chapter}/></AnimatePresence></div>
      </div>
    </div>
  </section>;
}
