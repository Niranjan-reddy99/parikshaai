import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { ComponentProps } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PracticeView } from './PracticeView';
import type { Question } from '../types';

// PracticeView is purely presentational (all state comes in as props) but
// composes several complex child view components not under test here —
// mocked with minimal stand-ins so these tests exercise PracticeView's own
// loading-state selection, banner/sidebar/dock conditionals, and callback
// wiring, not the children's internals.
vi.mock('./practice/PracticeFocusBar', () => ({
  PracticeFocusBar: (props: any) => (
    <div data-testid="focus-bar">
      <button onClick={props.onBack}>mock-back</button>
    </div>
  ),
}));
vi.mock('./practice/PracticeQuestionCard', () => ({
  PracticeQuestionCard: (props: any) => <div data-testid="question-card">{props.question.question}</div>,
}));
vi.mock('./practice/PracticeSessionSidebar', () => ({
  PracticeSessionSidebar: () => <div data-testid="session-sidebar" />,
}));
vi.mock('./practice/PracticeBottomDock', () => ({
  PracticeBottomDock: (props: any) => (
    <div data-testid="bottom-dock">
      <button onClick={props.onNext}>mock-next</button>
    </div>
  ),
}));
vi.mock('../components/skeletons/StableLoadingPanel', () => ({
  StableLoadingPanel: (props: any) => <div data-testid="loading-panel">{props.title}</div>,
}));

function makeQuestion(overrides: Partial<Question> = {}): Question {
  return {
    id: 'q1', question: 'What is the capital of India?',
    options: { A: 'Mumbai', B: 'New Delhi', C: 'Kolkata', D: 'Chennai' }, answer: 'B',
    subject: 'Geography', topic: 'Indian Geography', subtopic: '', difficulty: 'Easy',
    concept: '', type: 'mcq', year: 2023, exam: 'UPSC CSE',
    ...overrides,
  } as Question;
}

function baseProps(overrides: Partial<ComponentProps<typeof PracticeView>> = {}) {
  return {
    practiceQueue: [makeQuestion()],
    practiceIndex: 0,
    practiceAnswered: false,
    practiceSelectedOption: null,
    practiceAnswerLoading: false,
    practiceExplanationLoading: false,
    practiceInitLoading: false,
    practiceInitMessage: '',
    practiceLoadProgress: { loaded: 1, total: 10 },
    practiceSubject: 'All',
    practiceTopic: 'All',
    selectedExamName: 'UPSC CSE',
    selectedExamType: 'Prelims',
    selectedYear: 2023,
    examOutline: null,
    currentPracticeQ: makeQuestion(),
    sessionAnswers: [null],
    handleAnswerSelect: vi.fn(),
    nextPracticeQuestion: vi.fn(),
    prevPracticeQuestion: vi.fn(),
    jumpToPracticeQuestion: vi.fn(),
    startPractice: vi.fn(),
    retryLoadMore: vi.fn(),
    hasMoreQuestions: false,
    loadingMoreQuestions: false,
    loadMoreError: null,
    setView: vi.fn(),
    onFlagQuestion: vi.fn(),
    bookmarkedIds: new Set<string>(),
    onToggleBookmark: vi.fn(),
    backView: 'home' as any,
    ...overrides,
  };
}

function stubInnerWidth(width: number) {
  Object.defineProperty(window, 'innerWidth', { value: width, writable: true, configurable: true });
}

beforeEach(() => {
  stubInnerWidth(1440); // wide viewport by default -> bottom dock hidden
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('PracticeView loading/empty states', () => {
  it('shows the loading panel while the practice set is being prepared', () => {
    render(<PracticeView {...baseProps({ practiceInitLoading: true, practiceQueue: [], currentPracticeQ: null })} />);
    expect(screen.getByTestId('loading-panel')).toHaveTextContent('Preparing practice set');
  });

  it('shows "no questions found" when the queue is empty and not loading', () => {
    const setView = vi.fn();
    render(<PracticeView {...baseProps({ practiceQueue: [], currentPracticeQ: null, setView, backView: 'home' as any })} />);
    expect(screen.getByText('No questions found')).toBeInTheDocument();
  });

  it('the back button in the empty state calls setView with backView', async () => {
    const setView = vi.fn();
    render(<PracticeView {...baseProps({ practiceQueue: [], currentPracticeQ: null, setView, backView: 'commission' as any })} />);
    await userEvent.click(screen.getByRole('button', { name: /back/i }));
    expect(setView).toHaveBeenCalledWith('commission');
  });

  it('shows the "refreshing" state when the queue has items but no current question', () => {
    render(<PracticeView {...baseProps({ practiceQueue: [makeQuestion()], currentPracticeQ: null })} />);
    expect(screen.getByText('Refreshing practice session')).toBeInTheDocument();
  });
});

describe('PracticeView main render', () => {
  it('renders the focus bar, question card, and sidebar when a question is active', () => {
    render(<PracticeView {...baseProps()} />);
    expect(screen.getByTestId('focus-bar')).toBeInTheDocument();
    expect(screen.getByTestId('question-card')).toHaveTextContent('What is the capital of India?');
    expect(screen.getByTestId('session-sidebar')).toBeInTheDocument();
  });

  it('does not render the sidebar when the queue is empty (guarded separately from currentPracticeQ)', () => {
    // Unreachable via the component's own early returns in practice (an
    // empty queue always short-circuits above), but the sidebar's own
    // `practiceQueue.length > 0` guard is real code worth pinning down.
    render(<PracticeView {...baseProps({ practiceQueue: [] })} />);
    expect(screen.queryByTestId('session-sidebar')).not.toBeInTheDocument();
  });

  it('shows a retry banner when loadMoreError is set, and retry calls retryLoadMore', async () => {
    const retryLoadMore = vi.fn();
    render(<PracticeView {...baseProps({ loadMoreError: 'network error', retryLoadMore })} />);
    expect(screen.getByText('Could not load the next set of questions.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(retryLoadMore).toHaveBeenCalledTimes(1);
  });

  it('does not show the error banner when there is no error', () => {
    render(<PracticeView {...baseProps({ loadMoreError: null })} />);
    expect(screen.queryByText('Could not load the next set of questions.')).not.toBeInTheDocument();
  });
});

describe('PracticeView bottom dock + goNext', () => {
  it('shows the bottom dock on a narrow viewport', () => {
    stubInnerWidth(600);
    render(<PracticeView {...baseProps()} />);
    expect(screen.getByTestId('bottom-dock')).toBeInTheDocument();
  });

  it('hides the bottom dock on a wide viewport', () => {
    stubInnerWidth(1440);
    render(<PracticeView {...baseProps()} />);
    expect(screen.queryByTestId('bottom-dock')).not.toBeInTheDocument();
  });

  it('goNext advances to the next question when one is already loaded', async () => {
    stubInnerWidth(600);
    const nextPracticeQuestion = vi.fn();
    const retryLoadMore = vi.fn();
    render(<PracticeView {...baseProps({
      practiceQueue: [makeQuestion({ id: 'q1' }), makeQuestion({ id: 'q2' })],
      practiceIndex: 0,
      nextPracticeQuestion,
      retryLoadMore,
    })} />);
    await userEvent.click(screen.getByRole('button', { name: 'mock-next' }));
    expect(nextPracticeQuestion).toHaveBeenCalledTimes(1);
    expect(retryLoadMore).not.toHaveBeenCalled();
  });

  it('goNext triggers retryLoadMore when at the end of the queue and more are available', async () => {
    stubInnerWidth(600);
    const nextPracticeQuestion = vi.fn();
    const retryLoadMore = vi.fn();
    render(<PracticeView {...baseProps({
      practiceQueue: [makeQuestion({ id: 'q1' })],
      practiceIndex: 0,
      hasMoreQuestions: true,
      loadingMoreQuestions: false,
      nextPracticeQuestion,
      retryLoadMore,
    })} />);
    await userEvent.click(screen.getByRole('button', { name: 'mock-next' }));
    expect(nextPracticeQuestion).not.toHaveBeenCalled();
    expect(retryLoadMore).toHaveBeenCalledTimes(1);
  });

  it('goNext does nothing at the end of the queue when there is nothing more to load', async () => {
    stubInnerWidth(600);
    const nextPracticeQuestion = vi.fn();
    const retryLoadMore = vi.fn();
    render(<PracticeView {...baseProps({
      practiceQueue: [makeQuestion({ id: 'q1' })],
      practiceIndex: 0,
      hasMoreQuestions: false,
      nextPracticeQuestion,
      retryLoadMore,
    })} />);
    await userEvent.click(screen.getByRole('button', { name: 'mock-next' }));
    expect(nextPracticeQuestion).not.toHaveBeenCalled();
    expect(retryLoadMore).not.toHaveBeenCalled();
  });
});
