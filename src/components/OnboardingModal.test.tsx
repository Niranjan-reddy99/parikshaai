import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { OnboardingModal } from './OnboardingModal';

afterEach(cleanup);

describe('participatory welcome tour', () => {
  it('responds to the selected exam and study mood without saving account settings', async () => {
    const user = userEvent.setup();
    const complete = vi.fn();
    render(<OnboardingModal userName="Niranjan Reddy" onComplete={complete}/>);
    await user.click(screen.getByRole('button', {name:'Focused avatar'}));
    expect(screen.getByRole('button',{name:'Focused avatar'})).toHaveAttribute('aria-pressed','true');
    await user.click(screen.getByRole('button', {name:'APPSC'}));
    await user.click(screen.getByRole('button', {name:/Back after a break/}));
    expect(screen.getByText(/Welcome back. Your books missed you/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', {name:'Your next small win'}));
    expect(screen.getByText(/Your APPSC preparation/)).toBeInTheDocument();
    expect(screen.getByText('Try five questions. Find your rhythm again.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', {name:'That feels doable.'}));
    expect(screen.getByRole('img',{name:'Study club companion: celebrate'})).toBeInTheDocument();
    expect(screen.getByText('SMALL WIN!')).toBeInTheDocument();
    expect(complete).not.toHaveBeenCalled();
    expect(screen.getByText(/These choices aren’t saved/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', {name:'Let’s begin'}));
    expect(complete).toHaveBeenCalledOnce();
  });

  it('encourages a wrong answer and explains the correction', async () => {
    const user=userEvent.setup();
    render(<OnboardingModal userName="Aspirant" onComplete={vi.fn()}/>);
    await user.click(screen.getByRole('button',{name:'A tiny warm-up'}));
    await user.click(screen.getByRole('button',{name:'Back'}));
    expect(screen.getByRole('heading',{name:'Where are you starting from?'})).toHaveFocus();
    await user.click(screen.getByRole('button',{name:'A tiny warm-up'}));
    await user.click(screen.getByRole('button',{name:'Article 14'}));
    expect(screen.getByRole('img',{name:'Study club companion: encourage'})).toBeInTheDocument();
    expect(screen.getByText(/Article 17 abolishes untouchability/)).toBeInTheDocument();
    await user.click(screen.getByRole('button',{name:'Article 17'}));
    expect(screen.getByRole('img',{name:'Study club companion: celebrate'})).toBeInTheDocument();
  });

  it('traps keyboard focus, closes with Escape and restores focus and scroll', async () => {
    const user=userEvent.setup();
    const trigger=document.createElement('button');
    document.body.append(trigger);trigger.focus();
    const complete=vi.fn();
    const {unmount}=render(<OnboardingModal userName="" onComplete={complete}/>);
    expect(screen.getByRole('button',{name:'Close welcome tour'})).toHaveFocus();
    expect(trigger.inert).toBe(true);
    await user.tab({shift:true});
    expect(screen.getByRole('button',{name:'Meet your first question'})).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button',{name:'Close welcome tour'})).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(complete).toHaveBeenCalledOnce();
    unmount();expect(trigger).toHaveFocus();
    expect(trigger.inert).not.toBe(true);
    expect(document.body.style.overflow).not.toBe('hidden');
    trigger.remove();
  });
});
