import { Trophy } from 'lucide-react';
import { motion } from 'motion/react';
import { C } from '../../lib/tokens';
import { formatTime } from '../../lib/utils';

interface ResultsScoreHeroProps {
  correct: number;
  wrong: number;
  skipped: number;
  accuracy: number;
  totalQuestions: number;
  scorePct: number;
  timeTaken: number;
  examName: string;
  year: number;
}

export function ResultsScoreHero({
  correct,
  wrong,
  skipped,
  accuracy,
  totalQuestions,
  scorePct,
  timeTaken,
  examName,
  year,
}: ResultsScoreHeroProps) {
  return (
    <motion.div
      className="results-hero"
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      style={{
        background: C.surface,
        border: `1px solid ${C.border}`,
        borderRadius: 20,
        padding: '28px 24px',
        textAlign: 'center',
        marginBottom: 16,
      }}
    >
      <div style={{
        width: 64,
        height: 64,
        borderRadius: 18,
        background: 'var(--blue-soft)',
        border: '2px solid rgba(37,99,235,0.25)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        margin: '0 auto 14px',
      }}>
        <Trophy style={{ width: 34, height: 34, color: '#2563eb' }} />
      </div>

      <div style={{ fontSize: 52, fontWeight: 800, color: C.text, fontFamily: 'var(--font-mono)', lineHeight: 1 }}>
        {correct}<span style={{ fontSize: 26, color: C.textSec }}>/{totalQuestions}</span>
      </div>
      <div style={{ fontSize: 13, color: C.textSec, marginTop: 4, marginBottom: 20 }}>{examName} · {year}</div>

      <div style={{ height: 8, background: C.border, borderRadius: 99, overflow: 'hidden', maxWidth: 440, margin: '0 auto 20px' }}>
        <motion.div
          initial={{ width: 0 }}
          animate={{ width: `${scorePct}%` }}
          transition={{ duration: 1, ease: 'easeOut' }}
          style={{
            height: '100%',
            borderRadius: 99,
            background: scorePct >= 60
              ? 'linear-gradient(90deg, #00af9b, #34d399)'
              : scorePct >= 40
                ? `linear-gradient(90deg, ${C.warn}, #f59e0b)`
                : `linear-gradient(90deg, ${C.danger}, #fb923c)`,
          }}
        />
      </div>

      <div className="results-score-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 8, maxWidth: 560, margin: '0 auto' }}>
        {[
          { label: 'Correct', value: correct, color: '#00af9b' },
          { label: 'Wrong', value: wrong, color: C.danger },
          { label: 'Skipped', value: skipped, color: C.textTert },
          { label: 'Accuracy', value: `${accuracy}%`, color: accuracy >= 60 ? C.accent : accuracy >= 40 ? C.warn : C.danger },
          { label: 'Time', value: formatTime(timeTaken), color: C.blue },
        ].map(({ label, value, color }) => (
          <div key={label} style={{ padding: '10px 6px', background: C.bg, borderRadius: 10, border: `1px solid ${C.border}` }}>
            <p style={{ fontSize: 18, fontWeight: 800, color, fontFamily: 'var(--font-mono)' }}>{value}</p>
            <p style={{ fontSize: 9, color: C.textTert, textTransform: 'uppercase', letterSpacing: '0.06em', marginTop: 2 }}>{label}</p>
          </div>
        ))}
      </div>
    </motion.div>
  );
}
