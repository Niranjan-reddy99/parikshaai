import React from 'react';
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
}: PracticeSessionSidebarProps) {
  const sessionStats = getPracticeSessionStats(sessionAnswers);
  const totalCells = totalQuestionCount > practiceQueueLength ? totalQuestionCount : practiceQueueLength;

  return (
    <div className="surface-card" style={{ borderRadius: 18, padding: '20px 16px' }}>
      <div style={{ fontSize: 10, fontFamily: "var(--font-mono)", textTransform: 'uppercase', letterSpacing: '0.08em', color: C.textTert, marginBottom: 4 }}>
        Session Navigator
      </div>

      <div style={{ fontSize: 10, fontFamily: "var(--font-mono)", textTransform: 'uppercase', letterSpacing: '0.06em', color: C.textTert, marginBottom: 8, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span>Questions</span>
        <span style={{ color: C.textTert }}>
          {practiceIndex + 1}/{totalCells}{hasMoreQuestions && totalQuestionCount <= practiceQueueLength ? '+' : ''}
        </span>
      </div>

      {hasMoreQuestions && totalCells > practiceQueueLength && (
        <div style={{ fontSize: 10.5, fontWeight: 600, color: 'var(--blue)', marginBottom: 8 }}>
          Q1–{practiceQueueLength} loaded · tap grey to load more
        </div>
      )}

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(5, 1fr)',
          gap: 4,
          marginBottom: 20,
          maxHeight: 220,
          overflowY: 'auto',
          paddingRight: 2,
          scrollbarWidth: 'thin',
          scrollbarColor: 'var(--border) transparent',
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

          if (!isLoaded) {
            background = 'var(--bg-alt)';
            color = 'var(--text-tert, #94a3b8)';
            border = '1px dashed var(--border)';
            opacity = 0.45;
            cursor = loadingMoreQuestions ? 'wait' : 'pointer';
          } else if (isCurrent) {
            background = '#2563eb';
            color = 'white';
            border = '1px solid #2563eb';
          } else if (answerState?.correct) {
            background = 'rgba(52,211,153,0.12)';
            color = '#34D399';
            border = '1px solid rgba(52,211,153,0.25)';
          } else if (answerState && !answerState.correct) {
            background = 'rgba(248,113,113,0.12)';
            color = '#F43F5E';
            border = '1px solid rgba(248,113,113,0.25)';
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
                borderRadius: 6,
                background,
                border,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 11,
                fontFamily: "var(--font-mono)",
                color,
                cursor,
                opacity,
                transition: 'all 0.15s',
              }}
            >
              {index + 1}
            </button>
          );
        })}
      </div>

      <div style={{ height: 1, background: 'var(--border)', margin: '0 0 12px' }} />

      {hasMoreQuestions && totalCells > practiceQueueLength && (
        <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap', alignItems: 'center', fontSize: 10.5 }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <span style={{ width: 10, height: 10, borderRadius: 2, background: 'var(--bg-alt)', border: '1px solid var(--border)', display: 'inline-block', opacity: 0.45 }} />
            <span style={{ color: C.textTert }}>Not loaded ({totalCells - practiceQueueLength})</span>
          </span>
          <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <span style={{ width: 10, height: 10, borderRadius: 2, background: 'var(--bg-alt)', border: '1px solid var(--border)', display: 'inline-block' }} />
            <span style={{ color: C.textTert }}>Unanswered ({practiceQueueLength - (sessionAnswers.filter(Boolean).length)})</span>
          </span>
        </div>
      )}

      <div style={{ fontSize: 10, fontFamily: "var(--font-mono)", textTransform: 'uppercase', letterSpacing: '0.06em', color: C.textTert, marginBottom: 12 }}>
        Session
      </div>

      {[
        { label: 'Correct', value: String(sessionStats.correct), color: '#34D399' },
        { label: 'Incorrect', value: String(sessionStats.incorrect), color: '#F43F5E' },
        { label: 'Accuracy', value: sessionStats.answered > 0 ? `${sessionStats.accuracy}%` : '—', color: '#2563eb' },
        { label: 'XP earned', value: `+${sessionStats.xpEarned}`, color: '#2563eb' },
      ].map((statItem) => (
        <div key={statItem.label} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '5px 0', borderBottom: '1px solid var(--border)', fontSize: 12 }}>
          <span style={{ color: C.textSec }}>{statItem.label}</span>
          <span style={{ fontFamily: "var(--font-mono)", fontWeight: 500, color: statItem.color }}>{statItem.value}</span>
        </div>
      ))}
    </div>
  );
}
