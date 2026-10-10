import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { OnboardingModal } from '../OnboardingModal';

afterEach(cleanup);
describe('onboarding tour', () => {
  it('keeps demo choices while moving between chapters and completes once', async () => {
    const user = userEvent.setup();
    const onComplete = vi.fn();
    render(<OnboardingModal userName="Niranjan Reddy" onComplete={onComplete}/>);
    expect(screen.getByText(/Hi Niranjan/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'APPSC', exact: true }));
    expect(screen.getByText('APPSC · Previous-year papers')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Exam', exact: true })).toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: 'Exam', exact: true }));
    expect(screen.getByText('Test your exam rhythm.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Back', exact: true }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'APPSC', exact: true })).toHaveAttribute('aria-pressed', 'true'));
    await user.click(screen.getByRole('button', { name: 'Step 3: Keep moving' }));
    await waitFor(() => expect(screen.getByRole('button', { name: /Review a recent mistake/ })).toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: /Review a recent mistake/ }));
    expect(screen.getByText('One small step, done. Keep going!')).toBeInTheDocument();
    expect(onComplete).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Start practice', exact: true }));
    expect(onComplete).toHaveBeenCalledOnce();
  });
  it('traps keyboard focus, supports Escape, and restores scroll and launcher focus', async () => {
    const user = userEvent.setup();
    const onComplete = vi.fn();
    const launcher = document.createElement('button');
    document.body.append(launcher); launcher.focus();
    const { unmount } = render(<OnboardingModal userName="" onComplete={onComplete}/>);
    const primary = screen.getByRole('button', { name: 'Continue' });
    expect(primary).toHaveFocus();
    expect(document.body.style.overflow).toBe('hidden');
    await user.tab();
    expect(screen.getByRole('button', { name: 'Skip tour' })).toHaveFocus();
    await user.tab({ shift: true });
    expect(primary).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(onComplete).toHaveBeenCalledOnce();
    unmount();
    expect(document.body.style.overflow).toBe(''); expect(launcher).toHaveFocus();
    launcher.remove();
  });
});
