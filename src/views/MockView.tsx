import React, { useEffect, useState } from 'react';
import { type ExamSession } from '../types';
import { MockBottomDock } from './mock/MockBottomDock';
import { MockQuestionPalette } from './mock/MockQuestionPalette';
import { MockQuestionPanel } from './mock/MockQuestionPanel';
import { MockSubmitConfirmModal } from './mock/MockSubmitConfirmModal';
import { MockTopBar } from './mock/MockTopBar';
import { getMockAnsweredCount, getMockMarkedCount, getMockTimerState, getMockTotalCount } from './mock/mockUtils';
import { Grid3X3 } from 'lucide-react';

interface MockViewProps {
  examSession: ExamSession;
  setExamSession: (s: ExamSession) => void;
  examTimer: number;
  finishExam: () => void;
  loadMoreQuestions: () => void;
  loadingMoreQuestions: boolean;
}

export function MockView({ examSession, setExamSession, examTimer, finishExam, loadMoreQuestions, loadingMoreQuestions }: MockViewProps) {
  const [showSubmitConfirm, setShowSubmitConfirm] = useState(false);
  const [showNavigator, setShowNavigator] = useState(() => {
    try {
      if (typeof window !== 'undefined' && window.matchMedia?.('(max-width: 720px)').matches) {
        localStorage.setItem('mock-navigator-hidden', 'true');
        return false;
      }
      const stored = localStorage.getItem('mock-navigator-hidden');
      if (stored !== null) return stored !== 'true';
      return true;
    } catch {
      return true;
    }
  });

  // Warning on refresh or closing tab
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (examSession && !examSession.isFinished) {
        e.preventDefault();
        e.returnValue = "Are you sure you want to leave? Your exam progress will be lost.";
        return e.returnValue;
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [examSession]);

  const currentQuestion = examSession.questions[examSession.currentIndex];
  const answered = getMockAnsweredCount(examSession.answers);
  const marked = getMockMarkedCount(examSession.markedForReview);
  const loaded = examSession.questions.length;
  const total = getMockTotalCount(examSession.totalCount, loaded);
  const { timerCritical, timerColor } = getMockTimerState(examTimer);
  const isCurrentMarked = !!examSession.markedForReview?.[examSession.currentIndex];

  const selectAnswer = (key: string) =>
    setExamSession({ ...examSession, answers: { ...examSession.answers, [examSession.currentIndex]: key } });

  const toggleMarkForReview = () => {
    const nextMarked = { ...(examSession.markedForReview || {}) };
    if (nextMarked[examSession.currentIndex]) delete nextMarked[examSession.currentIndex];
    else nextMarked[examSession.currentIndex] = true;
    setExamSession({ ...examSession, markedForReview: nextMarked });
  };

  // Marks the current question, then advances — computed as a single state
  // update (not a separate mark call followed by goNext) so the navigation
  // branch doesn't overwrite the mark with a stale pre-mark session object.
  const markForReviewAndNext = () => {
    const markedSession = {
      ...examSession,
      markedForReview: { ...(examSession.markedForReview || {}), [examSession.currentIndex]: true },
    };
    if (examSession.currentIndex < loaded - 1) {
      setExamSession({ ...markedSession, currentIndex: examSession.currentIndex + 1 });
    } else {
      setExamSession(markedSession);
      if (examSession.hasMore && !loadingMoreQuestions) loadMoreQuestions();
    }
  };

  const goTo = (i: number) => {
    setExamSession({ ...examSession, currentIndex: i });
    if (typeof window !== 'undefined' && window.matchMedia?.('(max-width: 720px)').matches) {
      setShowNavigator(false);
    }
  };

  const toggleNavigator = () => {
    setShowNavigator(prev => {
      const next = !prev;
      try {
        localStorage.setItem('mock-navigator-hidden', String(!next));
      } catch {
        // ignore storage failures
      }
      return next;
    });
  };

  const goPrevious = () => {
    if (examSession.currentIndex > 0) goTo(examSession.currentIndex - 1);
  };

  const goNext = () => {
    if (examSession.currentIndex < loaded - 1) {
      goTo(examSession.currentIndex + 1);
      return;
    }
    if (examSession.hasMore && !loadingMoreQuestions) {
      loadMoreQuestions();
    }
  };

  return (
    <div className="mock-exam-shell" style={{ maxWidth: 1100, margin: '0 auto' }}>
      {showSubmitConfirm && (
        <MockSubmitConfirmModal
          answered={answered}
          total={total}
          onConfirm={() => { setShowSubmitConfirm(false); finishExam(); }}
          onCancel={() => setShowSubmitConfirm(false)}
        />
      )}

      <MockTopBar
        examTimer={examTimer}
        timerColor={timerColor}
        timerCritical={timerCritical}
        onSubmit={() => setShowSubmitConfirm(true)}
        onBack={() => setShowSubmitConfirm(true)}
      />

      <div className="mock-navigator-control">
        <button
          type="button"
          className="mock-navigator-toggle"
          onClick={toggleNavigator}
          aria-pressed={showNavigator}
          aria-label={showNavigator ? 'Hide question navigator' : 'Show question navigator'}
        >
          <Grid3X3 style={{ width: 15, height: 15 }} />
          <span>{showNavigator ? 'Close questions' : 'Questions'}</span>
        </button>
      </div>

      {showNavigator && (
        <button
          type="button"
          className="mock-navigator-backdrop"
          aria-label="Close question navigator"
          onClick={() => setShowNavigator(false)}
        />
      )}

      <div className={`mock-layout${showNavigator ? '' : ' mock-layout-navigator-hidden'}`}>
        <div className="mock-main-column">
          <MockQuestionPanel
            question={currentQuestion}
            currentIndex={examSession.currentIndex}
            loadedCount={loaded}
            hasMore={!!examSession.hasMore}
            loadingMoreQuestions={loadingMoreQuestions}
            selectedAnswer={examSession.answers[examSession.currentIndex]}
            isMarkedForReview={isCurrentMarked}
            onSelectAnswer={selectAnswer}
            onPrevious={() => goTo(examSession.currentIndex - 1)}
            onNext={() => goTo(examSession.currentIndex + 1)}
            onToggleMarkForReview={toggleMarkForReview}
            onMarkForReviewAndNext={markForReviewAndNext}
            onLoadMoreQuestions={loadMoreQuestions}
          />
        </div>

        {showNavigator && (
        <div className="mock-sidebar-card">
          <MockQuestionPalette
            loadedCount={examSession.questions.length}
            currentIndex={examSession.currentIndex}
            answered={answered}
            marked={marked}
            total={total}
            answers={examSession.answers}
            markedForReview={examSession.markedForReview}
            hasMore={!!examSession.hasMore}
            loadingMore={loadingMoreQuestions}
            onGoTo={goTo}
            onLoadMore={loadMoreQuestions}
          />
        </div>
        )}
      </div>

      <MockBottomDock
        currentIndex={examSession.currentIndex}
        loadedCount={loaded}
        hasMore={!!examSession.hasMore}
        onPrevious={goPrevious}
        onNext={goNext}
        onToggleNavigator={toggleNavigator}
      />
    </div>
  );
}
