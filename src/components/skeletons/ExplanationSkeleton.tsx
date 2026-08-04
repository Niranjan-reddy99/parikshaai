import { C } from '../../lib/tokens';
import { Spinner } from '../ui/Spinner';

export function ExplanationSkeleton() {
  return (
    <div style={{
      background: 'var(--blue-soft)',
      border: '1px solid rgba(37,99,235,0.18)',
      borderRadius: 12,
      padding: '16px 20px',
      marginBottom: 20,
      display: 'flex',
      alignItems: 'flex-start',
      gap: 14,
    }}>
      <div style={{ flexShrink: 0, marginTop: 2 }}>
        <Spinner size={16} color="#2563eb" />
      </div>
      <div>
        <div style={{ fontSize: 12, fontWeight: 700, color: '#2563eb', letterSpacing: '0.05em', textTransform: 'uppercase', marginBottom: 5 }}>
          Loading explanation
        </div>
        <div style={{ fontSize: 13, color: C.textSec, lineHeight: 1.6 }}>
          Checking the saved explanation for this question.
        </div>
      </div>
    </div>
  );
}
