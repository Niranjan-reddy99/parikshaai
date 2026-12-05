import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, ChevronDown } from 'lucide-react';
import { motion } from 'motion/react';
import { Spinner } from '../../components/ui/Spinner';
import { displayPaperName } from '../../components/papers/paperUtils';
import '../../styles/play/practice-chrome.css';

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
  label: string;
  value: string;
  placeholder: string;
  options: string[];
  onChange: (value: string) => void;
}

/** Pill filter. Teal when a subject or topic is chosen, plain when it shows "All". */
function PracticeFilterDropdown({ label, value, placeholder, options, onChange }: PracticeFilterDropdownProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const active = value !== 'All';
  const selectedLabel = active ? value : placeholder;
  const uniqueOptions = Array.from(new Set(options));

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const handleKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  return (
    <div className="pq-filter" ref={rootRef}>
      <button
        type="button"
        className="pq-filter-trigger"
        data-active={active || undefined}
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-label={`${label}: ${selectedLabel}`}
        onClick={() => setOpen(prev => !prev)}
      >
        <span>{selectedLabel}</span>
        <ChevronDown size={15} aria-hidden="true" />
      </button>
      {open && (
        <div className="pq-filter-menu" role="listbox" aria-label={label}>
          {uniqueOptions.map((option, index) => {
            const selected = option === value;
            return (
              <button
                type="button"
                role="option"
                aria-selected={selected}
                key={`${option}-${index}`}
                className="pq-filter-option"
                data-active={selected || undefined}
                onClick={() => {
                  setOpen(false);
                  if (!selected) onChange(option);
                }}
              >
                <span>{option === 'All' ? placeholder : option}</span>
                {selected && <Check size={14} aria-hidden="true" />}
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
  const knownTotal = practiceLoadProgress.total ?? practiceQueueLength;
  const totalCells = Math.max(knownTotal, practiceQueueLength);
  const showPlus = Boolean(hasMoreQuestions) && knownTotal <= practiceQueueLength;
  // Mixed sessions (Daily 10, bookmarks, ...) carry "::" ids instead of a paper name.
  const title = selectedExamName && !selectedExamName.includes('::') ? displayPaperName(selectedExamName) : 'Practice session';

  return (
    <header className="pq-bar">
      <div className="pq-bar-top">
        <button type="button" className="pq-back" onClick={onBack} aria-label="Back">
          <ArrowLeft size={18} />
        </button>
        <div className="pq-bar-title">
          <small>Practice{selectedYear > 0 ? ` · ${selectedYear}` : ''}</small>
          <h1 title={title}>{title}</h1>
        </div>
        <span className="pq-count" aria-label={`Question ${practiceIndex + 1} of ${totalCells}${showPlus ? ' or more' : ''}`}>
          <b>{practiceIndex + 1}</b>
          <span>/ {totalCells}{showPlus ? '+' : ''}</span>
        </span>
      </div>

      <div className="pq-bar-bottom">
        <div className="pq-progress" role="progressbar" aria-label="Session progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress)}>
          <motion.i initial={{ width: 0 }} animate={{ width: `${Math.max(progress, 1.5)}%` }} transition={{ duration: 0.35 }} />
          {practiceInitLoading && <Spinner size={12} />}
        </div>
        <div className="pq-filters">
          <PracticeFilterDropdown
            label="Subject"
            value={practiceSubject}
            placeholder="All subjects"
            options={['All', ...availableSubjects]}
            onChange={(v) => startPractice(selectedExamName, selectedYear, v, 'All')}
          />
          <PracticeFilterDropdown
            label="Topic"
            value={practiceTopic}
            placeholder="All topics"
            options={['All', ...availableTopics]}
            onChange={(v) => startPractice(selectedExamName, selectedYear, practiceSubject, v)}
          />
        </div>
      </div>
    </header>
  );
}
