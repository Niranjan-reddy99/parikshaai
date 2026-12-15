import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Play } from './Play';
import type { ChoiceItem, Session, TypedItem } from './types';

function choice(id: string): ChoiceItem {
  return { kind: 'choice', id, section: 'reasoning', topic: 'Series', prompt: `Question ${id}`, options: ['10', '20', '30', '40'], answerIndex: 0 };
}

function typed(id: string, answer: string): TypedItem {
  return { kind: 'typed', id, section: 'maths', topic: 'Squares', prompt: `${id}²`, answer, accept: [answer] };
}

const choiceSession: Session = { mode: 'reasoning', key: 'series', title: 'Series', rounds: [{ type: 'set', label: 'Reasoning', items: [choice('a'), choice('b'), choice('c')] }] };
const timedSession: Session = { mode: 'maths', key: 'squares', title: 'Squares', rounds: [{ type: 'timed', label: 'Maths', seconds: 60, items: [typed('12', '144'), typed('13', '169'), typed('14', '196')] }] };

function renderPlay(session: Session) {
  const onExit = vi.fn();
  const onFinish = vi.fn();
  render(<Play session={session} onExit={onExit} onFinish={onFinish} />);
  // 3, 2, 1, Go! Each step is its own timer, set after the last one renders.
  for (let i = 0; i < 5; i += 1) act(() => { vi.advanceTimersByTime(700); });
  return { onExit, onFinish };
}

describe('Sprint: leaving a game', () => {
  let confirmSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.useFakeTimers();
    confirmSpy = vi.spyOn(window, 'confirm');
  });

  afterEach(() => {
    vi.useRealTimers();
    confirmSpy.mockRestore();
  });

  it('leaves straight away when nothing has been answered yet', () => {
    const { onExit } = renderPlay(choiceSession);
    fireEvent.click(screen.getByLabelText('Leave game'));
    expect(onExit).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('asks in its own popup, never the browser one, once an answer is given', () => {
    const { onExit } = renderPlay(choiceSession);
    fireEvent.click(screen.getByText('20'));
    fireEvent.click(screen.getByLabelText('Leave game'));

    const dialog = screen.getByRole('alertdialog', { name: 'Leave this game?' });
    expect(dialog).toHaveAccessibleDescription('Your score so far will not be saved.');
    expect(confirmSpy).not.toHaveBeenCalled();
    expect(onExit).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Keep playing' })).toHaveFocus();
  });

  it('"Keep playing", Escape and a tap outside all close it and stay in the game', () => {
    const { onExit } = renderPlay(choiceSession);
    fireEvent.click(screen.getByText('20'));

    fireEvent.click(screen.getByLabelText('Leave game'));
    fireEvent.click(screen.getByRole('button', { name: 'Keep playing' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('alertdialog')).toBeNull();

    fireEvent.click(screen.getByLabelText('Leave game'));
    const backdrop = screen.getByRole('alertdialog').parentElement as HTMLElement;
    fireEvent.pointerDown(backdrop);
    expect(screen.queryByRole('alertdialog')).toBeNull();

    expect(onExit).not.toHaveBeenCalled();
    expect(screen.getByText('Question a')).toBeInTheDocument();
  });

  it('"Leave" ends the game', () => {
    const { onExit } = renderPlay(choiceSession);
    fireEvent.click(screen.getByText('20'));
    fireEvent.click(screen.getByLabelText('Leave game'));
    fireEvent.click(screen.getByRole('button', { name: 'Leave' }));
    expect(onExit).toHaveBeenCalledTimes(1);
  });

  it('answer keys do nothing while the popup is open', () => {
    renderPlay(choiceSession);
    fireEvent.click(screen.getByText('20'));
    fireEvent.click(screen.getByLabelText('Leave game'));
    fireEvent.keyDown(window, { key: 'Enter' });
    expect(screen.getByText('Question a')).toBeInTheDocument();
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
  });

  it('Tab stays on the two popup buttons', () => {
    renderPlay(choiceSession);
    fireEvent.click(screen.getByText('20'));
    fireEvent.click(screen.getByLabelText('Leave game'));
    const dialog = screen.getByRole('alertdialog');
    fireEvent.keyDown(dialog, { key: 'Tab' });
    expect(screen.getByRole('button', { name: 'Leave' })).toHaveFocus();
    fireEvent.keyDown(dialog, { key: 'Tab' });
    expect(screen.getByRole('button', { name: 'Keep playing' })).toHaveFocus();
  });

  it('stops the round clock while the popup is open', () => {
    renderPlay(timedSession);
    // Answer the first question, which also starts the 60 second clock.
    for (const k of '144') fireEvent.keyDown(window, { key: k });
    act(() => { vi.advanceTimersByTime(5000); });
    expect(screen.getByLabelText('55 seconds left')).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText('Leave game'));
    act(() => { vi.advanceTimersByTime(30_000); });
    fireEvent.click(screen.getByRole('button', { name: 'Keep playing' }));
    act(() => { vi.advanceTimersByTime(200); });

    expect(screen.getByLabelText('55 seconds left')).toBeInTheDocument();
  });
});
