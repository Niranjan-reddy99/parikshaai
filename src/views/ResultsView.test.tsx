import { describe, it, expect, vi } from 'vitest';
import type { ComponentProps } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ResultsView } from './ResultsView';
import type { ExamSession, Question } from '../types';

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

function makeQuestion(overrides: Partial<Question> = {}): Question {
  return {
    id: 'q1', question: 'Q?', options: { A: 'a', B: 'b', C: 'c', D: 'd' }, answer: 'B',
    subject: 'Polity', topic: 'Rights', subtopic: '', difficulty: 'Easy',
    concept: '', type: 'mcq', year: 2023, exam: 'UPSC CSE',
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
    setView: vi.fn(),
    ...overrides,
  };
}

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

  it('"View Full Question Review" navigates to the dedicated review page without touching the session', async () => {
    const setExamSession = vi.fn();
    const setView = vi.fn();
    render(<ResultsView {...baseProps({ setExamSession, setView })} />);
    await userEvent.click(screen.getByRole('button', { name: /view full question review/i }));
    expect(setView).toHaveBeenCalledWith('results-review');
    expect(setExamSession).not.toHaveBeenCalled();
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
