import { useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowRight, BarChart3, BookOpenCheck, Brain, CheckCircle2, Clock3, FileCheck2, Layers3, ShieldCheck, Sparkles, Target } from 'lucide-react';

interface OnboardingModalProps {
  userName: string;
  onComplete: () => void;
}

const slides = [
  {
    icon: FileCheck2,
    eyebrow: 'ParikshaGPT',
    title: 'Start with real exam papers, not random practice.',
    subtitle: 'Choose your commission, attempt verified PYQs, and build a revision loop around the mistakes that actually cost marks.',
    features: [
      { icon: FileCheck2, title: 'Official papers only', desc: 'UPSC, APPSC, TSPSC and police papers after verification.' },
      { icon: ShieldCheck, title: 'One free paper first', desc: 'Explore the workflow before upgrading.' },
    ],
    button: 'Next',
  },
  {
    icon: Layers3,
    eyebrow: 'Attempt flow',
    title: 'Practice mode and exam mode stay connected.',
    subtitle: 'Use topic practice for revision and timed exam mode for paper-level discipline. Your attempt history stays ready for review.',
    features: [
      { icon: BookOpenCheck, title: 'Practice by topic', desc: 'Revise weak subjects without losing paper context.' },
      { icon: Clock3, title: 'Timed mocks', desc: 'Attempt papers closer to real exam conditions.' },
      { icon: Brain, title: 'Explanations ready', desc: 'Review the reason behind every answer.' },
    ],
    button: 'Next',
  },
  {
    icon: Target,
    eyebrow: 'Today’s focus',
    title: 'Know what to fix next after every session.',
    subtitle: 'Your progress page turns attempts into weak subjects, recent mistakes, and a focused next step for the day.',
    features: [
      { icon: CheckCircle2, title: 'Saved attempts', desc: 'Reopen old mocks and analyze mistakes.' },
      { icon: BarChart3, title: 'Subject clarity', desc: 'Track strengths and weak topics.' },
      { icon: Target, title: 'Daily focus', desc: 'A simple target for today’s practice.' },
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

  return createPortal(
    <div className="onboarding-backdrop" role="dialog" aria-modal="true" aria-label="Welcome to ParikshaGPT">
      <div className="onboarding-shell">
        <button className="onboarding-skip" type="button" onClick={onComplete}>
          Skip
        </button>

        <div className="onboarding-main">
          <div className="onboarding-visual">
            <div className="onboarding-brand-row">
              <img src="/pwa-192x192.png" alt="" />
              <span>ParikshaGPT</span>
            </div>
            <div className="onboarding-logo-orb">
              <Icon size={34} strokeWidth={2.4} />
            </div>
            <div className="onboarding-preview-card">
              <span>Today’s Focus</span>
              <strong>Review weak PYQ patterns</strong>
              <p>Start with one short set from your latest weak subject.</p>
            </div>
          </div>

          <div className="onboarding-content">
            <div className="onboarding-eyebrow">
              Hi {firstName} · {slide.eyebrow}
            </div>
            <h2>{slide.title}</h2>
            <p>{slide.subtitle}</p>

            <div className="onboarding-feature-stack">
              {slide.features.map((feature) => {
                const FeatureIcon = feature.icon;
                return (
                  <div className="onboarding-feature-card" key={feature.title}>
                    <div className="onboarding-feature-icon">
                      <FeatureIcon size={21} strokeWidth={2.4} />
                    </div>
                    <div>
                      <strong>{feature.title}</strong>
                      <span>{feature.desc}</span>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="onboarding-readiness-path" aria-hidden="true">
              <span>Choose</span>
              <ArrowRight size={15} />
              <span>Attempt</span>
              <ArrowRight size={15} />
              <span>Review</span>
            </div>

            <div className="onboarding-footer">
              <div className="onboarding-dots" aria-label={`Step ${step + 1} of ${slides.length}`}>
                {slides.map((_, index) => (
                  <span className={index === step ? 'active' : ''} key={index} />
                ))}
              </div>
              <button className="onboarding-primary" type="button" onClick={handlePrimary}>
                {slide.button}
                <ArrowRight size={18} strokeWidth={2.6} />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
