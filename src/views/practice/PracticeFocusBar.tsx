import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ChevronDown } from 'lucide-react';
import { motion } from 'motion/react';
import { C } from '../../lib/tokens';
import { Spinner } from '../../components/ui/Spinner';

interface PracticeFocusBarProps {
  practiceIndex: number;
  practiceQueueLength: number;
  progress: number;
  hasMoreQuestions?: boolean;
  practiceInitLoading: boolean;
  practiceInitMessage: string;
  practiceLoadProgress: { loaded: number; total: number | null };
  practiceSubject: string;
  practiceTopic: string;
  availableSubjects: string[];
  availableTopics: string[];
  selectedExamName: string;
  selectedYear: number;
  backViewLabel: string;
  onBack: () => void;
  startPractice: (examName: string, year: number, subject?: string, topic?: string) => void;
}

interface PracticeFilterDropdownProps {
  value: string;
  placeholder: string;
  options: string[];
  onChange: (value: string) => void;
}

function PracticeFilterDropdown({
  value,
  placeholder,
  options,
  onChange,
}: PracticeFilterDropdownProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const selectedLabel = value === 'All' ? placeholder : value;
  const uniqueOptions = Array.from(new Set(options));

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [open]);

  return (
    <div className="practice-filter-dropdown" ref={rootRef} style={{ position: 'relative', minWidth: 128, maxWidth: 150 }}>
      <button
        type="button"
        className="practice-filter-trigger"
        aria-expanded={open}
        onClick={() => setOpen(prev => !prev)}
        style={{
          width: '100%',
          minHeight: 34,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          padding: '7px 10px',
          border: '1px solid var(--border)',
          borderRadius: 10,
          background: 'var(--bg-alt)',
          color: C.textSec,
          cursor: 'pointer',
          fontSize: 11.5,
          fontFamily: 'inherit',
          fontWeight: 650,
        }}
      >
        <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{selectedLabel}</span>
        <ChevronDown style={{ width: 14, height: 14, flexShrink: 0 }} />
      </button>
      {open && (
        <div
          className="practice-filter-menu"
          style={{
            position: 'absolute',
            zIndex: 90,
            top: 'calc(100% + 6px)',
            left: 0,
            right: 0,
            maxHeight: 240,
            overflowY: 'auto',
            padding: 5,
            border: '1px solid var(--border)',
            borderRadius: 12,
            background: 'var(--bg)',
            boxShadow: '0 18px 44px -30px rgba(15,23,42,0.35)',
          }}
        >
          {uniqueOptions.map((option, index) => {
            const active = option === value;
            const label = option === 'All' ? placeholder : option;
            return (
              <button
                type="button"
                key={`${option}-${index}`}
                className="practice-filter-option"
                data-active={active}
                style={{
                  width: '100%',
                  minHeight: 34,
                  display: 'flex',
                  alignItems: 'center',
                  padding: '0 9px',
                  border: 0,
                  borderRadius: 9,
                  background: active ? 'var(--blue-soft)' : 'transparent',
                  color: active ? C.blue : C.textSec,
                  cursor: 'pointer',
                  fontFamily: 'inherit',
                  fontSize: 11.5,
                  fontWeight: active ? 750 : 600,
                  textAlign: 'left',
                }}
                onClick={() => {
                  setOpen(false);
                  if (!active) onChange(option);
                }}
              >
                {label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function PracticeFocusBar({
  practiceIndex,
  practiceQueueLength,
  progress,
  hasMoreQuestions,
  practiceInitLoading,
  practiceLoadProgress,
  practiceSubject,
  practiceTopic,
  availableSubjects,
  availableTopics,
  selectedExamName,
  selectedYear,
  onBack,
  startPractice,
}: PracticeFocusBarProps) {
  const displayName = selectedExamName.length > 34 ? selectedExamName.slice(0, 32) + '…' : selectedExamName;

  return (
    <div
      style={{
        background: 'var(--bg)',
        borderRadius: 18,
        padding: '14px 16px',
        marginBottom: 16,
        border: `1px solid var(--border)`,
        boxShadow: '0 16px 30px -28px rgba(15,23,42,0.18)',
      }}
    >
      {/* Row 1: back + exam name + mode */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12, flexWrap: 'wrap' }}>
        <button
          onClick={onBack}
          style={{
            display: 'flex', alignItems: 'center', gap: 5,
            fontSize: 12, color: C.textSec, cursor: 'pointer',
            background: 'none', border: 'none', padding: 0,
            fontFamily: 'inherit', flexShrink: 0,
          }}
          onMouseEnter={e => (e.currentTarget.style.color = C.text)}
          onMouseLeave={e => (e.currentTarget.style.color = C.textSec)}
        >
          <ArrowLeft style={{ width: 13, height: 13 }} /> Back
        </button>
        <span style={{ width: 1, height: 14, background: 'var(--border)', flexShrink: 0 }} />
        <span style={{ fontSize: 12.5, fontWeight: 600, color: C.text, flex: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {displayName}{selectedYear > 0 ? ` · ${selectedYear}` : ''}
        </span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: 'var(--green)', flexShrink: 0, padding: '4px 9px', borderRadius: 999, background: 'var(--green-soft)', fontWeight: 700 }}>
          <div style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--green)', boxShadow: '0 0 5px rgba(15,159,140,0.35)' }} />
          Practice
        </div>
      </div>

      {/* Row 2: counter + progress bar + filters */}
      <div className="focus-bar-row2" style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <div className="focus-bar-progress-row" style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 140 }}>
          <span style={{ fontSize: 11, fontFamily: "var(--font-mono)", color: C.textTert, flexShrink: 0, whiteSpace: 'nowrap' }}>
            {(() => {
              const knownTotal = practiceLoadProgress.total ?? practiceQueueLength;
              const totalCells = knownTotal > practiceQueueLength ? knownTotal : practiceQueueLength;
              const showPlus = hasMoreQuestions && knownTotal <= practiceQueueLength;
              return <>{practiceIndex + 1}/{totalCells}{showPlus ? '+' : ''}</>;
            })()}
          </span>
          <div className="pl-progress-track" style={{ flex: 1, height: 5, background: 'var(--bg-canvas)', borderRadius: 4, overflow: 'hidden' }}>
            <motion.div
              className="pl-progress-fill"
              style={{ height: '100%', background: '#2563eb', borderRadius: 4 }}
              initial={{ width: 0 }}
              animate={{ width: `${progress}%` }}
              transition={{ duration: 0.3 }}
            />
          </div>
          {practiceInitLoading && (
            <Spinner size={12} color={C.blue} />
          )}
        </div>
        <div className="focus-bar-selects" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginLeft: 'auto' }}>
          {[
            { value: practiceSubject, placeholder: 'All Subjects', options: ['All', ...availableSubjects], onChange: (v: string) => startPractice(selectedExamName, selectedYear, v, 'All') },
            { value: practiceTopic, placeholder: 'All Topics', options: ['All', ...availableTopics], onChange: (v: string) => startPractice(selectedExamName, selectedYear, practiceSubject, v) },
          ].map((sel, i) => (
            <PracticeFilterDropdown
              key={i}
              value={sel.value}
              placeholder={sel.placeholder}
              options={sel.options}
              onChange={sel.onChange}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
