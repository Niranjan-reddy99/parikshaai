import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FreeDayResult } from '../../lib/freeDay';

const auth = vi.hoisted(() => ({
  value: null as null | {
    user: { uid: string } | null;
    isPremium: boolean;
    freeDayAvailable: boolean;
    startFreeDay: (phoneToken?: string) => Promise<FreeDayResult>;
    handleLogin: () => void;
  },
}));
const capture = vi.hoisted(() => vi.fn());
const phone = vi.hoisted(() => ({ send: vi.fn() }));

vi.mock('../../contexts/AuthContext', () => ({ useOptionalAuth: () => auth.value }));
vi.mock('../../lib/posthog', () => ({ phCapture: capture }));
vi.mock('../../lib/phoneCheck', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/phoneCheck')>();
  return { ...actual, sendPhoneCode: phone.send };
});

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
  phone.send.mockReset();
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

const inADay = () => new Date(Date.now() + 24 * 3600 * 1000).toISOString();

/* The server asks for a phone first, then starts the day for a checked number. */
function needsPhone(afterCheck: (token?: string) => FreeDayResult = () => ({ ok: true, endsAt: inADay() })) {
  return signedIn({
    startFreeDay: vi.fn(async (token?: string) => (token ? afterCheck(token) : { ok: false, code: 'need_phone' }) as FreeDayResult),
  });
}

async function reachCodeStep(confirm = vi.fn(async () => 'sms-token')) {
  phone.send.mockResolvedValue({ confirm, cancel: vi.fn() });
  fireEvent.click(screen.getByRole('button', { name: /Start my free day/ }));
  fireEvent.change(await screen.findByLabelText('Check your mobile number to start'), { target: { value: '98765 43210' } });
  fireEvent.click(screen.getByRole('button', { name: 'Send code' }));
  await screen.findByLabelText('Enter the 6-digit code sent to +91 98xxxxxx10');
  return confirm;
}

function typeCode(code: string) {
  fireEvent.change(screen.getByLabelText(/Enter the 6-digit code/), { target: { value: code } });
  fireEvent.click(screen.getByRole('button', { name: 'Verify and start' }));
}

describe('FreeDayOffer phone check', () => {
  it('asks for a mobile number, checks the SMS code and starts the day', async () => {
    const a = needsPhone();
    render(<FreeDayOffer surface="page" />);
    const confirm = await reachCodeStep();
    expect(phone.send).toHaveBeenCalledWith('9876543210');
    typeCode('123456');
    expect(await screen.findByText(/Your free Premium day has started/)).toBeInTheDocument();
    expect(confirm).toHaveBeenCalledWith('123456');
    expect(a.startFreeDay).toHaveBeenLastCalledWith('sms-token');
    for (const name of ['free_day_phone_asked', 'free_day_phone_code_sent', 'free_day_started']) {
      expect(capture).toHaveBeenCalledWith(name, { surface: 'page' });
    }
    // The number never goes to analytics.
    expect(JSON.stringify(capture.mock.calls)).not.toMatch(/98765|43210/);
  });

  it('says plainly that only a scrambled form of the number is kept', async () => {
    needsPhone();
    render(<FreeDayOffer surface="popup" />);
    fireEvent.click(screen.getByRole('button', { name: /Start my free day/ }));
    expect(await screen.findByText(/Each number gets one free day\. We keep only a scrambled form of your number/)).toBeInTheDocument();
  });

  it('refuses a number that is not an Indian mobile without sending an SMS', async () => {
    needsPhone();
    render(<FreeDayOffer surface="popup" />);
    fireEvent.click(screen.getByRole('button', { name: /Start my free day/ }));
    fireEvent.change(await screen.findByLabelText('Check your mobile number to start'), { target: { value: '12345' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send code' }));
    expect(await screen.findByText('Enter a 10-digit Indian mobile number.')).toBeInTheDocument();
    expect(phone.send).not.toHaveBeenCalled();
  });

  it('keeps the code step open after a wrong code', async () => {
    const { PhoneCheckFailure } = await import('../../lib/phoneCheck');
    const a = needsPhone();
    render(<FreeDayOffer surface="popup" />);
    await reachCodeStep(vi.fn(async () => { throw new PhoneCheckFailure('wrong_code'); }));
    typeCode('000000');
    expect(await screen.findByText('That code is not right. Check the SMS and try again.')).toBeInTheDocument();
    expect(screen.getByLabelText(/Enter the 6-digit code/)).toBeInTheDocument();
    expect(a.startFreeDay).toHaveBeenCalledTimes(1);   // only the first check, never with a token
  });

  it('asks for a different number when this one already had a free day', async () => {
    needsPhone(() => ({ ok: false, code: 'phone_used' }));
    render(<FreeDayOffer surface="popup" />);
    await reachCodeStep();
    typeCode('123456');
    expect(await screen.findByText('This number already had a free Premium day. You can use a different number.')).toBeInTheDocument();
    expect(screen.getByLabelText('Check your mobile number to start')).toHaveValue('');
  });

  it('retries a dropped connection with the same check, without a second SMS', async () => {
    let calls = 0;
    const a = needsPhone(() => (++calls === 1 ? { ok: false, code: 'error' } : { ok: true, endsAt: inADay() }));
    render(<FreeDayOffer surface="popup" />);
    const confirm = await reachCodeStep();
    typeCode('123456');
    expect(await screen.findByText(/could not start just now\. Tap "Verify and start" to try again/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Verify and start' }));
    expect(await screen.findByText(/Your free Premium day has started/)).toBeInTheDocument();
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(phone.send).toHaveBeenCalledTimes(1);
    expect(a.startFreeDay).toHaveBeenLastCalledWith('sms-token');
  });

  it('explains when the SMS could not be sent', async () => {
    const { PhoneCheckFailure } = await import('../../lib/phoneCheck');
    needsPhone();
    phone.send.mockRejectedValue(new PhoneCheckFailure('too_many'));
    render(<FreeDayOffer surface="popup" />);
    fireEvent.click(screen.getByRole('button', { name: /Start my free day/ }));
    fireEvent.change(await screen.findByLabelText('Check your mobile number to start'), { target: { value: '9876543210' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send code' }));
    expect(await screen.findByText('Too many tries for now. Please wait a while and try again.')).toBeInTheDocument();
    expect(capture).toHaveBeenCalledWith('free_day_phone_failed', { surface: 'popup', reason: 'too_many' });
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
