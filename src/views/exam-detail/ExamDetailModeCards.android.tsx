import { Clock3, Lock, Play } from 'lucide-react';
import { StudyBuddy } from '../../components/study/StudyBuddy';

interface ExamDetailModeCardsProps {
  selectedExamName: string;
  selectedYear: number;
  examQuestionCount: number;
  examDuration: string;
  yearLocked: boolean;
  onLockedClick: () => void;
  startPractice: (examName: string, year: number, subject?: string, topic?: string) => void;
  startMockExam: (examName: string, year: number) => void;
}

export function ExamDetailModeCards({
  selectedExamName, selectedYear, examQuestionCount, examDuration,
  yearLocked, onLockedClick, startPractice, startMockExam,
}: ExamDetailModeCardsProps) {
  return (
    <section className="exam-clean-modes">
      <button type="button" onClick={() => yearLocked ? onLockedClick() : startPractice(selectedExamName, selectedYear)}>
        <span className="exam-mode-icon study-mode-avatar" aria-hidden="true"><StudyBuddy mood="thinking" variant={2} /></span>
        <span className="exam-mode-copy"><strong>Practice mode</strong><small>Answers and explanations after every question.</small></span>
        <span className="exam-mode-meta">{examQuestionCount || '—'} questions</span>
        <span className="exam-mode-action">{yearLocked ? <Lock size={14} /> : <Play size={14} fill="currentColor" />}<strong>{yearLocked ? 'Unlock' : 'Start practice'}</strong></span>
      </button>
      <button type="button" onClick={() => yearLocked ? onLockedClick() : startMockExam(selectedExamName, selectedYear)}>
        <span className="exam-mode-icon is-exam study-mode-avatar" aria-hidden="true"><StudyBuddy mood="encourage" /></span>
        <span className="exam-mode-copy"><strong>Exam mode</strong><small>Timed attempt with results shown after submission.</small></span>
        <span className="exam-mode-meta">{examQuestionCount || '—'} questions {examDuration && <><i /> <Clock3 size={12} /> {examDuration}</>}</span>
        <span className="exam-mode-action is-exam">{yearLocked ? <Lock size={14} /> : <Play size={14} fill="currentColor" />}<strong>{yearLocked ? 'Unlock' : 'Start exam'}</strong></span>
      </button>
    </section>
  );
}
