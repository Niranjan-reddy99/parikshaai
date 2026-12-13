import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DayCalendar } from './CurrentAffairsView';

const labels = {
  today: 'Today', latest: 'Latest', pickDay: 'Pick a day',
  prevMonth: 'Previous month', nextMonth: 'Next month', hasNews: 'Days with news',
};
const dates = ['2026-12-13', '2026-12-12', '2026-12-11', '2026-12-10', '2026-11-28'];

function setup(value = '2026-12-13', list = dates) {
  const onPick = vi.fn();
  render(<DayCalendar dates={list} value={value} today="2026-12-13" lang="en" labels={labels} onPick={onPick} />);
  const trigger = screen.getByRole('button');
  return { onPick, trigger, user: userEvent.setup() };
}

const day = (name: RegExp) => within(screen.getByRole('dialog')).getByRole('button', { name });

describe('DayCalendar', () => {
  it('shows the month with only days that have news open to tap', async () => {
    const { onPick, trigger, user } = setup();
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await user.click(trigger);
    expect(screen.getByRole('dialog', { name: 'Pick a day' })).toBeInTheDocument();
    expect(screen.getByText('December 2026')).toBeInTheDocument();
    expect(day(/Sunday, 13 December \(Today\)/)).toHaveAttribute('aria-current', 'date');
    expect(day(/Sunday, 13 December/).closest('td')).toHaveAttribute('aria-selected', 'true');
    expect(day(/Friday, 11 December/)).toBeEnabled();
    expect(day(/Monday, 14 December/)).toBeDisabled();
    expect(day(/Saturday, 5 December/)).toBeDisabled();
    await user.click(day(/Friday, 11 December/));
    expect(onPick).toHaveBeenCalledWith('2026-12-11');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('moves between months with the arrows, stopping where the news stops', async () => {
    const { trigger, user } = setup();
    await user.click(trigger);
    expect(screen.getByRole('button', { name: 'Next month' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Previous month' }));
    expect(screen.getByText('November 2026')).toBeInTheDocument();
    expect(day(/Saturday, 28 November/)).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Previous month' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Next month' })).toBeEnabled();
  });

  it('works with the keyboard, skipping days without news', async () => {
    const { onPick, trigger, user } = setup();
    trigger.focus();
    await user.keyboard('{ArrowDown}');
    expect(day(/13 December/)).toHaveFocus();
    await user.keyboard('{ArrowLeft}');
    expect(day(/12 December/)).toHaveFocus();
    await user.keyboard('{ArrowUp}');
    expect(screen.getByText('November 2026')).toBeInTheDocument();
    expect(day(/28 November/)).toHaveFocus();
    await user.keyboard('{End}');
    expect(day(/13 December/)).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(trigger).toHaveFocus();
    expect(onPick).not.toHaveBeenCalled();
  });

  it('jumps back to today from an older day', async () => {
    const { onPick, trigger, user } = setup('2026-12-11');
    await user.click(trigger);
    await user.click(screen.getByRole('button', { name: 'Today' }));
    expect(onPick).toHaveBeenCalledWith('2026-12-13');
  });

  it('closes when the student taps elsewhere', async () => {
    const { trigger, user } = setup();
    await user.click(trigger);
    await user.click(document.body);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('cannot be opened when there is only one day', () => {
    const { trigger } = setup('2026-12-13', ['2026-12-13']);
    expect(trigger).toBeDisabled();
  });
});
