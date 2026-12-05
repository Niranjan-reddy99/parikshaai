import { useRef, useState, type CSSProperties, type ReactNode, type TouchEvent } from 'react';
import {
  ArrowRight, Bot, Check, ChevronLeft, ChevronRight, Clock, Lock, MessageCircle, Plus, Sparkles, Timer,
} from 'lucide-react';
import { Chiluka } from '../../components/mascot/Chiluka';
import { getCommissionEmblemSrc } from '../../lib/displayMeta';
import { PREMIUM_OFFER, PREMIUM_PLANS } from '../../lib/pricing';
import { COMMISSIONS, FAQ_ITEMS, STUDY_NOTES } from './landingData';
import {
  MiniBars, MiniExamChips, MiniOptions, MiniSteps, MiniTags, MiniTimer, MiniWeek, ScoreGauge,
} from './LandingVisuals';

const rise = (i: number) => ({ '--i': i } as CSSProperties);

function SectionHead({ kicker, title, text, id }: { kicker: string; title: ReactNode; text?: string; id: string }) {
  return (
    <div className="ln-head">
      <span className="ln-kicker">{kicker}</span>
      <h2 id={id}>{title}</h2>
      {text && <p>{text}</p>}
    </div>
  );
}

/* ── How it works ─────────────────────────────────────────── */

export function HowItWorks() {
  const steps = [
    { title: 'Pick your exam', text: 'UPSC, APPSC, TSPSC or police SI. Every paper shows its year and source.', visual: <MiniExamChips labels={['UPSC', 'APPSC', 'TSPSC']} />, tone: 'teal' },
    { title: 'Practise real papers', text: 'Answer at your own pace, or sit the whole paper on a timer like the real exam.', visual: <MiniOptions />, tone: 'violet' },
    { title: 'Fix your weak areas', text: 'See which subjects and topics cost you marks, then practise exactly those.', visual: <MiniBars rows={[['Polity', 78, '#22c55e'], ['History', 54, '#f59e0b'], ['Geography', 38, '#f43f5e']]} />, tone: 'amber' },
  ];
  return (
    <section className="ln-section" id="how" aria-labelledby="ln-how-title">
      <div className="ln-inner">
        <SectionHead id="ln-how-title" kicker="How it works" title="Three steps. Every day." />
        <ol className="ln-steps">
          {steps.map((step, i) => (
            <li key={step.title} className="ln-step ln-reveal" data-tone={step.tone} style={rise(i)}>
              <span className="ln-step-no">{i + 1}</span>
              <h3>{step.title}</h3>
              <p>{step.text}</p>
              {step.visual}
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

/* ── Features ─────────────────────────────────────────────── */

export function Features() {
  return (
    <section className="ln-section ln-section-alt" id="features" aria-labelledby="ln-features-title">
      <div className="ln-inner">
        <SectionHead
          id="ln-features-title"
          kicker="Features"
          title="Everything you need to prepare, in one place"
          text="Built around how examiners actually set papers, for every commission we cover."
        />
        <div className="ln-bento">
          <article className="ln-tile ln-tile-wide ln-reveal" data-tone="teal" style={rise(0)}>
            <div className="ln-tile-copy">
              <span className="ln-tile-label">Practice mode</span>
              <h3>Every answer explained, step by step</h3>
              <p>Answer a question, then see the key idea, why the answer is right and why the other options are wrong.</p>
            </div>
            <div className="ln-tile-pair">
              <div><small className="ln-mini-q">Which Article protects life and personal liberty?</small><MiniOptions /></div>
              <MiniSteps />
            </div>
          </article>
          <article className="ln-tile ln-reveal" data-tone="violet" style={rise(1)}>
            <span className="ln-tile-label">Exam mode</span>
            <h3>Sit the full paper, timed</h3>
            <p>A countdown, a question map and mark-for-review, just like exam day.</p>
            <MiniTimer />
          </article>
          <article className="ln-tile ln-reveal" data-tone="green" style={rise(2)}>
            <span className="ln-tile-label">Results</span>
            <h3>See where your marks went</h3>
            <p>Right, wrong and skipped for every subject, with a review of each question.</p>
            <MiniBars rows={[['Economy', 72, '#22c55e'], ['Science', 48, '#f43f5e']]} />
          </article>
          <article className="ln-tile ln-reveal" data-tone="sky" style={rise(3)}>
            <span className="ln-tile-label">Pariksha Score</span>
            <h3>One number for how ready you are</h3>
            <p>From 300 to 900, built only from your own practice. It is not a prediction of your result.</p>
            <div className="ln-mini ln-mini-score" aria-hidden="true"><ScoreGauge value={633} size={96} /><span>On track</span></div>
          </article>
          <article className="ln-tile ln-reveal" data-tone="amber" style={rise(4)}>
            <span className="ln-tile-label">Pattern tags</span>
            <h3>Spot the examiner’s traps</h3>
            <p>Each question is tagged with how it is framed, the trap in it and the skill it needs.</p>
            <MiniTags />
          </article>
          <article className="ln-tile ln-reveal" data-tone="coral" style={rise(5)}>
            <span className="ln-tile-label">Daily 10</span>
            <h3>Ten questions a day, streaks that stick</h3>
            <p>A short daily set keeps you practising, and your week shows how often you showed up.</p>
            <MiniWeek />
          </article>
          <article className="ln-tile ln-reveal" data-tone="violet" style={rise(6)}>
            <span className="ln-tile-label"><Bot size={13} /> Battle</span>
            <h3>Duel ParikshaBot</h3>
            <p>A quick seven-question match against our practice bot. The faster you answer right, the more points you get.</p>
            <div className="ln-mini ln-mini-vs" aria-hidden="true"><b>You</b><span>640 – 520</span><b>Bot</b></div>
          </article>
          <article className="ln-tile ln-reveal" data-tone="teal" style={rise(7)}>
            <span className="ln-tile-label"><Timer size={13} /> Study Hall</span>
            <h3>A focus timer for deep study</h3>
            <p>Pick 25, 50 or 90 minutes and focus. Your study minutes are saved on this device.</p>
            <div className="ln-mini ln-mini-focus" aria-hidden="true"><b>24:59</b><span>Focus</span></div>
          </article>
          <article className="ln-tile ln-tile-strip ln-reveal" data-tone="sky" style={rise(8)}>
            <span className="ln-tile-icon"><MessageCircle size={20} /></span>
            <div>
              <h3>Ask Pariksha AI <em>Premium</em></h3>
              <p>Stuck on a topic? Ask follow-up questions and get a simple explanation.</p>
            </div>
          </article>
        </div>
      </div>
    </section>
  );
}

/* ── Video ────────────────────────────────────────────────── */

export function VideoDemo({ onLogin }: { onLogin: () => void }) {
  return (
    <section className="ln-section" id="demo" aria-labelledby="ln-demo-title">
      <div className="ln-inner ln-demo">
        <div className="ln-demo-copy">
          <span className="ln-kicker">See it in action</span>
          <h2 id="ln-demo-title">A quick look inside ParikshaGPT</h2>
          <p>Watch an official paper turn into focused practice, clear explanations and a next step for revision.</p>
          <ul className="ln-ticks">
            <li><Check size={16} /> Choose an official paper</li>
            <li><Check size={16} /> Practise and check your answers</li>
            <li><Check size={16} /> Find out what to revise next</li>
          </ul>
          <button type="button" className="ln-btn" onClick={onLogin}>Try a free paper <ArrowRight size={17} /></button>
        </div>
        <div className="ln-video">
          <iframe
            src="https://www.youtube.com/embed/6ze4l16_3hA?rel=0"
            title="ParikshaGPT product walkthrough"
            loading="lazy"
            referrerPolicy="strict-origin-when-cross-origin"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowFullScreen
          />
        </div>
      </div>
    </section>
  );
}

/* ── Exams covered ────────────────────────────────────────── */

export function Exams({ questionsFor }: { questionsFor: (key: string) => number }) {
  return (
    <section className="ln-section ln-section-alt" id="commissions" aria-labelledby="ln-exams-title">
      <div className="ln-inner">
        <SectionHead
          id="ln-exams-title"
          kicker="Exams covered"
          title="One plan. Every commission."
          text="No per-exam fees. Every paper we have today, and every paper we add later."
        />
        <ul className="ln-exams">
          {COMMISSIONS.map((c, i) => {
            const count = questionsFor(c.key);
            const emblem = getCommissionEmblemSrc(c.key);
            return (
              <li key={c.key} className="ln-exam ln-reveal" style={{ '--c': c.color, '--i': i } as CSSProperties}>
                <div className="ln-exam-top">
                  <span className="ln-exam-emblem">
                    {emblem ? <img src={emblem} alt="" loading="lazy" /> : <b>{c.label.slice(0, 2)}</b>}
                  </span>
                  {count > 0 && <span className="ln-exam-count">{count.toLocaleString('en-IN')} questions</span>}
                </div>
                <h3>{c.label}</h3>
                <p>{c.full}</p>
                <div className="ln-exam-tags">{c.exams.map(exam => <span key={exam}>{exam}</span>)}</div>
              </li>
            );
          })}
          <li className="ln-exam ln-exam-more ln-reveal" style={rise(COMMISSIONS.length)}>
            <div className="ln-exam-top"><span className="ln-exam-emblem"><Plus size={20} /></span></div>
            <h3>More on the way</h3>
            <p>New commissions are added once their question papers are checked. Subscribers get them at no extra cost.</p>
          </li>
        </ul>
      </div>
    </section>
  );
}

/* ── Free study notes ─────────────────────────────────────── */

export function StudyNotes({ onLogin }: { onLogin: () => void }) {
  const [index, setIndex] = useState(0);
  const touchX = useRef<number | null>(null);
  const note = STUDY_NOTES[index];
  const go = (delta: number) => setIndex(prev => (prev + delta + STUDY_NOTES.length) % STUDY_NOTES.length);
  const onTouchStart = (e: TouchEvent) => { touchX.current = e.touches[0].clientX; };
  const onTouchEnd = (e: TouchEvent) => {
    if (touchX.current === null) return;
    const diff = touchX.current - e.changedTouches[0].clientX;
    if (diff > 40) go(1); else if (diff < -40) go(-1);
    touchX.current = null;
  };

  return (
    <section className="ln-section" id="study-notes" aria-labelledby="ln-notes-title">
      <div className="ln-inner">
        <SectionHead
          id="ln-notes-title"
          kicker="Free study notes"
          title="Revision notes you can finish in 30 minutes"
          text="Colour-coded PDF handbooks for last-minute revision. Free when you sign in."
        />
        <div className="ln-notes-bar">
          <div className="ln-notes-chips" role="tablist" aria-label="Study notes">
            {STUDY_NOTES.map((item, i) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={i === index}
                className="ln-chip"
                data-on={i === index || undefined}
                onClick={() => setIndex(i)}
              >
                {item.chip}{!item.available && <small>Soon</small>}
              </button>
            ))}
          </div>
          <div className="ln-notes-arrows">
            <span>{index + 1} / {STUDY_NOTES.length}</span>
            <button type="button" onClick={() => go(-1)} aria-label="Previous notes"><ChevronLeft size={18} /></button>
            <button type="button" onClick={() => go(1)} aria-label="Next notes"><ChevronRight size={18} /></button>
          </div>
        </div>
        <article className="ln-note" style={{ '--tone': note.tone } as CSSProperties} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd} key={note.id}>
          <div className="ln-note-cover">
            <img src={note.coverImage} alt={`Cover of ${note.title}`} loading="lazy" />
            <span>{note.available ? 'Free PDF' : 'Coming soon'}</span>
          </div>
          <div className="ln-note-copy">
            <span className="ln-note-cat">{note.category} · {note.stats}</span>
            <h3>{note.title}</h3>
            <p>{note.description}</p>
            <ul className="ln-ticks">
              {note.points.map(point => <li key={point}><Check size={16} /> {point}</li>)}
            </ul>
            {note.available ? (
              <>
                <button type="button" className="ln-btn" onClick={onLogin}><Lock size={16} /> Sign in to download free</button>
                <small className="ln-note-hint">Sign in with Google and the PDF unlocks straight away.</small>
              </>
            ) : (
              <>
                <button type="button" className="ln-btn ln-btn-ghost" disabled><Clock size={16} /> Coming soon</button>
                <small className="ln-note-hint">Still being written. Swipe to see the notes you can download now.</small>
              </>
            )}
          </div>
        </article>
      </div>
    </section>
  );
}

/* ── Pricing ──────────────────────────────────────────────── */

export function Pricing({ onLogin, onUpgrade, features }: { onLogin: () => void; onUpgrade: () => void; features: string[] }) {
  const half = PREMIUM_PLANS.half_yearly;
  const year = PREMIUM_PLANS.yearly;
  const freeFeatures = ['One full paper for every commission', 'Practice mode and exam mode for those papers', 'Up to 100 bookmarks', 'Sprint, the free daily brain game'];
  return (
    <section className="ln-section ln-section-alt" id="pricing" aria-labelledby="ln-pricing-title">
      <div className="ln-inner">
        <SectionHead
          id="ln-pricing-title"
          kicker="Pricing"
          title="Start free. Unlock everything when you’re ready."
          text={`${PREMIUM_OFFER.label}: ${PREMIUM_OFFER.discount} while early seats last. No per-paper charges.`}
        />
        <div className="ln-plans">
          <article className="ln-plan ln-reveal" style={rise(0)}>
            <span className="ln-plan-name">Free</span>
            <div className="ln-plan-price"><b>₹0</b><small>forever</small></div>
            <p className="ln-plan-note">Try real papers before you pay anything.</p>
            <button type="button" className="ln-btn ln-btn-ghost" onClick={onLogin}>Start free</button>
            <ul className="ln-plan-list">{freeFeatures.map(f => <li key={f}><Check size={15} /> {f}</li>)}</ul>
          </article>
          <article className="ln-plan ln-reveal" style={rise(1)}>
            <span className="ln-plan-name">{half.label} <em>{half.discountLabel}</em></span>
            <div className="ln-plan-price"><s>{half.originalPrice}</s><b>{half.price}</b><small>{half.subtext}</small></div>
            <p className="ln-plan-note">{half.savings} · all commissions included</p>
            <button type="button" className="ln-btn" onClick={onUpgrade}>{half.cta}</button>
            <p className="ln-plan-same">Everything in Premium, for 6 months.</p>
          </article>
          <article className="ln-plan ln-plan-best ln-reveal" style={rise(2)}>
            <span className="ln-plan-flag">Best value</span>
            <span className="ln-plan-name">{year.label} <em>{year.discountLabel}</em></span>
            <div className="ln-plan-price"><s>{year.originalPrice}</s><b>{year.price}</b><small>for 12 months</small></div>
            <p className="ln-plan-note">{year.savings} · all commissions included</p>
            <button type="button" className="ln-btn ln-btn-violet" onClick={onUpgrade}>{year.cta} <ArrowRight size={16} /></button>
            <p className="ln-plan-same">Everything in Premium, for 12 months.</p>
          </article>
        </div>
        <div className="ln-includes ln-reveal" style={rise(3)}>
          <h3><Sparkles size={18} /> Premium includes</h3>
          <ul className="ln-plan-list">{features.map(f => <li key={f}><Check size={15} /> {f}</li>)}</ul>
        </div>
      </div>
    </section>
  );
}

/* ── FAQ ──────────────────────────────────────────────────── */

export function Faq() {
  return (
    <section className="ln-section" id="faq" aria-labelledby="ln-faq-title">
      <div className="ln-inner ln-faq-wrap">
        <SectionHead id="ln-faq-title" kicker="FAQ" title="Questions students ask" />
        <div className="ln-faq">
          {FAQ_ITEMS.map(item => (
            <details key={item.q} className="ln-faq-item">
              <summary>{item.q}<span aria-hidden="true"><Plus size={16} /></span></summary>
              <p>{item.a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ── Closing call to action ───────────────────────────────── */

export function FinalCta({ onLogin }: { onLogin: () => void }) {
  return (
    <section className="ln-section ln-cta-wrap" aria-labelledby="ln-cta-title">
      <div className="ln-inner">
        <div className="ln-cta">
          <Chiluka mood="cheer" size={110} className="ln-cta-mascot" />
          <div className="ln-cta-copy">
            <h2 id="ln-cta-title">Stop guessing. Practise what actually comes in the exam.</h2>
            <p>Real papers, real patterns, every commission. Start with a free paper today.</p>
            <div className="ln-cta-actions">
              <button type="button" className="ln-btn ln-btn-light" onClick={onLogin}>Start free <ArrowRight size={17} /></button>
              <span><Sparkles size={14} /> No card needed for the free plan</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
