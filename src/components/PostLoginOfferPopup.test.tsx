import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FreeDayResult } from '../lib/freeDay';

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

vi.mock('../contexts/AuthContext', () => ({ useOptionalAuth: () => auth.value }));
vi.mock('../lib/posthog', () => ({ phCapture: capture }));

import { PostLoginOfferPopup } from './PostLoginOfferPopup';

async function open() {
  await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
}

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  capture.mockReset();
  auth.value = {
    user: { uid: 'u1' },
    isPremium: false,
    freeDayAvailable: true,
    startFreeDay: vi.fn(async () => ({ ok: true, endsAt: new Date(Date.now() + 24 * 3600 * 1000).toISOString() }) as FreeDayResult),
    handleLogin: vi.fn(),
  };
});

afterEach(() => {
  vi.useRealTimers();
});

describe('PostLoginOfferPopup', () => {
  it('offers the free Premium day while the account has it', async () => {
    render(<PostLoginOfferPopup isPremium={false} enabled onOpenPremium={vi.fn()} />);
    expect(capture).not.toHaveBeenCalledWith('free_day_offer_shown', expect.anything());
    await open();
    expect(screen.getByRole('dialog', { name: 'Try Premium free for a day' })).toBeInTheDocument();
    expect(capture).toHaveBeenCalledWith('free_day_offer_shown', { surface: 'offer' });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Start my free day/ })); });
    expect(screen.getByRole('dialog', { name: 'Premium is on' })).toBeInTheDocument();
    expect(screen.getByText(/No payment was taken\./)).toBeInTheDocument();
  });

  it('shows the real prices, with no discount, once the free day is used', async () => {
    auth.value!.freeDayAvailable = false;
    const onOpenPremium = vi.fn();
    render(<PostLoginOfferPopup isPremium={false} enabled onOpenPremium={onOpenPremium} />);
    await open();
    expect(screen.getByRole('dialog', { name: 'Practise every paper for your exam' })).toBeInTheDocument();
    expect(screen.getByText(/You pay once\. It never renews on its own\./)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/% off|first 100/i);
    fireEvent.click(screen.getByRole('button', { name: 'See Premium plans' }));
    expect(onOpenPremium).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('stays away from Premium students and for three days after it was shown', async () => {
    const { rerender } = render(<PostLoginOfferPopup isPremium enabled onOpenPremium={vi.fn()} />);
    await open();
    expect(screen.queryByRole('dialog')).toBeNull();
    const today = new Date();
    localStorage.setItem('post_login_offer_last_shown_date', `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`);
    rerender(<PostLoginOfferPopup isPremium={false} enabled onOpenPremium={vi.fn()} />);
    await open();
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
