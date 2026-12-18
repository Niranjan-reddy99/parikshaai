import React, { useEffect, useState } from 'react';
import { type ExamSession } from '../types';
import { MockBottomDock } from './mock/MockBottomDock';
import { MockQuestionPalette } from './mock/MockQuestionPalette';
import { MockQuestionPanel } from './mock/MockQuestionPanel';
import { MockSubmitConfirmModal } from './mock/MockSubmitConfirmModal';
import { MockTopBar } from './mock/MockTopBar';
import { getMockAnsweredCount, getMockMarkedCount, getMockTimerState, getMockTotalCount } from './mock/mockUtils';
import '../styles/play/exam.css';

// Below this width the question list opens as a drawer over the exam.
const DRAWER_QUERY = '(max-width: 1099px)';

interface MockViewProps {
  examSession: ExamSession;
  setExamSession: (s: ExamSession) => void;
  examTimer: number;
  finishExam: () => void;
  loadMoreQuestions: () => void;
  loadingMoreQuestions: boolean;
  /** Set when the next questions failed to load; shows a retry message. */
  loadMoreError?: string | null;
}

export function MockView({ examSession, setExamSession, examTimer, finishExam, loadMoreQuestions, loadingMoreQuestions, loadMoreError = null }: MockViewProps) {
  const [showSubmitConfirm, setShowSubmitConfirm] = useState(false);
  const [showNavigator, setShowNavigator] = useState(() => {
    try {
      if (typeof window !== 'undefined' && window.matchMedia?.(DRAWER_QUERY).matches) {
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

  const goTo = (i: number) => {
    setExamSession({ ...examSession, currentIndex: i });
    if (typeof window !== 'undefined' && window.matchMedia?.(DRAWER_QUERY).matches) {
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
    <div className="mk">
      {showSubmitConfirm && (
        <MockSubmitConfirmModal
          answered={answered}
          total={total}
          marked={marked}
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
        examName={examSession.examName}
        year={examSession.year}
        answered={answered}
        total={total}
        navigatorOpen={showNavigator}
        onToggleNavigator={toggleNavigator}
      />

      {showNavigator && (
        <button
          type="button"
          className="mk-backdrop"
          aria-label="Close question list"
          onClick={() => setShowNavigator(false)}
        />
      )}

      <div className="mk-layout" data-nav={showNavigator ? 'open' : undefined}>
        <div className="mk-main">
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
            onLoadMoreQuestions={loadMoreQuestions}
            onSubmit={() => setShowSubmitConfirm(true)}
          />
          {loadMoreError && examSession.hasMore && !loadingMoreQuestions && (
            <div className="mk-load-error" role="alert">
              <span>Could not load the next questions. Check your internet. Your answers are kept.</span>
              <button type="button" onClick={loadMoreQuestions}>Try again</button>
            </div>
          )}
        </div>

        {showNavigator && (
          <aside className="mk-side">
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
              onClose={toggleNavigator}
            />
          </aside>
        )}
      </div>

      <MockBottomDock
        currentIndex={examSession.currentIndex}
        loadedCount={loaded}
        hasMore={!!examSession.hasMore}
        loadingMore={loadingMoreQuestions}
        onPrevious={goPrevious}
        onNext={goNext}
        onToggleNavigator={toggleNavigator}
      />
    </div>
  );
}
