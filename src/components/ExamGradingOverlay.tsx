import { useEffect, useState } from 'react';

interface ExamGradingOverlayProps {
  questionCount: number;
}

function buildPhases(questionCount: number): string[] {
  const qLabel = questionCount > 0 ? `${questionCount} question${questionCount === 1 ? '' : 's'}` : 'your answers';
  return [
    `Submitting ${qLabel}…`,
    'Matching against the answer key…',
    'Calculating your score…',
    'Preparing your analysis…',
  ];
}

export function ExamGradingOverlay({ questionCount }: ExamGradingOverlayProps) {
  const phases = buildPhases(questionCount);
  const [phaseIndex, setPhaseIndex] = useState(0);

  useEffect(() => {
    const iv = setInterval(() => {
      setPhaseIndex((i) => (i + 1 < phases.length ? i + 1 : i));
    }, 950);
    return () => clearInterval(iv);
  }, [phases.length]);

  return (
    <div
      className="exam-grading-overlay"
      role="status"
      aria-live="polite"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1200,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 22,
        padding: 24,
      }}
    >
      <div className="app-boot-logo-wrapper" style={{ marginBottom: 0 }}>
        <img src="/pwa-192x192.png" alt="" aria-hidden="true" className="app-boot-logo" />
        <div className="app-loader-mark app-loader-mark-lg" aria-hidden="true">
          <span />
        </div>
      </div>

      <div style={{ textAlign: 'center' }}>
        <div className="exam-grading-title">Grading your paper</div>
        <div className="exam-grading-phase-stack">
          <span key={phaseIndex} className="exam-grading-phase">
            {phases[phaseIndex]}
          </span>
        </div>
      </div>

      <div className="exam-grading-progress-track">
        <span className="exam-grading-progress-bar" />
      </div>

      <div className="exam-grading-caption">Hang tight — almost there</div>
    </div>
  );
}
