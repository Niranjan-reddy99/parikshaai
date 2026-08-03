import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { ComponentProps } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MockView } from './MockView';
import type { ExamSession, Question } from '../types';

vi.mock('./mock/MockTopBar', () => ({
  MockTopBar: (props: any) => (
    <div data-testid="top-bar">
      <button onClick={props.onSubmit}>mock-submit</button>
      <button onClick={props.onBack}>mock-back</button>
    </div>
  ),
}));
vi.mock('./mock/MockQuestionPanel', () => ({
  MockQuestionPanel: (props: any) => (
    <div data-testid="question-panel">
      <span>{props.question?.question}</span>
      <span data-testid="is-marked">{String(props.isMarkedForReview)}</span>
      <button onClick={() => props.onSelectAnswer('B')}>mock-select-b</button>
      <button onClick={props.onNext}>mock-panel-next</button>
      <button onClick={props.onToggleMarkForReview}>mock-toggle-mark</button>
      <button onClick={props.onMarkForReviewAndNext}>mock-mark-and-next</button>
    </div>
  ),
}));
vi.mock('./mock/MockQuestionPalette', () => ({
  MockQuestionPalette: (props: any) => (
    <div data-testid="question-palette">
      <span data-testid="marked-count">{props.marked}</span>
      <button onClick={() => props.onGoTo(2)}>mock-goto-2</button>
    </div>
  ),
}));
vi.mock('./mock/MockSubmitConfirmModal', () => ({
  MockSubmitConfirmModal: (props: any) => (
    <div data-testid="submit-confirm">
      <button onClick={props.onConfirm}>mock-confirm-submit</button>
      <button onClick={props.onCancel}>mock-cancel-submit</button>
    </div>
  ),
}));
vi.mock('./mock/MockBottomDock', () => ({
  MockBottomDock: (props: any) => (
    <div data-testid="bottom-dock">
      <button onClick={props.onPrevious}>mock-dock-prev</button>
      <button onClick={props.onNext}>mock-dock-next</button>
      <button onClick={props.onToggleNavigator}>mock-toggle-nav</button>
    </div>
  ),
}));

function makeQuestion(overrides: Partial<Question> = {}): Question {
  return {
    id: 'q1', question: 'Question text', options: { A: 'a', B: 'b', C: 'c', D: 'd' },
    answer: 'B', subject: 'Polity', topic: 'T', subtopic: '', difficulty: 'Easy',
    concept: '', type: 'mcq', year: 2023, exam: 'UPSC CSE',
    ...overrides,
  } as Question;
}

function makeSession(overrides: Partial<ExamSession> = {}): ExamSession {
  return {
    questions: [makeQuestion({ id: 'q1' }), makeQuestion({ id: 'q2' }), makeQuestion({ id: 'q3' })],
    currentIndex: 0,
    answers: {},
    startTime: Date.now(),
    duration: 3600,
    isFinished: false,
    examName: 'UPSC CSE',
    year: 2023,
    hasMore: false,
    totalCount: 3,
    ...overrides,
  };
}

function baseProps(overrides: Partial<ComponentProps<typeof MockView>> = {}) {
  return {
    examSession: makeSession(),
    setExamSession: vi.fn(),
    examTimer: 1800,
    finishExam: vi.fn(),
    loadMoreQuestions: vi.fn(),
    loadingMoreQuestions: false,
    ...overrides,
  };
}

function stubMatchMedia(matches: boolean) {
  vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => ({
    matches, media: query, onchange: null,
    addListener: vi.fn(), removeListener: vi.fn(),
    addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn(),
  }) as unknown as MediaQueryList);
}

beforeEach(() => {
  localStorage.clear();
  stubMatchMedia(false); // wide viewport by default -> navigator visible initially
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('MockView main render', () => {
  it('renders the top bar, question panel (with the current question), and palette by default', () => {
    render(<MockView {...baseProps()} />);
    expect(screen.getByTestId('top-bar')).toBeInTheDocument();
    expect(screen.getByTestId('question-panel')).toHaveTextContent('Question text');
    expect(screen.getByTestId('question-palette')).toBeInTheDocument();
    expect(screen.getByTestId('bottom-dock')).toBeInTheDocument();
  });

  it('shows the submit confirmation modal when the top bar submit is clicked, and hides it on cancel', async () => {
    render(<MockView {...baseProps()} />);
    expect(screen.queryByTestId('submit-confirm')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'mock-submit' }));
    expect(screen.getByTestId('submit-confirm')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'mock-cancel-submit' }));
    expect(screen.queryByTestId('submit-confirm')).not.toBeInTheDocument();
  });

  it('the top bar back button also opens the submit confirmation (same handler as submit)', async () => {
    render(<MockView {...baseProps()} />);
    await userEvent.click(screen.getByRole('button', { name: 'mock-back' }));
    expect(screen.getByTestId('submit-confirm')).toBeInTheDocument();
  });

  it('confirming submit calls finishExam and closes the modal', async () => {
    const finishExam = vi.fn();
    render(<MockView {...baseProps({ finishExam })} />);
    await userEvent.click(screen.getByRole('button', { name: 'mock-submit' }));
    await userEvent.click(screen.getByRole('button', { name: 'mock-confirm-submit' }));
    expect(finishExam).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('submit-confirm')).not.toBeInTheDocument();
  });
});

describe('MockView answer selection and navigation', () => {
  it('selecting an answer merges it into examSession.answers for the current question', async () => {
    const setExamSession = vi.fn();
    const session = makeSession({ currentIndex: 1, answers: { 0: 'A' } });
    render(<MockView {...baseProps({ examSession: session, setExamSession })} />);
    await userEvent.click(screen.getByRole('button', { name: 'mock-select-b' }));
    expect(setExamSession).toHaveBeenCalledWith({ ...session, answers: { 0: 'A', 1: 'B' } });
  });

  it('palette onGoTo updates currentIndex', async () => {
    const setExamSession = vi.fn();
    const session = makeSession();
    render(<MockView {...baseProps({ examSession: session, setExamSession })} />);
    await userEvent.click(screen.getByRole('button', { name: 'mock-goto-2' }));
    expect(setExamSession).toHaveBeenCalledWith({ ...session, currentIndex: 2 });
  });

  it('dock previous does nothing at index 0', async () => {
    const setExamSession = vi.fn();
    render(<MockView {...baseProps({ examSession: makeSession({ currentIndex: 0 }), setExamSession })} />);
    await userEvent.click(screen.getByRole('button', { name: 'mock-dock-prev' }));
    expect(setExamSession).not.toHaveBeenCalled();
  });

  it('dock previous moves back one question when not at the start', async () => {
    const setExamSession = vi.fn();
    const session = makeSession({ currentIndex: 2 });
    render(<MockView {...baseProps({ examSession: session, setExamSession })} />);
    await userEvent.click(screen.getByRole('button', { name: 'mock-dock-prev' }));
    expect(setExamSession).toHaveBeenCalledWith({ ...session, currentIndex: 1 });
  });

  it('dock next advances within the loaded set', async () => {
    const setExamSession = vi.fn();
    const session = makeSession({ currentIndex: 0 });
    render(<MockView {...baseProps({ examSession: session, setExamSession })} />);
    await userEvent.click(screen.getByRole('button', { name: 'mock-dock-next' }));
    expect(setExamSession).toHaveBeenCalledWith({ ...session, currentIndex: 1 });
  });

  it('dock next triggers loadMoreQuestions at the end of the loaded set when more are available', async () => {
    const setExamSession = vi.fn();
    const loadMoreQuestions = vi.fn();
    const session = makeSession({ currentIndex: 2, hasMore: true });
    render(<MockView {...baseProps({ examSession: session, setExamSession, loadMoreQuestions })} />);
    await userEvent.click(screen.getByRole('button', { name: 'mock-dock-next' }));
    expect(setExamSession).not.toHaveBeenCalled();
    expect(loadMoreQuestions).toHaveBeenCalledTimes(1);
  });

  it('dock next does nothing at the true end of the exam', async () => {
    const setExamSession = vi.fn();
    const loadMoreQuestions = vi.fn();
    const session = makeSession({ currentIndex: 2, hasMore: false });
    render(<MockView {...baseProps({ examSession: session, setExamSession, loadMoreQuestions })} />);
    await userEvent.click(screen.getByRole('button', { name: 'mock-dock-next' }));
    expect(setExamSession).not.toHaveBeenCalled();
    expect(loadMoreQuestions).not.toHaveBeenCalled();
  });
});

describe('MockView mark for review', () => {
  it('reflects the current question\'s marked state down to the panel and palette count', () => {
    const session = makeSession({ currentIndex: 1, markedForReview: { 1: true } });
    render(<MockView {...baseProps({ examSession: session })} />);
    expect(screen.getByTestId('is-marked')).toHaveTextContent('true');
    expect(screen.getByTestId('marked-count')).toHaveTextContent('1');
  });

  it('toggling mark for review adds the current index without touching answers', async () => {
    const setExamSession = vi.fn();
    const session = makeSession({ currentIndex: 0, answers: { 0: 'A' } });
    render(<MockView {...baseProps({ examSession: session, setExamSession })} />);
    await userEvent.click(screen.getByRole('button', { name: 'mock-toggle-mark' }));
    expect(setExamSession).toHaveBeenCalledWith({ ...session, markedForReview: { 0: true } });
  });

  it('toggling mark for review again removes it (un-marks)', async () => {
    const setExamSession = vi.fn();
    const session = makeSession({ currentIndex: 0, markedForReview: { 0: true, 2: true } });
    render(<MockView {...baseProps({ examSession: session, setExamSession })} />);
    await userEvent.click(screen.getByRole('button', { name: 'mock-toggle-mark' }));
    expect(setExamSession).toHaveBeenCalledWith({ ...session, markedForReview: { 2: true } });
  });

  it('"Mark for Review & Next" marks the current question and advances in a single update', async () => {
    const setExamSession = vi.fn();
    const session = makeSession({ currentIndex: 0, markedForReview: {} });
    render(<MockView {...baseProps({ examSession: session, setExamSession })} />);
    await userEvent.click(screen.getByRole('button', { name: 'mock-mark-and-next' }));
    expect(setExamSession).toHaveBeenCalledTimes(1);
    expect(setExamSession).toHaveBeenCalledWith({
      ...session,
      markedForReview: { 0: true },
      currentIndex: 1,
    });
  });

  it('"Mark for Review & Next" at the loaded end triggers loadMoreQuestions instead of advancing past it', async () => {
    const setExamSession = vi.fn();
    const loadMoreQuestions = vi.fn();
    const session = makeSession({ currentIndex: 2, hasMore: true });
    render(<MockView {...baseProps({ examSession: session, setExamSession, loadMoreQuestions })} />);
    await userEvent.click(screen.getByRole('button', { name: 'mock-mark-and-next' }));
    expect(setExamSession).toHaveBeenCalledWith({ ...session, markedForReview: { 2: true } });
    expect(loadMoreQuestions).toHaveBeenCalledTimes(1);
  });
});

describe('MockView navigator visibility', () => {
  it('defaults to visible on a wide viewport with nothing in localStorage', () => {
    render(<MockView {...baseProps()} />);
    expect(screen.getByTestId('question-palette')).toBeInTheDocument();
  });

  it('starts hidden on a narrow viewport and persists that to localStorage', () => {
    stubMatchMedia(true);
    render(<MockView {...baseProps()} />);
    expect(screen.queryByTestId('question-palette')).not.toBeInTheDocument();
    expect(localStorage.getItem('mock-navigator-hidden')).toBe('true');
  });

  it('respects a previously-stored hidden preference on a wide viewport', () => {
    localStorage.setItem('mock-navigator-hidden', 'true');
    render(<MockView {...baseProps()} />);
    expect(screen.queryByTestId('question-palette')).not.toBeInTheDocument();
  });

  it('toggling the navigator flips visibility and updates localStorage', async () => {
    render(<MockView {...baseProps()} />);
    expect(screen.getByTestId('question-palette')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'mock-toggle-nav' }));
    expect(screen.queryByTestId('question-palette')).not.toBeInTheDocument();
    expect(localStorage.getItem('mock-navigator-hidden')).toBe('true');
  });
});

describe('MockView beforeunload guard', () => {
  it('prevents the default unload behavior while the exam is in progress', () => {
    const addEventListenerSpy = vi.spyOn(window, 'addEventListener');
    render(<MockView {...baseProps({ examSession: makeSession({ isFinished: false }) })} />);
    const handler = addEventListenerSpy.mock.calls.find((call) => call[0] === 'beforeunload')?.[1] as EventListener;
    expect(handler).toBeTruthy();
    const fakeEvent = { preventDefault: vi.fn(), returnValue: '' } as unknown as BeforeUnloadEvent;
    handler(fakeEvent);
    expect(fakeEvent.preventDefault).toHaveBeenCalled();
  });

  it('does not prevent unload once the exam is finished', () => {
    const addEventListenerSpy = vi.spyOn(window, 'addEventListener');
    render(<MockView {...baseProps({ examSession: makeSession({ isFinished: true }) })} />);
    const handler = addEventListenerSpy.mock.calls.find((call) => call[0] === 'beforeunload')?.[1] as EventListener;
    const fakeEvent = { preventDefault: vi.fn(), returnValue: '' } as unknown as BeforeUnloadEvent;
    handler(fakeEvent);
    expect(fakeEvent.preventDefault).not.toHaveBeenCalled();
  });
});
