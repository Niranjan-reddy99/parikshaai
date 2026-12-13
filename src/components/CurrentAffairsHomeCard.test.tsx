import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CurrentAffairsHomeCard } from './CurrentAffairsHomeCard';
import { HomeView } from '../views/HomeView';
import { HomeView as PhoneHomeView } from '../views/HomeView.android';
import type { UserStats } from '../lib/stats';

vi.mock('../lib/posthog', () => ({ phCapture: vi.fn() }));

const status = { live: true, latest: '2026-12-13', today: '2026-12-13', count: 10 };
const stats: UserStats = { bySubject: {}, byTopic: {}, byPattern: {}, streak: 1, lastActiveDate: '', xp: 0, totalAnswered: 0, recentAttempts: [], dailyActivity: {} };
const homeProps = {
  catalogSummary: null, commissionMap: {}, openExam: vi.fn(), startPractice: vi.fn(), setView: vi.fn(),
  openQuestionBankHome: vi.fn(), stats, userDisplayName: 'Naresh Kumar', userId: '',
};
const follows = (a: Element, b: Element) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

describe('Current affairs card on the home page', () => {
  it('opens the page and says when the edition is from', async () => {
    const onOpen = vi.fn();
    render(<CurrentAffairsHomeCard status={status} onOpen={onOpen} />);
    expect(screen.getByText('Today’s current affairs')).toBeInTheDocument();
    expect(screen.getByText('NEW')).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button'));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('shows nothing before the first edition', () => {
    const { container } = render(<CurrentAffairsHomeCard status={{ live: true, latest: null }} onOpen={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('sits under the greeting, before today’s task, on the laptop home', () => {
    render(<HomeView {...homeProps} currentAffairs={<CurrentAffairsHomeCard status={status} onOpen={vi.fn()} />} />);
    const greeting = screen.getByRole('heading', { level: 1, name: /Naresh/ });
    const card = screen.getByRole('button', { name: /Today’s current affairs/ });
    const task = screen.getByRole('region', { name: 'Today\'s task' });
    expect(follows(greeting, card)).toBe(true);
    expect(follows(card, task)).toBe(true);
    expect(card.closest('.dh')).not.toBeNull();
  });

  it('sits right after the greeting card on the phone home', () => {
    render(<PhoneHomeView {...homeProps} currentAffairs={<CurrentAffairsHomeCard status={status} onOpen={vi.fn()} />} />);
    const greeting = screen.getByText(/Naresh!/);
    const card = screen.getByRole('button', { name: /Today’s current affairs/ });
    const play = screen.getByRole('heading', { level: 2, name: 'Play' });
    expect(follows(greeting, card)).toBe(true);
    expect(follows(card, play)).toBe(true);
    expect(card.closest('.hb-main')).not.toBeNull();
  });
});
