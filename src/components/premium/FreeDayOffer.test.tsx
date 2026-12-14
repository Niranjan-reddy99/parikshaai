import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FreeDayResult } from '../../lib/freeDay';

const auth = vi.hoisted(() => ({
  value: null as null | {
    user: { uid: string } | null;
    isPremium: boolean;
    freeDayAvailable: boolean;
    startFreeDay: () => Promise<FreeDayResult>;
    handleLogin: () => void;
  },
}));
const capture = vi.hoisted(() => vi.fn());

vi.mock('../../contexts/AuthContext', () => ({ useOptionalAuth: () => auth.value }));
vi.mock('../../lib/posthog', () => ({ phCapture: capture }));

import { FreeDayOffer } from './FreeDayOffer';
import { PayTrust } from './PayTrust';

function signedIn(overrides: Partial<NonNullable<typeof auth.value>> = {}) {
  auth.value = {
    user: { uid: 'u1' },
    isPremium: false,
    freeDayAvailable: true,
    startFreeDay: vi.fn(async () => ({ ok: true, endsAt: new Date(Date.now() + 24 * 3600 * 1000).toISOString() }) as FreeDayResult),
    handleLogin: vi.fn(),
    ...overrides,
  };
  return auth.value;
}

beforeEach(() => {
  auth.value = null;
  capture.mockReset();
});

describe('FreeDayOffer', () => {
  it('shows nothing without an account, for Premium students or once the day is used', () => {
    const { container, rerender } = render(<FreeDayOffer surface="popup" />);
    expect(container).toBeEmptyDOMElement();
    signedIn({ isPremium: true });
    rerender(<FreeDayOffer surface="popup" />);
    expect(container).toBeEmptyDOMElement();
    signedIn({ freeDayAvailable: false });
    rerender(<FreeDayOffer surface="popup" />);
    expect(container).toBeEmptyDOMElement();
    expect(capture).not.toHaveBeenCalled();
  });

  it('starts the free day and says until when', async () => {
    const a = signedIn();
    const onStarted = vi.fn();
    render(<FreeDayOffer surface="page" onStarted={onStarted} />);
    expect(screen.getByText('Not sure yet? Try Premium free for 1 day')).toBeInTheDocument();
    expect(capture).toHaveBeenCalledWith('free_day_offer_shown', { surface: 'page' });
    fireEvent.click(screen.getByRole('button', { name: /Start my free day/ }));
    expect(await screen.findByText(/Your free Premium day has started\. Premium is on until .*tomorrow\./)).toBeInTheDocument();
    expect(a.startFreeDay).toHaveBeenCalledTimes(1);
    expect(onStarted).toHaveBeenCalledTimes(1);
    expect(capture).toHaveBeenCalledWith('free_day_started', { surface: 'page' });
  });

  it('tells a new student how many answers are left and lets them try again', async () => {
    signedIn({ startFreeDay: vi.fn(async () => ({ ok: false, code: 'need_answers', answered: 7, needed: 10 }) as FreeDayResult) });
    render(<FreeDayOffer surface="summary" />);
    fireEvent.click(screen.getByRole('button', { name: /Start my free day/ }));
    expect(await screen.findByText("Answer 3 more questions first, then tap again. Today's 10 counts too.")).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Start my free day/ })).toBeEnabled();
    expect(capture).toHaveBeenCalledWith('free_day_blocked', { surface: 'summary', code: 'need_answers' });
  });

  it('keeps the answer on screen when the day was already used', async () => {
    const a = signedIn({ startFreeDay: vi.fn(async () => ({ ok: false, code: 'used' }) as FreeDayResult) });
    const { rerender } = render(<FreeDayOffer surface="popup" />);
    fireEvent.click(screen.getByRole('button', { name: /Start my free day/ }));
    expect(await screen.findByText('The free Premium day was already used on this account.')).toBeInTheDocument();
    a.freeDayAvailable = false;
    rerender(<FreeDayOffer surface="popup" />);
    expect(screen.getByText('The free Premium day was already used on this account.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Start my free day/ })).toBeNull();
  });
});

describe('PayTrust', () => {
  it('answers the questions students ask before paying', () => {
    render(<PayTrust />);
    expect(screen.getByText('One-time payment.')).toBeInTheDocument();
    expect(screen.getByText(/never renews on its own/)).toBeInTheDocument();
    expect(screen.getByText('Real questions from official past papers.')).toBeInTheDocument();
    expect(screen.getByText(/Pay by UPI, card or net banking/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /parikshagpt@gmail\.com/ })).toHaveAttribute('href', 'mailto:parikshagpt@gmail.com');
  });
});
