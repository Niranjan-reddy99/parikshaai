import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { FeedView } from './FeedView';
import { PracticeSessionSummary } from './practice/PracticeSessionSummary';
import type { FeedSubjectSummary } from '../types';

vi.mock('../lib/posthog', () => ({ phCapture: vi.fn() }));

const subjects: FeedSubjectSummary[] = [{
  subject: 'Polity', count: 202, year_count: 8, latest_exam: 'TSPSC GROUP 1 PRELIMS', latest_year: 2024,
  topics: [
    { topic: 'Parliament', count: 184, year_count: 8, latest_exam: 'TSPSC GROUP 1 PRELIMS', latest_year: 2024, subtopics: [] },
    { topic: 'Tribunals', count: 18, year_count: 2, latest_exam: 'TSPSC GROUP 1 PRELIMS', latest_year: 2023, subtopics: [] },
  ],
}];

describe('Practise by topic for a free student', () => {
  it('marks free topics, opens them, and sends locked ones to Premium', async () => {
    const startTopicPractice = vi.fn();
    const onLockedTopic = vi.fn();
    render(
      <FeedView
        subjects={subjects}
        setView={vi.fn()}
        startTopicPractice={startTopicPractice}
        isPremium={false}
        freeCounts={{ 'polity::parliament': 5 }}
        freePerTopic={5}
        onLockedTopic={onLockedTopic}
      />,
    );

    expect(screen.getByText('5 free')).toBeInTheDocument();
    expect(screen.getByText('Premium')).toBeInTheDocument();
    expect(screen.getByText(/5 free questions in every topic/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /Parliament/ }));
    expect(startTopicPractice).toHaveBeenCalledWith('Polity', 'Parliament');

    await userEvent.click(screen.getByRole('button', { name: /Tribunals/ }));
    expect(onLockedTopic).toHaveBeenCalledWith('Polity', 'Tribunals');
    expect(startTopicPractice).toHaveBeenCalledTimes(1);
  });

  it('does not promise free questions before the free list exists', () => {
    render(<FeedView subjects={subjects} setView={vi.fn()} startTopicPractice={vi.fn()} isPremium={false} freeCounts={{}} />);
    expect(screen.queryByText(/5 free questions in every topic/)).not.toBeInTheDocument();
    expect(screen.getAllByText('Premium').length).toBe(2);
  });

  it('shows no free badges to a Premium student', () => {
    render(
      <FeedView subjects={subjects} setView={vi.fn()} startTopicPractice={vi.fn()} isPremium freeCounts={{ 'polity::parliament': 5 }} />,
    );
    expect(screen.queryByText('5 free')).not.toBeInTheDocument();
    expect(screen.queryByText(/5 free questions in every topic/)).not.toBeInTheDocument();
  });
});

describe('Results after a topic\'s free questions', () => {
  it('offers the rest of the topic', async () => {
    const onUpgrade = vi.fn();
    render(
      <PracticeSessionSummary
        kind="standard"
        questions={new Array(5).fill({ subject: 'Polity' })}
        sessionAnswers={[
          { selected: 'A', correct: true }, { selected: 'B', correct: false }, { selected: 'C', correct: true },
          { selected: 'D', correct: true }, { selected: 'A', correct: true },
        ]}
        streak={0}
        isPremium={false}
        onUpgrade={onUpgrade}
        freeSample={{ subject: 'Polity', topic: 'Parliament', topicTotal: 184, lockedCount: 179, limit: 5 }}
        onReview={vi.fn()}
        onDone={vi.fn()}
        doneLabel="Try another topic free"
      />,
    );
    expect(screen.getByText('Free questions done')).toBeInTheDocument();
    expect(screen.getByText('179 more Parliament questions are waiting')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Unlock all Parliament questions/ }));
    expect(onUpgrade).toHaveBeenCalledWith('Polity');
  });
});
