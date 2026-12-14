import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const push = vi.hoisted(() => ({
  state: 'off' as 'off' | 'on' | 'denied' | 'unsupported',
  enable: vi.fn(),
}));

vi.mock('../lib/posthog', () => ({ phCapture: vi.fn() }));
vi.mock('../lib/push', () => ({
  getReminderState: () => Promise.resolve(push.state),
  enableReminders: (...args: unknown[]) => push.enable(...args),
}));

import { mayAsk, NotifyAsk } from './NotifyAsk';

const DAY = 24 * 3600 * 1000;

async function wait(ms = 1300) {
  await act(async () => { await vi.advanceTimersByTimeAsync(ms); });
}

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  push.state = 'off';
  push.enable.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('NotifyAsk', () => {
  it('asks on the home page and turns notifications on', async () => {
    push.enable.mockResolvedValue('on');
    const onShow = vi.fn();
    render(<NotifyAsk enabled commission="APPSC" onShow={onShow} />);
    expect(screen.queryByRole('dialog')).toBeNull();
    await wait();
    expect(screen.getByRole('dialog', { name: "Get today's current affairs every evening" })).toBeTruthy();
    expect(onShow).toHaveBeenCalledTimes(1);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Turn on notifications' })); });
    expect(push.enable).toHaveBeenCalledWith('APPSC');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('does not ask where notifications are on, blocked or impossible, or while it is not enabled', async () => {
    for (const state of ['on', 'denied', 'unsupported'] as const) {
      push.state = state;
      const { unmount } = render(<NotifyAsk enabled commission={null} />);
      await wait();
      expect(screen.queryByRole('dialog')).toBeNull();
      unmount();
    }
    push.state = 'off';
    render(<NotifyAsk enabled={false} commission={null} />);
    await wait();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('never opens on top of another popup', async () => {
    render(
      <>
        <div role="dialog" aria-label="Choose your exam" />
        <NotifyAsk enabled commission={null} />
      </>,
    );
    await wait();
    expect(screen.queryByRole('dialog', { name: "Get today's current affairs every evening" })).toBeNull();
  });

  it('"Not now" closes it, and it asks at most three times, days apart', async () => {
    const now = Date.now();
    render(<NotifyAsk enabled commission={null} />);
    await wait();
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(mayAsk(now + 2 * DAY)).toBe(false);
    expect(mayAsk(now + 6 * DAY)).toBe(true);
    localStorage.setItem('pg_notify_ask', JSON.stringify({ n: 3, at: now - 30 * DAY }));
    expect(mayAsk(now)).toBe(false);
  });

  it('keeps asking while the browser prompt was closed without an answer', async () => {
    push.enable.mockResolvedValue('off');
    render(<NotifyAsk enabled commission={null} />);
    await wait();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Turn on notifications' })); });
    expect(screen.getByRole('alert').textContent).toContain('Allow');
    expect(screen.getByRole('dialog')).toBeTruthy();
  });
});
