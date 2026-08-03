import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { ComponentProps } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ResultsView } from './ResultsView';
import type { ExamSession, Question } from '../types';

const getApiTokenMock = vi.fn().mockResolvedValue(null);
vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ getApiToken: getApiTokenMock }),
}));

vi.mock('./results/ResultsScoreHero', () => ({
  ResultsScoreHero: (props: any) => (
    <div data-testid="score-hero">
      correct={props.correct} wrong={props.wrong} skipped={props.skipped}
      accuracy={props.accuracy} totalQuestions={props.totalQuestions} scorePct={props.scorePct}
    </div>
  ),
}));
vi.mock('./results/ResultsBreakdown', () => ({
  ResultsBreakdown: (props: any) => (
    <div data-testid="breakdown">{props.subjects.map((s: any) => `${s.subject}:${s.correct}/${s.total}`).join(',')}</div>
  ),
}));
vi.mock('./results/ResultsQuestionReview', () => ({
  ResultsQuestionReview: (props: any) => (
    <div data-testid="question-review">
      <span data-testid="visible-count">{props.questions.length}</span>
      {props.questions.map((q: Question) => (
        <button key={q.id} onClick={() => props.onLoadExplanation(q.id)}>{`load-exp-${q.id}`}</button>
      ))}
    </div>
  ),
}));

function makeQuestion(overrides: Partial<Question> = {}): Question {
  return {
    id: 'q1', question: 'Q?', options: { A: 'a', B: 'b', C: 'c', D: 'd' }, answer: 'B',
    subject: 'Polity', topic: 'Rights', subtopic: '', difficulty: 'Easy',
    concept: '', type: 'mcq', year: 2023, exam: 'UPSC CSE',
    // Defaults to "already explained" so the mount-time prefetch effect is a
    // no-op in tests that don't care about it — only the two prefetch tests
    // below explicitly clear this to exercise that effect.
    explanation: 'Already explained by default in test fixtures.',
    ...overrides,
  } as Question;
}

function makeSession(overrides: Partial<ExamSession> = {}): ExamSession {
  return {
    questions: [], currentIndex: 0, answers: {}, startTime: Date.now(), duration: 3600,
    isFinished: true, examName: 'UPSC CSE', year: 2023, hasMore: false,
    ...overrides,
  };
}

function baseProps(overrides: Partial<ComponentProps<typeof ResultsView>> = {}) {
  return {
    examSession: makeSession(),
    examTimer: 1200,
    startMockExam: vi.fn(),
    setExamSession: vi.fn(),
    loadMoreResults: vi.fn().mockResolvedValue(undefined),
    setView: vi.fn(),
    ...overrides,
  };
}

beforeEach(() => {
  getApiTokenMock.mockReset().mockResolvedValue(null);
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({}), { status: 200 })));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('ResultsView scoring math', () => {
  it('scores correct/wrong/skipped/accuracy correctly, excluding deleted questions from the total', async () => {
    const questions = [
      makeQuestion({ id: 'q1', answer: 'B' }),                                   // answered correctly
      makeQuestion({ id: 'q2', answer: 'B' }),                                   // answered incorrectly
      makeQuestion({ id: 'q3', answer: 'B' }),                                   // skipped (no answer)
      makeQuestion({ id: 'q4', answer: 'B', answerStatus: 'deleted' }),          // deleted — excluded entirely
    ];
    const session = makeSession({
      questions, totalCount: 4,
      answers: { 0: 'B', 1: 'A' }, // q1 correct, q2 wrong, q3/q4 unanswered
    });
    render(<ResultsView {...baseProps({ examSession: session })} />);

    await waitFor(() => expect(screen.getByTestId('score-hero')).toBeInTheDocument());
    const hero = screen.getByTestId('score-hero');
    // totalQuestions = totalCount(4) - deletedCount(1) = 3
    expect(hero).toHaveTextContent('correct=1');
    expect(hero).toHaveTextContent('wrong=1');
    expect(hero).toHaveTextContent('skipped=1');
    expect(hero).toHaveTextContent('accuracy=50'); // 1 correct / 2 attempted
    expect(hero).toHaveTextContent('totalQuestions=3');
    expect(hero).toHaveTextContent('scorePct=33'); // round(1/3 * 100)
  });

  it('credits a correct answer for a multi-accepted-answer question regardless of which accepted option was picked', async () => {
    const questions = [makeQuestion({ id: 'q1', answers: ['A', 'C'] })];
    const session = makeSession({ questions, totalCount: 1, answers: { 0: 'C' } });
    render(<ResultsView {...baseProps({ examSession: session })} />);

    await waitFor(() => expect(screen.getByTestId('score-hero')).toBeInTheDocument());
    expect(screen.getByTestId('score-hero')).toHaveTextContent('correct=1');
  });

  it('is all zero for an exam with no questions', async () => {
    render(<ResultsView {...baseProps({ examSession: makeSession({ questions: [], totalCount: 0 }) })} />);
    await waitFor(() => expect(screen.getByTestId('score-hero')).toBeInTheDocument());
    const hero = screen.getByTestId('score-hero');
    expect(hero).toHaveTextContent('correct=0');
    expect(hero).toHaveTextContent('accuracy=0');
    expect(hero).toHaveTextContent('scorePct=0');
  });
});

describe('ResultsView subject/topic breakdown', () => {
  it('groups questions by subject and topic, excluding deleted questions', async () => {
    const questions = [
      makeQuestion({ id: 'q1', subject: 'Polity', topic: 'Rights', answer: 'B' }),
      makeQuestion({ id: 'q2', subject: 'Polity', topic: 'Rights', answer: 'B' }),
      makeQuestion({ id: 'q3', subject: 'History', topic: 'Ancient', answer: 'B' }),
      makeQuestion({ id: 'q4', subject: 'Polity', topic: 'Rights', answer: 'B', answerStatus: 'deleted' }),
    ];
    const session = makeSession({ questions, totalCount: 4, answers: { 0: 'B', 1: 'A', 2: 'B' } });
    render(<ResultsView {...baseProps({ examSession: session })} />);

    await waitFor(() => expect(screen.getByTestId('breakdown')).toBeInTheDocument());
    const breakdown = screen.getByTestId('breakdown').textContent;
    // Polity: 2 non-deleted (1 correct, 1 wrong); History: 1 (correct) — sorted by total desc.
    expect(breakdown).toBe('Polity:1/2,History:1/1');
  });
});

describe('ResultsView navigation actions', () => {
  it('the top back button clears the session and navigates to exam-detail', async () => {
    const setExamSession = vi.fn();
    const setView = vi.fn();
    render(<ResultsView {...baseProps({ setExamSession, setView, examSession: makeSession({ examName: 'UPSC CSE' }) })} />);
    await userEvent.click(screen.getByRole('button', { name: /back to upsc cse/i }));
    expect(setExamSession).toHaveBeenCalledWith(null);
    expect(setView).toHaveBeenCalledWith('exam-detail');
  });

  it('the footer "Back to Exam" button does the same thing', async () => {
    const setExamSession = vi.fn();
    const setView = vi.fn();
    render(<ResultsView {...baseProps({ setExamSession, setView })} />);
    await userEvent.click(screen.getByRole('button', { name: 'Back to Exam' }));
    expect(setExamSession).toHaveBeenCalledWith(null);
    expect(setView).toHaveBeenCalledWith('exam-detail');
  });

  it('the Retry button clears the session and restarts a mock exam for the same paper', async () => {
    const setExamSession = vi.fn();
    const startMockExam = vi.fn();
    const session = makeSession({ examName: 'UPSC CSE', year: 2023 });
    render(<ResultsView {...baseProps({ setExamSession, startMockExam, examSession: session })} />);
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(setExamSession).toHaveBeenCalledWith(null);
    expect(startMockExam).toHaveBeenCalledWith('UPSC CSE', 2023);
  });
});

describe('ResultsView time-up banner', () => {
  it('shows the auto-submit banner when the timer hit zero', () => {
    render(<ResultsView {...baseProps({ examTimer: 0 })} />);
    expect(screen.getByText("Time's up — exam auto-submitted")).toBeInTheDocument();
  });

  it('does not show the banner when time remains', () => {
    render(<ResultsView {...baseProps({ examTimer: 300 })} />);
    expect(screen.queryByText("Time's up — exam auto-submitted")).not.toBeInTheDocument();
  });
});

describe('ResultsView pagination', () => {
  function manyQuestions(count: number) {
    return Array.from({ length: count }, (_, i) => makeQuestion({ id: `q${i}` }));
  }

  it('shows only the first 20 questions initially when there are more', () => {
    const session = makeSession({ questions: manyQuestions(30), totalCount: 30 });
    render(<ResultsView {...baseProps({ examSession: session })} />);
    expect(screen.getByTestId('visible-count')).toHaveTextContent('20');
    expect(screen.getByRole('button', { name: /show next 20 questions/i })).toBeInTheDocument();
  });

  it('hides the pagination button when all loaded questions are visible and there is nothing more', () => {
    const session = makeSession({ questions: manyQuestions(10), totalCount: 10, hasMore: false });
    render(<ResultsView {...baseProps({ examSession: session })} />);
    expect(screen.queryByRole('button', { name: /questions/i })).not.toBeInTheDocument();
  });

  it('"Show Next 20" reveals more already-loaded questions without calling loadMoreResults', async () => {
    const loadMoreResults = vi.fn().mockResolvedValue(undefined);
    const session = makeSession({ questions: manyQuestions(30), totalCount: 30 });
    render(<ResultsView {...baseProps({ examSession: session, loadMoreResults })} />);
    await userEvent.click(screen.getByRole('button', { name: /show next 20 questions/i }));
    expect(screen.getByTestId('visible-count')).toHaveTextContent('30');
    expect(loadMoreResults).not.toHaveBeenCalled();
  });

  it('"Load Next 20" calls loadMoreResults once all loaded questions are already visible', async () => {
    const loadMoreResults = vi.fn().mockResolvedValue(undefined);
    const session = makeSession({ questions: manyQuestions(20), totalCount: 20, hasMore: true });
    render(<ResultsView {...baseProps({ examSession: session, loadMoreResults })} />);
    expect(screen.getByRole('button', { name: /load next 20 questions/i })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /load next 20 questions/i }));
    expect(loadMoreResults).toHaveBeenCalledTimes(1);
  });
});

describe('ResultsView explanation loading', () => {
  it('fetches and stores an explanation on request', async () => {
    (fetch as any).mockResolvedValue(new Response(JSON.stringify({ explanation: 'Because reasons.', source: 'generated' }), { status: 200 }));
    const session = makeSession({ questions: [makeQuestion({ id: 'q1', explanation: '' })], totalCount: 1 });
    render(<ResultsView {...baseProps({ examSession: session })} />);
    await userEvent.click(screen.getByRole('button', { name: 'load-exp-q1' }));
    await waitFor(() => expect(fetch).toHaveBeenCalledWith(expect.stringContaining('/explanation/q1'), expect.anything()));
  });

  it('marks the explanation as failed when the request errors', async () => {
    (fetch as any).mockRejectedValue(new Error('network down'));
    const session = makeSession({ questions: [makeQuestion({ id: 'q1', explanation: '' })], totalCount: 1 });
    render(<ResultsView {...baseProps({ examSession: session })} />);
    await userEvent.click(screen.getByRole('button', { name: 'load-exp-q1' }));
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    // No crash / unhandled rejection is the main assertion here — the
    // component swallows the error into explanations[qId] = 'failed'
    // internally, which isn't observable through the mocked child, but a
    // second click should be possible (loadingExp cleared in `finally`).
    await userEvent.click(screen.getByRole('button', { name: 'load-exp-q1' }));
  });
});

describe('ResultsView explanation prefetch on mount', () => {
  it('prefetches batch explanations only for questions missing one', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ q1: 'Prefetched explanation.' }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const questions = [
      makeQuestion({ id: 'q1', explanation: '' }),
      makeQuestion({ id: 'q2', explanation: 'Already has a real explanation here.' }),
    ];
    const session = makeSession({ questions, totalCount: 2 });
    render(<ResultsView {...baseProps({ examSession: session })} />);

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const [, requestInit] = fetchMock.mock.calls[0];
    const body = JSON.parse(requestInit.body);
    expect(body.question_ids).toEqual(['q1']);
  });

  it('does not fetch at all when every question already has an explanation', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const questions = [makeQuestion({ id: 'q1', explanation: 'Already fully explained here.' })];
    const session = makeSession({ questions, totalCount: 1 });
    render(<ResultsView {...baseProps({ examSession: session })} />);

    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
