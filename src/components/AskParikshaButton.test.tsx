import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AskParikshaButton } from './AskParikshaButton';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
describe('Home AI dock button', () => {
  it('opens AI from the dock with keyboard-accessible button semantics', () => {
    const open = vi.fn();
    render(<AskParikshaButton onClick={open} />);
    fireEvent.click(screen.getByRole('button', { name: 'Ask Pariksha' }));
    expect(open).toHaveBeenCalledOnce();
    expect(screen.getByText('Ask Pariksha AI')).toBeVisible();
  });

  it('starts its animation on visibility and disconnects the observer', () => {
    let notify: IntersectionObserverCallback;
    const observe = vi.fn();
    const disconnect = vi.fn();
    vi.stubGlobal('IntersectionObserver', class {
      constructor(callback: IntersectionObserverCallback) { notify = callback; }
      observe = observe;
      disconnect = disconnect;
    });
    const { unmount } = render(<AskParikshaButton onClick={() => {}} />);
    const button = screen.getByRole('button', { name: 'Ask Pariksha' });
    expect(button).toHaveAttribute('data-animate', 'false');
    expect(observe).toHaveBeenCalledWith(button);
    act(() => notify([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver));
    expect(button).toHaveAttribute('data-animate', 'true');
    expect(disconnect).toHaveBeenCalledOnce();
    unmount();
    expect(disconnect).toHaveBeenCalledTimes(2);
  });
});
