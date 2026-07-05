import { useRef } from 'react';
import { ArrowLeft, FileText } from 'lucide-react';

interface ExamDetailHeaderProps {
  selectedCommission: string;
  selectedExamType: string;
  selectedExamName: string;
  selectedYear: number;
  examLoading: boolean;
  examQuestionCount: number;
  selectedPaperLabel: string;
  availablePaperCount: number;
  onBack: () => void;
}

export function ExamDetailHeader({
  selectedCommission, selectedExamType, selectedExamName, selectedYear,
  examLoading, examQuestionCount, selectedPaperLabel, availablePaperCount, onBack,
}: ExamDetailHeaderProps) {
  const stableCount = useRef(examQuestionCount);
  if (examQuestionCount > 0) stableCount.current = examQuestionCount;
  const count = stableCount.current || examQuestionCount;

  return (
    <header className="exam-clean-header">
      <button type="button" onClick={onBack} aria-label="Back to papers"><ArrowLeft size={17} /></button>
      <span className="exam-clean-icon"><FileText size={20} /></span>
      <div className="exam-clean-title">
        <span>{selectedCommission} · {selectedYear}</span>
        <h1>{selectedExamName || selectedExamType}</h1>
        <p>{examLoading && !count ? 'Loading questions…' : `${count} questions`} · {selectedPaperLabel}</p>
      </div>
      {availablePaperCount > 1 && <span className="exam-paper-count">{availablePaperCount} papers</span>}
    </header>
  );
}
