import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QuestionModal } from './QuestionModal';
import type { Question } from '../types';

function makeQuestion(overrides: Partial<Question> = {}): Question {
  return {
    id: 'q1',
    question: 'What is the capital of India?',
    options: { A: 'Mumbai', B: 'New Delhi', C: 'Kolkata', D: 'Chennai' },
    answer: 'B',
    subject: 'Geography',
    topic: 'Indian Geography',
    subtopic: 'Capitals',
    difficulty: 'Easy',
    concept: 'Capitals',
    type: 'mcq',
    year: 2023,
    exam: 'UPSC CSE',
    ...overrides,
  } as Question;
}

describe('QuestionModal', () => {
  it('renders the question text, subject, difficulty, and all four options', () => {
    render(<QuestionModal question={makeQuestion()} onClose={vi.fn()} onStartPractice={vi.fn()} />);

    expect(screen.getByText('What is the capital of India?')).toBeInTheDocument();
    expect(screen.getByText('Geography')).toBeInTheDocument();
    // "Easy" appears both as the difficulty badge and the Difficulty detail card.
    expect(screen.getAllByText('Easy').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('Mumbai')).toBeInTheDocument();
    expect(screen.getByText('New Delhi')).toBeInTheDocument();
    expect(screen.getByText('Kolkata')).toBeInTheDocument();
    expect(screen.getByText('Chennai')).toBeInTheDocument();
  });

  it('renders the subtopic badge when present', () => {
    render(<QuestionModal question={makeQuestion({ subtopic: 'Capitals' })} onClose={vi.fn()} onStartPractice={vi.fn()} />);
    // "Capitals" appears both as the subtopic badge and the Subtopic detail
    // card — assert there are at least two occurrences rather than picking one.
    expect(screen.getAllByText('Capitals').length).toBeGreaterThanOrEqual(2);
  });

  it('renders pattern_tag and trap_tag badges when present', () => {
    render(<QuestionModal question={makeQuestion({ pattern_tag: 'elimination', trap_tag: 'negation' })} onClose={vi.fn()} onStartPractice={vi.fn()} />);
    expect(screen.getByText('elimination')).toBeInTheDocument();
    expect(screen.getByText('trap: negation')).toBeInTheDocument();
  });

  it('shows the multi-answer badge and note when the question accepts more than one answer', () => {
    render(<QuestionModal question={makeQuestion({ answers: ['A', 'B'] })} onClose={vi.fn()} onStartPractice={vi.fn()} />);
    expect(screen.getByText('Multi-answer')).toBeInTheDocument();
    expect(screen.getByText(/official key accepts multiple answers/i)).toBeInTheDocument();
  });

  it('shows the deleted-question badge and note, and hides the multi-answer badge, for a deleted question', () => {
    render(<QuestionModal question={makeQuestion({ answerStatus: 'deleted', answers: ['A', 'B'] })} onClose={vi.fn()} onStartPractice={vi.fn()} />);
    expect(screen.getByText('Deleted in key')).toBeInTheDocument();
    expect(screen.queryByText('Multi-answer')).not.toBeInTheDocument();
    expect(screen.getByText(/deleted in the official final key/i)).toBeInTheDocument();
  });

  it('renders the passage when present', () => {
    render(<QuestionModal question={makeQuestion({ passage: 'Consider the following statements...' })} onClose={vi.fn()} onStartPractice={vi.fn()} />);
    expect(screen.getByText('Consider the following statements...')).toBeInTheDocument();
  });

  it('does not render a passage block when there is none', () => {
    render(<QuestionModal question={makeQuestion()} onClose={vi.fn()} onStartPractice={vi.fn()} />);
    expect(screen.queryByText('Passage')).not.toBeInTheDocument();
  });

  it('calls onClose when the footer Close button is clicked', async () => {
    const onClose = vi.fn();
    render(<QuestionModal question={makeQuestion()} onClose={onClose} onStartPractice={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('calls onStartPractice when the Practice Mode button is clicked', async () => {
    const onStartPractice = vi.fn();
    render(<QuestionModal question={makeQuestion()} onClose={vi.fn()} onStartPractice={onStartPractice} />);
    await userEvent.click(screen.getByRole('button', { name: /practice mode/i }));
    expect(onStartPractice).toHaveBeenCalledTimes(1);
  });

  it('calls onClose when the backdrop is clicked', async () => {
    const onClose = vi.fn();
    const { container } = render(<QuestionModal question={makeQuestion()} onClose={onClose} onStartPractice={vi.fn()} />);
    const backdrop = container.querySelector('div[style*="position: absolute"]');
    expect(backdrop).toBeTruthy();
    await userEvent.click(backdrop as Element);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
