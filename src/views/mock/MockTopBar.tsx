import { ArrowLeft, Clock } from 'lucide-react';
import { C } from '../../lib/tokens';
import { formatTime } from '../../lib/utils';

interface MockTopBarProps {
  examTimer: number;
  timerColor: string;
  timerCritical: boolean;
  onSubmit: () => void;
  onBack?: () => void;
}

export function MockTopBar({
  examTimer,
  timerColor,
  timerCritical,
  onSubmit,
  onBack,
}: MockTopBarProps) {
  return (
    <div className="glass-panel mock-topbar" style={{ borderRadius: 20, marginBottom: 20 }}>
      <div className="mock-topbar-main">
        {onBack && (
          <button
            className="mock-topbar-back"
            onClick={onBack}
            style={{
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              width: 36, height: 36, padding: 0, border: `1px solid ${C.border}`,
              borderRadius: 11, background: C.surface, color: C.text,
              cursor: 'pointer', flexShrink: 0,
            }}
            aria-label="Exit exam"
          >
            <ArrowLeft style={{ width: 17, height: 17 }} />
          </button>
        )}
        <div className="mock-timer-card">
          <div className="mock-timer-ring">
            <Clock style={{ width: 18, height: 18, color: timerColor }} />
          </div>
          <div className="mock-timer-copy">
            <span style={{ fontSize: 22, fontWeight: 800, fontFamily: "var(--font-mono)", color: timerColor, animation: timerCritical ? 'pulse 1s infinite' : 'none' }}>
              {formatTime(examTimer)}
            </span>
            <small>Time Left</small>
          </div>
        </div>

        <button
          className="mock-topbar-submit"
          onClick={onSubmit}
          style={{ padding: '10px 18px', background: C.dangerDim, border: `1px solid ${C.danger}40`, borderRadius: 12, fontSize: 13, fontWeight: 700, color: C.danger, cursor: 'pointer' }}
        >
          Submit Exam
        </button>
      </div>
    </div>
  );
}
