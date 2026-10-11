import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HeroLearningScene, LearningJourney } from './LearningExperience';

beforeAll(() => {
  vi.stubGlobal('IntersectionObserver', class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
});
afterEach(cleanup);

describe('illustrated preparation journey', () => {
  it('changes the hero insight when the visitor selects a preparation chapter', async () => {
    const user = userEvent.setup();
    render(<HeroLearningScene />);
    await user.click(screen.getByRole('button', { name: 'Understand' }));
    expect(screen.getByRole('button', { name: 'Understand' })).toHaveAttribute('aria-pressed', 'true');
    await waitFor(() => expect(screen.getByText('Understand the why. Remember it.')).toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: 'Improve' }));
    await waitFor(() => expect(screen.getByText('A clearer plan for tomorrow.')).toBeInTheDocument());
  });

  it('reacts to answers and revision actions instead of showing a decorative loop', async () => {
    const user = userEvent.setup();
    const tour = vi.fn();
    render(<HeroLearningScene onTour={tour}/>);
    await user.click(screen.getByRole('button',{name:'Comeback avatar'}));
    expect(screen.getByRole('button',{name:'Comeback avatar'})).toHaveAttribute('aria-pressed','true');
    await user.click(screen.getByRole('button', { name: /Article 19/ }));
    expect(screen.getByRole('img', { name: 'Study club companion: encourage' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Article 14/ }));
    expect(screen.getByRole('img', { name: 'Study club companion: celebrate' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Improve' }));
    await user.click(screen.getByRole('button', { name: /Revisit Articles/ }));
    expect(screen.getByText('A small win. That counts.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try the welcome tour' }));
    expect(tour).toHaveBeenCalledOnce();
  });

  it('lets the visitor pause and resume illustration motion', async () => {
    const user = userEvent.setup();
    render(<HeroLearningScene />);
    await user.click(screen.getByRole('button', { name: 'Pause illustration animations' }));
    expect(screen.getByRole('button', { name: 'Play illustration animations' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: 'Play illustration animations' }));
    expect(screen.getByRole('button', { name: 'Pause illustration animations' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('switches the walkthrough preview and sends the visitor to the existing login flow', async () => {
    const user = userEvent.setup();
    const onLogin = vi.fn();
    render(<LearningJourney onLogin={onLogin} />);
    await user.click(screen.getByRole('button', { name: /Turn a mistake into an insight/ }));
    await waitFor(() => expect(screen.getByText('The answer is just the start.')).toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: /Give your next session a direction/ }));
    await waitFor(() => expect(screen.getByText('Practise a weak topic')).toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: 'Find your first paper' }));
    expect(onLogin).toHaveBeenCalledOnce();
  });
});
