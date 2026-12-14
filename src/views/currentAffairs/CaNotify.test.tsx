import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const push = vi.hoisted(() => ({
  state: 'off' as 'off' | 'on' | 'denied' | 'unsupported',
  enable: vi.fn(),
  dismissed: false,
  dismiss: vi.fn(),
}));

vi.mock('../../lib/posthog', () => ({ phCapture: vi.fn() }));
vi.mock('../../lib/push', () => ({
  getReminderState: () => Promise.resolve(push.state),
  enableReminders: (...args: unknown[]) => push.enable(...args),
  caNotifyDismissed: () => push.dismissed,
  dismissCaNotify: () => push.dismiss(),
}));

import { CaNotify } from './CaNotify';

beforeEach(() => {
  push.state = 'off';
  push.dismissed = false;
  push.enable.mockReset();
  push.dismiss.mockReset();
});

describe('CaNotify', () => {
  it('offers the 6 PM notification and turns it on', async () => {
    push.enable.mockResolvedValue('on');
    render(<CaNotify commission="APPSC" lang="en" place="page" />);
    const button = await screen.findByRole('button', { name: 'Turn on' });
    expect(screen.getByText("Get today's current affairs at 6 PM")).toBeTruthy();
    await act(async () => { fireEvent.click(button); });
    expect(push.enable).toHaveBeenCalledWith('APPSC');
    expect(screen.getByRole('status').textContent).toContain('will reach you at 6 PM');
  });

  it('tells the other copy of the card that notifications are on', async () => {
    push.enable.mockResolvedValue('on');
    render(
      <>
        <CaNotify commission={null} lang="en" place="page" />
        <CaNotify commission={null} lang="en" place="reader" />
      </>,
    );
    const buttons = await screen.findAllByRole('button', { name: 'Turn on' });
    expect(buttons).toHaveLength(2);
    await act(async () => { fireEvent.click(buttons[1]); });
    expect(screen.queryByRole('button', { name: 'Turn on' })).toBeNull();
    expect(screen.getAllByRole('status')).toHaveLength(1);
  });

  it('stays hidden when notifications are already on or cannot be shown', async () => {
    for (const state of ['on', 'unsupported', 'denied'] as const) {
      push.state = state;
      const { container, unmount } = render(<CaNotify commission={null} lang="en" place="page" />);
      await waitFor(() => expect(container.innerHTML).toBe(''));
      unmount();
    }
  });

  it('can be closed for two weeks', async () => {
    render(<CaNotify commission={null} lang="te" place="page" />);
    const close = await screen.findByRole('button', { name: 'ఇప్పుడు కాదు' });
    fireEvent.click(close);
    expect(push.dismiss).toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'ఆన్ చేయండి' })).toBeNull();
  });

  it('says so when the browser blocks notifications', async () => {
    push.enable.mockResolvedValue('denied');
    render(<CaNotify commission={null} lang="en" place="page" />);
    const button = await screen.findByRole('button', { name: 'Turn on' });
    await act(async () => { fireEvent.click(button); });
    expect(screen.getByRole('alert').textContent).toContain('blocked');
    expect(screen.queryByRole('button', { name: 'Turn on' })).toBeNull();
  });
});
