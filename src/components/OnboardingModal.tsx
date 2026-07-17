import { useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, ArrowRight, BarChart3, BookOpenCheck, Brain, Check, CheckCircle2, Clock3, FileCheck2, Layers3, ShieldCheck, Sparkles, Target, TrendingUp } from 'lucide-react';

interface OnboardingModalProps {
  userName: string;
  onComplete: () => void;
}

const slides = [
  {
    icon: FileCheck2,
    eyebrow: 'Welcome to ParikshaGPT',
    title: 'Practise what the exam actually asks.',
    subtitle: 'Verified previous-year papers, organised by exam, subject and topic.',
    features: [
      { icon: FileCheck2, title: 'Official PYQs', desc: 'No random question-bank noise' },
      { icon: ShieldCheck, title: 'Verified answers', desc: 'Practise with confidence' },
      { icon: Sparkles, title: 'One paper free', desc: 'Experience it before upgrading' },
    ],
    button: 'Next',
  },
  {
    icon: Layers3,
    eyebrow: 'Attempt flow',
    title: 'Learn now. Test yourself when ready.',
    subtitle: 'Switch between guided practice and timed exam mode without losing your history.',
    features: [
      { icon: BookOpenCheck, title: 'Practice mode', desc: 'Instant answers and explanations' },
      { icon: Clock3, title: 'Exam mode', desc: 'Realistic timer and scoring' },
      { icon: Brain, title: 'One history', desc: 'Every attempt stays connected' },
    ],
    button: 'Next',
  },
  {
    icon: Target,
    eyebrow: 'Today’s focus',
    title: 'Turn every mistake into your next move.',
    subtitle: 'See where marks are slipping and get a focused recommendation for what to revise next.',
    features: [
      { icon: CheckCircle2, title: 'Mistake review', desc: 'Return to every incorrect answer' },
      { icon: BarChart3, title: 'Weak-area insights', desc: 'Know exactly where marks are lost' },
      { icon: Target, title: 'Focused next step', desc: 'Open the right practice set directly' },
    ],
    button: 'Start practice',
  },
];

export function OnboardingModal({ userName, onComplete }: OnboardingModalProps) {
  const [step, setStep] = useState(0);
  const firstName = (userName ?? 'Aspirant').split(' ')[0];
  const slide = slides[step];
  const Icon = slide.icon;
  const isLast = step === slides.length - 1;

  const handlePrimary = () => {
    if (isLast) {
      onComplete();
      return;
    }
    setStep((current) => current + 1);
  };

  const handleBack = () => setStep((current) => Math.max(0, current - 1));

  return createPortal(
    <div className="onboarding-backdrop" role="dialog" aria-modal="true" aria-label="Welcome to ParikshaGPT">
      <div className="onboarding-shell">
        <button className="onboarding-skip" type="button" onClick={onComplete}>
          Skip
        </button>

        <div className="onboarding-brand-row">
          <img src="/pwa-192x192.png" alt="" />
          <span>Pariksha<span>GPT</span></span>
        </div>

        <div className="onboarding-main">
          <div className="onboarding-visual" data-step={step + 1}>
            <div className="onboarding-visual-glow" />
            <div className="onboarding-demo-window">
              <div className="onboarding-demo-topbar">
                <span><i /> Live product preview</span>
                <small>{step + 1}/3</small>
              </div>

              {step === 0 && (
                <div className="onboarding-demo onboarding-demo-paper">
                  <div className="onboarding-demo-paper-head">
                    <span className="onboarding-demo-emblem">AP</span>
                    <div><strong>APPSC Group 1 Prelims</strong><small>2024 · General Studies</small></div>
                    <span className="onboarding-verified"><Check size={11} /> Verified</span>
                  </div>
                  <div className="onboarding-demo-question">
                    <small>Question 42 of 150</small>
                    <strong>Which Article of the Indian Constitution abolishes untouchability?</strong>
                    <div><span>A</span> Article 14</div>
                    <div data-selected="true"><span>B</span> Article 17</div>
                    <div><span>C</span> Article 19</div>
                    <div><span>D</span> Article 21</div>
                  </div>
                  <div className="onboarding-demo-foot"><span>Official PYQ</span><strong>Next question <ArrowRight size={13} /></strong></div>
                </div>
              )}

              {step === 1 && (
                <div className="onboarding-demo onboarding-demo-modes">
                  <div className="onboarding-demo-intro"><span>Choose how you want to practise</span><strong>The same paper. Two useful modes.</strong></div>
                  <div className="onboarding-mode-option" data-active="true">
                    <span><BookOpenCheck size={20} /></span><div><strong>Practice mode</strong><small>Learn with instant explanations</small></div><CheckCircle2 size={18} />
                  </div>
                  <div className="onboarding-mode-option">
                    <span><Clock3 size={20} /></span><div><strong>Exam mode</strong><small>150 questions · 120 minutes</small></div><ArrowRight size={18} />
                  </div>
                  <div className="onboarding-demo-note"><Brain size={15} /><span>Your answers and progress sync automatically.</span></div>
                </div>
              )}

              {step === 2 && (
                <div className="onboarding-demo onboarding-demo-insight">
                  <div className="onboarding-demo-insight-head"><div><small>Your latest session</small><strong>Good progress, {firstName}</strong></div><span><TrendingUp size={15} /> +12%</span></div>
                  <div className="onboarding-demo-score-row">
                    <div className="onboarding-demo-ring"><strong>68%</strong><small>Accuracy</small></div>
                    <div className="onboarding-demo-bars">
                      <div><span>Polity</span><i><b style={{ width: '82%' }} /></i><strong>82%</strong></div>
                      <div><span>Economy</span><i><b style={{ width: '64%' }} /></i><strong>64%</strong></div>
                      <div data-weak="true"><span>Geography</span><i><b style={{ width: '41%' }} /></i><strong>41%</strong></div>
                    </div>
                  </div>
                  <div className="onboarding-demo-recommendation"><span><Target size={18} /></span><div><small>Recommended next</small><strong>Practise Indian Geography</strong></div><ArrowRight size={18} /></div>
                </div>
              )}
            </div>
          </div>

          <div className="onboarding-content">
            <div className="onboarding-eyebrow"><Icon size={14} /> {slide.eyebrow}</div>
            <div className="onboarding-mobile-icon" aria-hidden="true">
              <Icon size={28} strokeWidth={2.2} />
            </div>
            <h2>{slide.title}</h2>
            <p>{slide.subtitle}</p>

            <div className="onboarding-mobile-proof" aria-hidden="true">
              <span>{step + 1}/3</span>
              <strong>{step === 0 ? 'Verified PYQ practice' : step === 1 ? 'Practice + exam mode' : 'Focused progress loop'}</strong>
            </div>

            <div className="onboarding-feature-stack">
              {slide.features.map((feature) => {
                const FeatureIcon = feature.icon;
                return (
                  <div className="onboarding-feature-card" key={feature.title}>
                    <div className="onboarding-feature-icon"><FeatureIcon size={18} strokeWidth={2.3} /></div>
                    <div>
                      <strong>{feature.title}</strong>
                      <span>{feature.desc}</span>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="onboarding-footer">
              <div className="onboarding-progress" aria-label={`Step ${step + 1} of ${slides.length}`}>
                <small>{step + 1} of {slides.length}</small>
                <div className="onboarding-dots">
                  {slides.map((_, index) => (
                    <span className={index === step ? 'active' : ''} key={index} />
                  ))}
                </div>
              </div>
              <div className="onboarding-footer-actions">
                {step > 0 && <button className="onboarding-back" type="button" onClick={handleBack}><ArrowLeft size={17} /> Back</button>}
                <button className="onboarding-primary" type="button" onClick={handlePrimary}>{slide.button}<ArrowRight size={18} strokeWidth={2.6} /></button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
