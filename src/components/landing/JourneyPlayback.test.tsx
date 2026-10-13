import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { LearningJourney } from './LearningExperience';

const preferences = vi.hoisted(() => ({ visible: true, reduced: false }));
vi.mock('motion/react', async importOriginal => ({
  ...await importOriginal<typeof import('motion/react')>(),
  useInView: () => preferences.visible,
  useReducedMotion: () => preferences.reduced,
}));
afterEach(() => {
  cleanup(); vi.useRealTimers(); preferences.visible = true; preferences.reduced = false;
});
const activeStep = () => document.querySelector('.la-journey-step[aria-pressed="true"]');

it('advances through visible previews without a click, with only one accessible preview', () => {
  vi.useFakeTimers();
  render(<LearningJourney onLogin={vi.fn()}/>);
  expect(activeStep()).toHaveTextContent('Start with what actually appeared.');
  expect(screen.queryByRole('heading', { name: 'The answer is just the start.' })).not.toBeInTheDocument();
  act(() => vi.advanceTimersByTime(5000));
  expect(activeStep()).toHaveTextContent('Turn a mistake into an insight.');
  expect(screen.getByRole('heading', { name: 'The answer is just the start.' })).toBeInTheDocument();
  act(() => vi.advanceTimersByTime(5000));
  expect(activeStep()).toHaveTextContent('Give your next session a direction.');
});

it('pauses on request and preserves the remaining reading time on resume', () => {
  vi.useFakeTimers();
  render(<LearningJourney onLogin={vi.fn()}/>);
  act(() => vi.advanceTimersByTime(2000));
  fireEvent.click(screen.getByRole('button', { name: 'Pause journey walkthrough' }));
  act(() => vi.advanceTimersByTime(10000));
  expect(activeStep()).toHaveTextContent('Start with what actually appeared.');
  fireEvent.click(screen.getByRole('button', { name: 'Play journey walkthrough' }));
  act(() => vi.advanceTimersByTime(3000));
  expect(activeStep()).toHaveTextContent('Turn a mistake into an insight.');
});

it('holds a manually selected step instead of automatically replacing it', () => {
  vi.useFakeTimers();
  render(<LearningJourney onLogin={vi.fn()}/>);
  fireEvent.click(screen.getByRole('button', { name: /Give your next session a direction/ }));
  act(() => vi.advanceTimersByTime(15000));
  expect(activeStep()).toHaveTextContent('Give your next session a direction.');
  expect(screen.getByRole('button', { name: 'Play journey walkthrough' })).toHaveAttribute('aria-pressed','true');
});

it('waits for visibility and stops advancing when scrolled off screen', () => {
  vi.useFakeTimers(); preferences.visible = false;
  const { rerender } = render(<LearningJourney onLogin={vi.fn()}/>);
  act(() => vi.advanceTimersByTime(10000));
  expect(activeStep()).toHaveTextContent('Start with what actually appeared.');
  preferences.visible = true; rerender(<LearningJourney onLogin={vi.fn()}/>);
  act(() => vi.advanceTimersByTime(5000));
  expect(activeStep()).toHaveTextContent('Turn a mistake into an insight.');
  preferences.visible = false; rerender(<LearningJourney onLogin={vi.fn()}/>);
  act(() => vi.advanceTimersByTime(10000));
  expect(activeStep()).toHaveTextContent('Turn a mistake into an insight.');
});

it('keeps manual exploration available without autoplay for reduced motion', () => {
  vi.useFakeTimers(); preferences.reduced = true;
  render(<LearningJourney onLogin={vi.fn()}/>);
  act(() => vi.advanceTimersByTime(10000));
  expect(activeStep()).toHaveTextContent('Start with what actually appeared.');
  expect(screen.getByRole('button', { name: 'Walkthrough motion reduced' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: /Turn a mistake into an insight/ }));
  expect(activeStep()).toHaveTextContent('Turn a mistake into an insight.');
});
