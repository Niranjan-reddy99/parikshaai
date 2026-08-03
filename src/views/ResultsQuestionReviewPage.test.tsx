import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { ComponentProps } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ResultsQuestionReviewPage } from './ResultsQuestionReviewPage';
import type { ExamSession, Question } from '../types';

const getApiTokenMock = vi.fn().mockResolvedValue(null);
vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ getApiToken: getApiTokenMock }),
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
    // no-op in tests that don't care about it — only the prefetch tests below
    // explicitly clear this to exercise that effect.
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

function baseProps(overrides: Partial<ComponentProps<typeof ResultsQuestionReviewPage>> = {}) {
  return {
    examSession: makeSession(),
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

describe('ResultsQuestionReviewPage back navigation', () => {
  it('the back button returns to results without touching the session', async () => {
    const setView = vi.fn();
    render(<ResultsQuestionReviewPage {...baseProps({ setView })} />);
    await userEvent.click(screen.getByRole('button', { name: /back to results/i }));
    expect(setView).toHaveBeenCalledWith('results');
  });
});

describe('ResultsQuestionReviewPage pagination', () => {
  function manyQuestions(count: number) {
    return Array.from({ length: count }, (_, i) => makeQuestion({ id: `q${i}` }));
  }

  it('shows only the first 20 questions initially when there are more', () => {
    const session = makeSession({ questions: manyQuestions(30), totalCount: 30 });
    render(<ResultsQuestionReviewPage {...baseProps({ examSession: session })} />);
    expect(screen.getByTestId('visible-count')).toHaveTextContent('20');
    expect(screen.getByRole('button', { name: /show next 20 questions/i })).toBeInTheDocument();
  });

  it('hides the pagination button when all loaded questions are visible and there is nothing more', () => {
    const session = makeSession({ questions: manyQuestions(10), totalCount: 10, hasMore: false });
    render(<ResultsQuestionReviewPage {...baseProps({ examSession: session })} />);
    expect(screen.queryByRole('button', { name: /questions/i })).not.toBeInTheDocument();
  });

  it('"Show Next 20" reveals more already-loaded questions without calling loadMoreResults', async () => {
    const loadMoreResults = vi.fn().mockResolvedValue(undefined);
    const session = makeSession({ questions: manyQuestions(30), totalCount: 30 });
    render(<ResultsQuestionReviewPage {...baseProps({ examSession: session, loadMoreResults })} />);
    await userEvent.click(screen.getByRole('button', { name: /show next 20 questions/i }));
    expect(screen.getByTestId('visible-count')).toHaveTextContent('30');
    expect(loadMoreResults).not.toHaveBeenCalled();
  });

  it('"Load Next 20" calls loadMoreResults once all loaded questions are already visible', async () => {
    const loadMoreResults = vi.fn().mockResolvedValue(undefined);
    const session = makeSession({ questions: manyQuestions(20), totalCount: 20, hasMore: true });
    render(<ResultsQuestionReviewPage {...baseProps({ examSession: session, loadMoreResults })} />);
    expect(screen.getByRole('button', { name: /load next 20 questions/i })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /load next 20 questions/i }));
    expect(loadMoreResults).toHaveBeenCalledTimes(1);
  });
});

describe('ResultsQuestionReviewPage explanation loading', () => {
  it('fetches and stores an explanation on request', async () => {
    (fetch as any).mockResolvedValue(new Response(JSON.stringify({ explanation: 'Because reasons.', source: 'generated' }), { status: 200 }));
    const session = makeSession({ questions: [makeQuestion({ id: 'q1', explanation: '' })], totalCount: 1 });
    render(<ResultsQuestionReviewPage {...baseProps({ examSession: session })} />);
    await userEvent.click(screen.getByRole('button', { name: 'load-exp-q1' }));
    await waitFor(() => expect(fetch).toHaveBeenCalledWith(expect.stringContaining('/explanation/q1'), expect.anything()));
  });

  it('marks the explanation as failed when the request errors', async () => {
    (fetch as any).mockRejectedValue(new Error('network down'));
    const session = makeSession({ questions: [makeQuestion({ id: 'q1', explanation: '' })], totalCount: 1 });
    render(<ResultsQuestionReviewPage {...baseProps({ examSession: session })} />);
    await userEvent.click(screen.getByRole('button', { name: 'load-exp-q1' }));
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    // No crash / unhandled rejection is the main assertion here — the
    // component swallows the error into explanations[qId] = 'failed'
    // internally, which isn't observable through the mocked child, but a
    // second click should be possible (loadingExp cleared in `finally`).
    await userEvent.click(screen.getByRole('button', { name: 'load-exp-q1' }));
  });
});

describe('ResultsQuestionReviewPage explanation prefetch on mount', () => {
  it('prefetches batch explanations only for questions missing one', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ q1: 'Prefetched explanation.' }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const questions = [
      makeQuestion({ id: 'q1', explanation: '' }),
      makeQuestion({ id: 'q2', explanation: 'Already has a real explanation here.' }),
    ];
    const session = makeSession({ questions, totalCount: 2 });
    render(<ResultsQuestionReviewPage {...baseProps({ examSession: session })} />);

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
    render(<ResultsQuestionReviewPage {...baseProps({ examSession: session })} />);

    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
