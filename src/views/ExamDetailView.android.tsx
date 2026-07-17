import { useState } from 'react';
import { type CommissionMap, type ExamPaperManifest, type WeightageItem, type View, type ExamSession } from '../types';
import { ExamDetailControls } from './exam-detail/ExamDetailControls.android';
import { ExamDetailHeader } from './exam-detail/ExamDetailHeader.android';
import { ExamDetailModeCards } from './exam-detail/ExamDetailModeCards.android';
import { ExamDetailSubjectBreakdown } from './exam-detail/ExamDetailSubjectBreakdown.android';
import { ExamDetailAttemptHistory } from './exam-detail/ExamDetailAttemptHistory.android';
import {
  getAvailablePapers,
  getAvailableYears,
  getExamDurationLabel,
  getExamInfo,
  getSelectedPaperLabel,
} from './exam-detail/examDetailUtils';

interface ExamDetailViewProps {
  selectedCommission: string;
  selectedExamType: string;
  selectedExamName: string;
  selectedYear: number;
  setSelectedYear: (y: number) => void;
  commissionMap: CommissionMap;
  examPaperManifest: ExamPaperManifest | null;
  examPaperLoading: boolean;
  selectedPaperId: string | null;
  selectedShiftLabel: string | null;
  setSelectedPaperId: (v: string | null) => void;
  setSelectedShiftLabel: (v: string | null) => void;
  weightage: WeightageItem[];
  examQuestionCount: number;
  examLoading: boolean;
  subjectBreakdownLoading: boolean;
  startPractice: (examName: string, year: number, subject?: string, topic?: string) => void;
  startMockExam: (examName: string, year: number) => void;
  browseWithFilters: (subject?: string, topic?: string, subtopic?: string) => void;
  setView: (v: View) => void;
  isLocked: (examName: string, year: number, commission?: string) => boolean;
  onLockedClick: () => void;
  setExamSession: (s: ExamSession | null) => void;
  setExamTimer: (seconds: number) => void;
}

export function ExamDetailView({
  selectedCommission, selectedExamType, selectedExamName, selectedYear, setSelectedYear,
  commissionMap, examPaperManifest, examPaperLoading,
  selectedPaperId, selectedShiftLabel, setSelectedPaperId, setSelectedShiftLabel,
  weightage, examQuestionCount, examLoading, subjectBreakdownLoading,
  startPractice, startMockExam, browseWithFilters, setView,
  isLocked, onLockedClick,
  setExamSession,
  setExamTimer,
}: ExamDetailViewProps) {
  const [expandedSubjects, setExpandedSubjects] = useState<Record<string, boolean>>({});

  const examInfo = getExamInfo(commissionMap, selectedCommission, selectedExamType);
  const availableYears = getAvailableYears(selectedYear, examInfo?.years);
  const examDuration = getExamDurationLabel(examQuestionCount);
  const availablePapers = getAvailablePapers(examPaperManifest);
  const selectedPaperLabel = getSelectedPaperLabel(availablePapers, selectedShiftLabel, selectedPaperId);
  const yearLocked = isLocked(selectedExamName, selectedYear, selectedCommission);

  return (
    <div className="exam-detail-shell">
      <ExamDetailHeader
        selectedCommission={selectedCommission}
        selectedExamType={selectedExamType}
        selectedExamName={selectedExamName}
        selectedYear={selectedYear}
        examLoading={examLoading}
        examQuestionCount={examQuestionCount}
        selectedPaperLabel={selectedPaperLabel}
        availablePaperCount={availablePapers.length}
        onBack={() => setView('commission')}
      />

      <ExamDetailControls
        availableYears={availableYears}
        selectedYear={selectedYear}
        examQuestionCount={examQuestionCount}
        yearCounts={examInfo?.yearCounts}
        selectedCommission={selectedCommission}
        selectedExamName={selectedExamName}
        isLocked={isLocked}
        onLockedClick={onLockedClick}
        setSelectedYear={setSelectedYear}
        examPaperLoading={examPaperLoading}
        availablePapers={availablePapers}
        selectedPaperId={selectedPaperId}
        selectedShiftLabel={selectedShiftLabel}
        setSelectedPaperId={setSelectedPaperId}
        setSelectedShiftLabel={setSelectedShiftLabel}
      />

      <ExamDetailModeCards
        selectedExamName={selectedExamName}
        selectedYear={selectedYear}
        examQuestionCount={examQuestionCount}
        examDuration={examDuration}
        yearLocked={yearLocked}
        onLockedClick={onLockedClick}
        startPractice={startPractice}
        startMockExam={startMockExam}
      />

      <ExamDetailAttemptHistory
        examName={selectedExamName}
        year={selectedYear}
        paperId={selectedPaperId}
        shiftLabel={selectedShiftLabel}
        setExamSession={setExamSession}
        setExamTimer={setExamTimer}
        setView={setView}
      />

      <ExamDetailSubjectBreakdown
        selectedCommission={selectedCommission}
        selectedExamType={selectedExamType}
        selectedYear={selectedYear}
        selectedExamName={selectedExamName}
        weightage={weightage}
        expandedSubjects={expandedSubjects}
        setExpandedSubjects={setExpandedSubjects}
        browseWithFilters={browseWithFilters}
        startPractice={startPractice}
        examLoading={subjectBreakdownLoading}
      />
    </div>
  );
}
