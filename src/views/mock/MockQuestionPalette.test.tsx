import { useState } from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MockView } from '../MockView';
import { type ExamSession, type Question } from '../../types';

afterEach(cleanup);

function ExamHarness() {
  const [session, setSession] = useState<ExamSession>({
    questions: [1, 2, 3].map((number): Question => ({
      id: `q${number}`, question: `Question statement ${number}`,
      options: { A: 'First option', B: 'Second option', C: 'Third option', D: 'Fourth option' },
      subject: 'Reasoning', topic: 'Series', subtopic: '', difficulty: 'Easy',
      concept: '', type: 'MCQ', year: 2023, exam: 'Test exam',
    })),
    currentIndex: 1, answers: {}, startTime: Date.now(), duration: 3600,
    isFinished: false, examName: 'Test exam', year: 2023,
    totalCount: 3, hasMore: false,
  });
  return <MockView examSession={session} setExamSession={setSession}
    examTimer={1800} finishExam={vi.fn()} loadMoreQuestions={vi.fn()}
    loadingMoreQuestions={false} />;
}

describe('real mock question navigator review state', () => {
  it('changes the current tile to the review color, preserves it through navigation, and restores it on unmark', async () => {
    localStorage.clear();
    const user = userEvent.setup();
    render(<ExamHarness />);
    await user.click(screen.getByRole('button', { name: 'Mark question for review' }));

    const markedTile = screen.getByRole('button', { name: 'Question 2, unanswered, marked for review' });
    expect(markedTile).toHaveStyle({ background: 'rgba(168,85,247,0.14)', color: '#a855f7' });
    expect(markedTile).toHaveAttribute('aria-current', 'step');

    await user.click(screen.getByRole('button', { name: 'Question 3, unanswered' }));
    expect(markedTile).not.toHaveAttribute('aria-current');
    expect(markedTile).toHaveStyle({ background: 'rgba(168,85,247,0.14)' });
    await user.click(markedTile);
    expect(screen.getByRole('button', { name: 'Unmark question for review' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: 'Unmark question for review' }));
    const unmarkedTile = screen.getByRole('button', { name: 'Question 2, unanswered' });
    expect(unmarkedTile).toHaveAttribute('data-marked', 'false');
    expect(unmarkedTile.style.background).not.toBe('rgba(168, 85, 247, 0.14)');
  });

  it('keeps the review color and a check when a marked question is answered', async () => {
    localStorage.clear();
    const user = userEvent.setup();
    render(<ExamHarness />);
    await user.click(screen.getByRole('button', { name: 'Mark question for review' }));
    await user.click(screen.getByRole('button', { name: /First option/ }));
    const tile = screen.getByRole('button', { name: 'Question 2, answered, marked for review' });
    expect(tile).toHaveStyle({ background: 'rgba(168,85,247,0.14)', color: '#a855f7' });
    expect(tile.querySelector('svg')).not.toBeNull();
    await user.click(screen.getByRole('button', { name: 'Question 3, unanswered' }));
    expect(tile).toHaveAttribute('data-answered', 'true');
    expect(tile).toHaveAttribute('data-marked', 'true');
  });
});
