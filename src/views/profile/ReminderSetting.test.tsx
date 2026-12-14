import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const push = vi.hoisted(() => ({
  state: 'on' as 'off' | 'on' | 'denied' | 'unsupported',
  prefs: { daily_reminder: true, updates: true } as { daily_reminder: boolean; updates: boolean } | null,
  enable: vi.fn(),
  setPrefs: vi.fn(),
}));

vi.mock('../../lib/posthog', () => ({ phCapture: vi.fn() }));
vi.mock('../../lib/push', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../lib/push')>();
  return {
    NOTIFY_ON: real.NOTIFY_ON,
    NOTIFY_OFF: real.NOTIFY_OFF,
    notificationsOn: real.notificationsOn,
    getReminderState: () => Promise.resolve(push.state),
    getPushPrefs: () => Promise.resolve(push.prefs),
    enableReminders: (...args: unknown[]) => push.enable(...args),
    setPushPrefs: (...args: unknown[]) => push.setPrefs(...args),
  };
});

import { ReminderSetting } from './ReminderSetting';

beforeEach(() => {
  push.state = 'on';
  push.prefs = { daily_reminder: true, updates: true };
  push.enable.mockReset();
  push.setPrefs.mockReset();
});

describe('ReminderSetting', () => {
  it('has one switch for notifications', async () => {
    render(<ReminderSetting commission="TSPSC" />);
    const sw = await screen.findByRole('switch', { name: 'Notifications' });
    expect(screen.getAllByRole('switch')).toHaveLength(1);
    await screen.findByText(/one notification a day/);
    expect(sw.getAttribute('aria-checked')).toBe('true');
    expect(screen.getByText(/new TSPSC papers/)).toBeTruthy();
  });

  it('reads an older browser with only one of its switches on as on', async () => {
    push.prefs = { daily_reminder: false, updates: true };
    render(<ReminderSetting commission={null} />);
    const sw = await screen.findByRole('switch', { name: 'Notifications' });
    await act(async () => {});
    expect(sw.getAttribute('aria-checked')).toBe('true');
  });

  it('turns both stored switches off together', async () => {
    push.setPrefs.mockResolvedValue(null);
    render(<ReminderSetting commission={null} />);
    const sw = await screen.findByRole('switch', { name: 'Notifications' });
    await act(async () => {});
    await act(async () => { fireEvent.click(sw); });
    expect(push.setPrefs).toHaveBeenCalledWith({ daily_reminder: false, updates: false });
    expect(sw.getAttribute('aria-checked')).toBe('false');
  });

  it('asks the browser once when notifications are off here', async () => {
    push.state = 'off';
    push.prefs = null;
    push.enable.mockResolvedValue('on');
    render(<ReminderSetting commission="APPSC" />);
    const sw = await screen.findByRole('switch', { name: 'Notifications' });
    await act(async () => {});
    await act(async () => { fireEvent.click(sw); });
    expect(push.enable).toHaveBeenCalledWith('APPSC', { daily_reminder: true, updates: true });
    expect(sw.getAttribute('aria-checked')).toBe('true');
  });
});
