import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PreparationPanel } from './PreparationPanel';
import { getStats, localDateStr } from '../lib/stats';

vi.mock('../lib/posthog', () => ({ phCapture: vi.fn() }));
afterEach(cleanup);
describe('PreparationPanel', () => {
  it('starts the remaining questions in the selected commission', () => {
    const stats = getStats('prep-panel-test');
    stats.dailyActivity = { [localDateStr()]: 17 };
    const startPractice = vi.fn();
    render(<PreparationPanel stats={stats} dailyGoal={20} commission="TSLPRB" startPractice={startPractice} setView={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Practice 3 questions' }));
    expect(startPractice).toHaveBeenCalledWith('TSLPRB', 3);
  });
  it('routes completed goals to performance review and links to learning tools', () => {
    const stats = getStats('prep-panel-complete-test');
    stats.dailyActivity = { [localDateStr()]: 20 };
    const setView = vi.fn();
    render(<PreparationPanel stats={stats} dailyGoal={20} commission="UPSC" setView={setView} />);
    fireEvent.click(screen.getByRole('button', { name: 'Review my progress' }));
    expect(setView).toHaveBeenLastCalledWith('dashboard');
    fireEvent.click(screen.getByRole('button', { name: /Current affairs/ }));
    expect(setView).toHaveBeenLastCalledWith('current-affairs');
    fireEvent.click(screen.getByRole('button', { name: /Resolve a doubt/ }));
    expect(setView).toHaveBeenLastCalledWith('ai-copilot');
  });
});
