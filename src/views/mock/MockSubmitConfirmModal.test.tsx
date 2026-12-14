import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MockSubmitConfirmModal } from './MockSubmitConfirmModal';

function setup(props: Partial<Parameters<typeof MockSubmitConfirmModal>[0]> = {}) {
  const onConfirm = vi.fn();
  const onCancel = vi.fn();
  render(<MockSubmitConfirmModal answered={42} total={50} marked={3} onConfirm={onConfirm} onCancel={onCancel} {...props} />);
  return { onConfirm, onCancel, user: userEvent.setup() };
}

describe('MockSubmitConfirmModal', () => {
  it('is a named, described dialog with the answer counts', () => {
    setup();
    const dialog = screen.getByRole('dialog', { name: 'Submit your exam?' });
    expect(dialog).toHaveAccessibleDescription(/can't change your answers/);
    expect(screen.getByText('Answered').previousSibling).toHaveTextContent('42');
    expect(screen.getByText('Not answered').previousSibling).toHaveTextContent('8');
    expect(screen.getByText('Marked').previousSibling).toHaveTextContent('3');
    expect(screen.getByText('8 questions are still empty.')).toBeInTheDocument();
  });

  it('starts on "Keep going", so Enter never submits by accident', () => {
    setup();
    expect(screen.getByRole('button', { name: 'Keep going' })).toHaveFocus();
  });

  it('keeps focus inside the popup when tabbing', async () => {
    const { user } = setup();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Submit exam' })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Keep going' })).toHaveFocus();
  });

  it('Escape keeps going instead of submitting', async () => {
    const { user, onCancel, onConfirm } = setup();
    await user.keyboard('{Escape}');
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('the two buttons do what they say', async () => {
    const { user, onCancel, onConfirm } = setup();
    await user.click(screen.getByRole('button', { name: 'Keep going' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: 'Submit exam' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('has no warning when every question is answered, and says "is" for one', () => {
    const { unmount } = render(<MockSubmitConfirmModal answered={50} total={50} onConfirm={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.queryByText(/still empty/)).not.toBeInTheDocument();
    unmount();
    setup({ answered: 49 });
    expect(screen.getByText('1 question is still empty.')).toBeInTheDocument();
  });
});
