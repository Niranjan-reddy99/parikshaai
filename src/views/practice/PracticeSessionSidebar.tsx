import React from 'react';
import { X, CheckCircle2, XCircle, Target, Zap } from 'lucide-react';
import { C } from '../../lib/tokens';
import { getPracticeSessionStats } from './practiceUtils';

interface PracticeSessionSidebarProps {
  practiceIndex: number;
  practiceQueueLength: number;
  totalQuestionCount: number;
  sessionAnswers: (null | { selected: string; correct: boolean })[];
  activeQuestionRef: React.RefObject<HTMLButtonElement | null>;
  jumpToPracticeQuestion: (index: number) => void;
  hasMoreQuestions?: boolean;
  loadingMoreQuestions?: boolean;
  onLoadMore?: () => void;
  /** Explicit, discoverable way to dismiss the panel — outside-tap still works
   * via the backdrop, but shouldn't be the only way out. */
  onClose?: () => void;
}

export function PracticeSessionSidebar({
  practiceIndex,
  practiceQueueLength,
  totalQuestionCount,
  sessionAnswers,
  activeQuestionRef,
  jumpToPracticeQuestion,
  hasMoreQuestions,
  loadingMoreQuestions,
  onLoadMore,
  onClose,
}: PracticeSessionSidebarProps) {
  const sessionStats = getPracticeSessionStats(sessionAnswers);
  const totalCells = totalQuestionCount > practiceQueueLength ? totalQuestionCount : practiceQueueLength;
  const showMoreBanner = Boolean(hasMoreQuestions) && totalCells > practiceQueueLength;
  const showPlusSuffix = Boolean(hasMoreQuestions) && totalQuestionCount <= practiceQueueLength;

  const statCards = [
    { label: 'Correct', value: String(sessionStats.correct), icon: CheckCircle2, color: '#16a34a', bg: 'rgba(22,163,74,0.1)' },
    { label: 'Incorrect', value: String(sessionStats.incorrect), icon: XCircle, color: '#e11d48', bg: 'rgba(225,29,72,0.1)' },
    { label: 'Accuracy', value: sessionStats.answered > 0 ? `${sessionStats.accuracy}%` : '—', icon: Target, color: '#2563eb', bg: 'rgba(37,99,235,0.1)' },
    { label: 'XP earned', value: `+${sessionStats.xpEarned}`, icon: Zap, color: '#d97706', bg: 'rgba(217,119,6,0.1)' },
  ];

  return (
    <div
      className="surface-card practice-nav-panel"
      style={{ borderRadius: 20, padding: '16px', display: 'flex', flexDirection: 'column', height: '100%' }}
    >
      {/* Header: title + explicit close button — outside-tap also closes, but this
          is the reliable, unambiguous way out so nobody has to guess. */}
      <div
        className="practice-nav-header"
        style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10, marginBottom: 14, flexShrink: 0 }}
      >
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 15.5, fontWeight: 800, color: 'var(--text)', letterSpacing: -0.2, lineHeight: 1.2 }}>
            Session Navigator
          </div>
          <div style={{ fontSize: 12.5, color: C.textTert, fontWeight: 500, marginTop: 2 }}>
            Question {practiceIndex + 1} of {totalCells}{showPlusSuffix ? '+' : ''}
          </div>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close session navigator"
            style={{
              width: 32, height: 32, borderRadius: 10, flexShrink: 0,
              border: '1px solid var(--border)', background: 'var(--bg-alt)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              color: 'var(--text-sec)', cursor: 'pointer',
            }}
          >
            <X style={{ width: 16, height: 16 }} />
          </button>
        )}
      </div>

      <div className="practice-nav-scroll" style={{ flex: 1, minHeight: 0, overflowY: 'auto', paddingRight: 2, scrollbarWidth: 'thin', scrollbarColor: 'var(--border) transparent' }}>
        {showMoreBanner && (
          <div
            className="practice-nav-loaded-banner"
            style={{
              fontSize: 11.5, fontWeight: 600, color: '#2563eb', marginBottom: 12,
              padding: '8px 11px', borderRadius: 11, background: 'rgba(37,99,235,0.08)',
              border: '1px solid rgba(37,99,235,0.16)', lineHeight: 1.4,
            }}
          >
            <div>
              {practiceQueueLength} of {totalCells} questions ready. Grey boxes are still available to load.
            </div>
            {onLoadMore && (
              <button
                type="button"
                onClick={onLoadMore}
                disabled={loadingMoreQuestions}
                style={{
                  marginTop: 8, padding: '6px 9px', borderRadius: 8,
                  border: '1px solid rgba(37,99,235,0.28)', background: 'white',
                  color: '#1d4ed8', fontSize: 11.5, fontWeight: 750,
                  cursor: loadingMoreQuestions ? 'wait' : 'pointer',
                  opacity: loadingMoreQuestions ? 0.65 : 1,
                }}
              >
                {loadingMoreQuestions
                  ? 'Loading questions…'
                  : `Load next questions (${practiceQueueLength + 1}–${Math.min(practiceQueueLength + 20, totalCells)})`}
              </button>
            )}
          </div>
        )}

        <div
          className="practice-nav-grid"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(5, 1fr)',
            gap: 7,
            marginBottom: 16,
          }}
        >
          {Array.from({ length: totalCells }).map((_, index) => {
            const isLoaded = index < practiceQueueLength;
            const answerState = sessionAnswers[index];
            const isCurrent = index === practiceIndex;

            let background: string;
            let color: string;
            let border: string;
            let opacity = 1;
            let cursor = 'pointer';
            let boxShadow = 'none';

            if (!isLoaded) {
              background = 'var(--bg-alt)';
              color = 'var(--text-tert, #94a3b8)';
              border = '1px dashed var(--border)';
              opacity = 0.5;
              cursor = loadingMoreQuestions ? 'wait' : 'pointer';
            } else if (isCurrent) {
              background = '#2563eb';
              color = 'white';
              border = '1px solid #2563eb';
              boxShadow = '0 6px 14px -6px rgba(37,99,235,0.55)';
            } else if (answerState?.correct) {
              background = 'rgba(22,163,74,0.12)';
              color = '#16a34a';
              border = '1px solid rgba(22,163,74,0.25)';
            } else if (answerState && !answerState.correct) {
              background = 'rgba(225,29,72,0.12)';
              color = '#e11d48';
              border = '1px solid rgba(225,29,72,0.25)';
            } else {
              background = 'var(--bg-alt)';
              color = C.textSec;
              border = '1px solid var(--border)';
            }

            return (
              <button
                key={index}
                ref={isCurrent ? activeQuestionRef : undefined}
                title={!isLoaded ? `Q${index + 1} — tap to load` : undefined}
                onClick={() => {
                  if (isLoaded) {
                    jumpToPracticeQuestion(index);
                  } else if (!loadingMoreQuestions && onLoadMore) {
                    onLoadMore();
                  }
                }}
                style={{
                  aspectRatio: '1',
                  borderRadius: 10,
                  background,
                  border,
                  boxShadow,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 12,
                  fontWeight: isCurrent ? 700 : 500,
                  fontFamily: 'var(--font-mono)',
                  color,
                  cursor,
                  opacity,
                  transition: 'transform 0.12s ease, box-shadow 0.12s ease',
                }}
              >
                {index + 1}
              </button>
            );
          })}
        </div>

        {showMoreBanner && (
          <div className="practice-nav-legend" style={{ display: 'flex', gap: 12, marginBottom: 16, flexWrap: 'wrap', alignItems: 'center' }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11, color: C.textTert }}>
              <span style={{ width: 9, height: 9, borderRadius: 3, background: 'var(--bg-alt)', border: '1px dashed var(--border)', display: 'inline-block', opacity: 0.6 }} />
              Not loaded ({totalCells - practiceQueueLength})
            </span>
            <span style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11, color: C.textTert }}>
              <span style={{ width: 9, height: 9, borderRadius: 3, background: 'var(--bg-alt)', border: '1px solid var(--border)', display: 'inline-block' }} />
              Unanswered ({practiceQueueLength - sessionAnswers.filter(Boolean).length})
            </span>
          </div>
        )}

        <div style={{ height: 1, background: 'var(--border)', margin: '2px 0 14px' }} />

        <div
          className="practice-nav-stats-label"
          style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: C.textTert, marginBottom: 10 }}
        >
          This Session
        </div>

        <div className="practice-nav-stats" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          {statCards.map((stat) => {
            const Icon = stat.icon;
            return (
              <div
                key={stat.label}
                style={{
                  display: 'flex', alignItems: 'center', gap: 9,
                  padding: '10px 11px', borderRadius: 13,
                  border: '1px solid var(--border)', background: 'var(--bg-alt)',
                }}
              >
                <div style={{
                  width: 30, height: 30, borderRadius: 9, flexShrink: 0,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  background: stat.bg, color: stat.color,
                }}>
                  <Icon style={{ width: 15, height: 15 }} />
                </div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--text)', fontFamily: 'var(--font-mono)', lineHeight: 1.15 }}>
                    {stat.value}
                  </div>
                  <div style={{ fontSize: 10.5, color: C.textTert, fontWeight: 600, marginTop: 1 }}>
                    {stat.label}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
