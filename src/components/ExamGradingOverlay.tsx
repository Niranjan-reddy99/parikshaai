import { useEffect, useState } from 'react';
import { ClipboardCheck } from 'lucide-react';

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
        background: 'linear-gradient(160deg,#0f172a 0%,#1e3a8a 100%)',
      }}
    >
      <div className="exam-grading-badge">
        <span className="exam-grading-ring" />
        <ClipboardCheck size={32} color="#fff" strokeWidth={2.25} />
      </div>

      <div style={{ textAlign: 'center' }}>
        <div style={{ fontSize: 19, fontWeight: 800, color: '#fff', letterSpacing: '-0.02em', marginBottom: 6 }}>
          Grading your paper
        </div>
        <div className="exam-grading-phase-stack">
          <span key={phaseIndex} className="exam-grading-phase">
            {phases[phaseIndex]}
          </span>
        </div>
      </div>

      <div className="exam-grading-progress-track">
        <span className="exam-grading-progress-bar" />
      </div>

      <div style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.45)', letterSpacing: '0.02em' }}>
        Hang tight — almost there
      </div>
    </div>
  );
}
