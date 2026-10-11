import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { PracticeSessionSidebar } from './PracticeSessionSidebar';

describe('PracticeSessionSidebar topic loading', () => {
  it('shows the complete known topic count and an explicit next-page action', async () => {
    const onLoadMore = vi.fn();
    render(
      <PracticeSessionSidebar
        practiceIndex={0}
        practiceQueueLength={20}
        totalQuestionCount={67}
        sessionAnswers={new Array(20).fill(null)}
        activeQuestionRef={createRef<HTMLButtonElement>()}
        jumpToPracticeQuestion={vi.fn()}
        hasMoreQuestions
        loadingMoreQuestions={false}
        onLoadMore={onLoadMore}
      />,
    );

    expect(screen.getByText('20 of 67 questions ready. Grey boxes are still available to load.')).toBeInTheDocument();
    expect(screen.getByTitle('Q67 — tap to load')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Load next questions (21–40)' }));
    expect(onLoadMore).toHaveBeenCalledOnce();
  });
});
