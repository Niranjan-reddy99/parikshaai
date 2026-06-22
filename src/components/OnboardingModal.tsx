import { useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowRight, BarChart3, BookOpenCheck, Brain, CheckCircle2, Layers3, ShieldCheck, Sparkles, Target } from 'lucide-react';

interface OnboardingModalProps {
  userName: string;
  onComplete: () => void;
}

const slides = [
  {
    tone: 'violet',
    icon: Sparkles,
    eyebrow: 'ParikshaGPT',
    title: 'Practice smarter, progress faster.',
    subtitle: 'Master real exam papers with focused practice, saved attempts, and clear next steps.',
    features: [],
    button: 'Next',
  },
  {
    tone: 'teal',
    icon: Layers3,
    eyebrow: 'Practice hub',
    title: 'Everything you need in one place.',
    subtitle: 'Move from official PYQs to topic drills without losing your preparation flow.',
    features: [
      { icon: BookOpenCheck, title: 'Official PYQs', desc: 'Practice paper-wise or topic-wise.' },
      { icon: Brain, title: 'Explanations ready', desc: 'Review concepts without hunting elsewhere.' },
      { icon: Target, title: 'Exam mode', desc: 'Timed tests with attempt history.' },
    ],
    button: 'Next',
  },
  {
    tone: 'amber',
    icon: ShieldCheck,
    eyebrow: 'Progress tracking',
    title: 'Know exactly where you stand.',
    subtitle: 'See your weak areas, repeat mistakes, and what to practice next.',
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

        <div className={`onboarding-visual onboarding-visual-${slide.tone}`}>
          <div className="onboarding-logo-orb">
            <Icon size={42} strokeWidth={2.5} />
          </div>
        </div>

        <div className="onboarding-content">
          <div className="onboarding-eyebrow">
            Hi {firstName}, welcome to {slide.eyebrow}
          </div>
          <h2>{slide.title}</h2>
          <p>{slide.subtitle}</p>

          {slide.features.length > 0 && (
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
          )}

          {slide.features.length === 0 && (
            <div className="onboarding-readiness-path" aria-hidden="true">
              <span>Beginner</span>
              <ArrowRight size={17} />
              <span>Developing</span>
              <ArrowRight size={17} />
              <span>Exam ready</span>
            </div>
          )}
        </div>

        <div className="onboarding-footer">
          <div className="onboarding-dots" aria-label={`Step ${step + 1} of ${slides.length}`}>
            {slides.map((_, index) => (
              <span className={index === step ? 'active' : ''} key={index} />
            ))}
          </div>
          <button className="onboarding-primary" type="button" onClick={handlePrimary}>
            {slide.button}
            <ArrowRight size={20} strokeWidth={2.6} />
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
