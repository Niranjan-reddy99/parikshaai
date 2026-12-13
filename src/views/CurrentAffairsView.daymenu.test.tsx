import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DayMenu } from './CurrentAffairsView';

const labels = { today: 'Today', yesterday: 'Yesterday', earlier: 'Earlier days' };
const dates = ['2026-12-13', '2026-12-12', '2026-12-11', '2026-12-10'];

function setup(value = '2026-12-13', list = dates) {
  const onPick = vi.fn();
  render(<DayMenu dates={list} value={value} today="2026-12-13" lang="en" labels={labels} onPick={onPick} />);
  return { onPick, user: userEvent.setup() };
}

describe('DayMenu', () => {
  it('lists every day with Today and Yesterday marked, and picks one', async () => {
    const { onPick, user } = setup();
    const trigger = screen.getByRole('button', { name: /Today/ });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await user.click(trigger);
    const options = screen.getAllByRole('option');
    expect(options).toHaveLength(4);
    expect(options[0]).toHaveAttribute('aria-selected', 'true');
    expect(options[0]).toHaveTextContent('Today');
    expect(options[1]).toHaveTextContent('Yesterday');
    expect(options[2]).toHaveTextContent('11 December');
    await user.click(options[2]);
    expect(onPick).toHaveBeenCalledWith('2026-12-11');
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('works with the keyboard and closes on Escape without picking', async () => {
    const { onPick, user } = setup();
    screen.getByRole('button', { name: /Today/ }).focus();
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    expect(screen.getAllByRole('option')[0]).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(screen.getAllByRole('option')[1]).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(onPick).not.toHaveBeenCalled();
  });

  it('closes when the student taps elsewhere', async () => {
    const { user } = setup();
    await user.click(screen.getByRole('button', { name: /Today/ }));
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    await user.click(document.body);
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('cannot be opened when there is only one day', () => {
    setup('2026-12-13', ['2026-12-13']);
    expect(screen.getByRole('button', { name: /Today/ })).toBeDisabled();
  });
});
