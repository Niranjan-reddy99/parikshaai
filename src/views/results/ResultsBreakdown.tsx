import React from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { motion } from 'motion/react';
import { C } from '../../lib/tokens';
import { type SubjectRow } from './resultsTypes';

const COLORS = ['#F5A623', '#7C6EF5', '#2BBFFF', '#22c55e', '#FF6B6B', '#FF8C42', '#2dd4bf', '#a78bfa', '#fb7185', '#34d399'];

function pct(correct: number, total: number) {
  return total === 0 ? 0 : Math.round((correct / total) * 100);
}

function accColor(correct: number, total: number) {
  const percentage = pct(correct, total);
  return percentage >= 60 ? '#00af9b' : percentage >= 40 ? C.warn : C.danger;
}

function accBg(correct: number, total: number) {
  const percentage = pct(correct, total);
  return percentage >= 60 ? C.successDim : percentage >= 40 ? C.warnDim : C.dangerDim;
}

function numCell(_value: number | string, color: string): React.CSSProperties {
  return {
    fontSize: 12,
    fontWeight: 700,
    color,
    textAlign: 'center',
    fontFamily: 'var(--font-mono)',
  };
}

interface ResultsBreakdownProps {
  subjects: SubjectRow[];
  expandedSubjects: Set<string>;
  onToggleSubject: (subject: string) => void;
}

export function ResultsBreakdown({
  subjects,
  expandedSubjects,
  onToggleSubject,
}: ResultsBreakdownProps) {
  return (
    <motion.div
      className="results-breakdown-card"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.1 }}
      style={{ background: C.surface, border: `1px solid ${C.border}`, borderRadius: 18, overflow: 'hidden', marginBottom: 16 }}
    >
      <div style={{ padding: '14px 18px', borderBottom: `1px solid ${C.border}` }}>
        <div style={{ fontSize: 13, fontWeight: 700, color: C.text, textTransform: 'uppercase', letterSpacing: '0.06em' }}>Subject & Topic Breakdown</div>
        <div style={{ fontSize: 11, color: C.textTert, marginTop: 2 }}>Tap any subject row to see topic details</div>
      </div>

      <div className="results-breakdown-grid results-breakdown-head" style={{ display: 'grid', gridTemplateColumns: '1fr 48px 48px 48px 48px 80px', padding: '8px 18px', background: C.bg, borderBottom: `1px solid ${C.border}`, gap: 4 }}>
        {['Subject / Topic', 'Total', '✓', '✗', 'Skip', 'Accuracy'].map((heading, index) => (
          <div key={heading} style={{ fontSize: 10, fontWeight: 700, color: C.textTert, textTransform: 'uppercase', letterSpacing: '0.06em', textAlign: index > 0 ? 'center' : 'left' }}>
            {heading}
          </div>
        ))}
      </div>

      {subjects.map((subject, index) => {
        const color = COLORS[index % COLORS.length];
        const isExpanded = expandedSubjects.has(subject.subject);
        const sortedTopics = [...subject.topics].sort((a, b) => b.total - a.total);

        return (
          <div key={subject.subject} style={{ borderBottom: `1px solid ${C.border}` }}>
            <button
              className="results-breakdown-grid results-breakdown-row"
              onClick={() => onToggleSubject(subject.subject)}
              aria-expanded={isExpanded}
              style={{
                width: '100%',
                display: 'grid',
                gridTemplateColumns: '1fr 48px 48px 48px 48px 80px',
                gap: 4,
                padding: '13px 18px',
                background: 'none',
                border: 'none',
                cursor: 'pointer',
                textAlign: 'left',
                alignItems: 'center',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                {isExpanded
                  ? <ChevronDown style={{ width: 13, height: 13, color: C.textTert, flexShrink: 0 }} />
                  : <ChevronRight style={{ width: 13, height: 13, color: C.textTert, flexShrink: 0 }} />}
                <div style={{ width: 10, height: 10, borderRadius: '50%', background: color, flexShrink: 0 }} />
                <span style={{ fontSize: 13, fontWeight: 700, color: C.text }}>{subject.subject}</span>
                {(subject.subject === 'Untagged' || subject.topics.some(topic => topic.topic === 'General')) && (
                  <span style={{ fontSize: 9, padding: '1px 6px', borderRadius: 4, background: C.warnDim, color: C.warn, fontWeight: 700 }}>needs tagging</span>
                )}
              </div>
              <div data-label="Total" style={numCell(subject.total, C.text)}>{subject.total}</div>
              <div data-label="Correct" style={numCell(subject.correct, '#00af9b')}>{subject.correct}</div>
              <div data-label="Wrong" style={numCell(subject.wrong, subject.wrong > 0 ? C.danger : C.textTert)}>{subject.wrong}</div>
              <div data-label="Skipped" style={numCell(subject.skipped, C.textTert)}>{subject.skipped}</div>
              <div data-label="Accuracy" style={{ textAlign: 'center' }}>
                <span style={{ padding: '3px 8px', borderRadius: 6, fontSize: 11, fontWeight: 800, background: accBg(subject.correct, subject.total), color: accColor(subject.correct, subject.total) }}>
                  {pct(subject.correct, subject.total)}%
                </span>
              </div>
            </button>

            {isExpanded && sortedTopics.map(topic => (
              <div
                className="results-breakdown-grid results-breakdown-topic"
                key={topic.topic}
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 48px 48px 48px 48px 80px',
                  gap: 4,
                  padding: '9px 18px 9px 48px',
                  background: C.bg,
                  borderTop: `1px solid ${C.border}`,
                  alignItems: 'center',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <div style={{ width: 4, height: 4, borderRadius: '50%', background: color, opacity: 0.5, flexShrink: 0 }} />
                  <span style={{ fontSize: 12, color: C.textSec, fontWeight: 500 }}>{topic.topic}</span>
                </div>
                <div data-label="Total" style={numCell(topic.total, C.textSec)}>{topic.total}</div>
                <div data-label="Correct" style={numCell(topic.correct, '#00af9b')}>{topic.correct}</div>
                <div data-label="Wrong" style={numCell(topic.wrong, topic.wrong > 0 ? C.danger : C.textTert)}>{topic.wrong}</div>
                <div data-label="Skipped" style={numCell(topic.skipped, C.textTert)}>{topic.skipped}</div>
                <div data-label="Accuracy" style={{ textAlign: 'center' }}>
                  <span style={{ padding: '2px 7px', borderRadius: 5, fontSize: 10, fontWeight: 700, background: accBg(topic.correct, topic.total), color: accColor(topic.correct, topic.total) }}>
                    {pct(topic.correct, topic.total)}%
                  </span>
                </div>
              </div>
            ))}
          </div>
        );
      })}
    </motion.div>
  );
}
