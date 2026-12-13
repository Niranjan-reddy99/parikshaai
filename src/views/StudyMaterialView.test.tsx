import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StudyMaterialView } from './StudyMaterialView';
import type { AppUser } from '../types';

vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ getApiToken: async () => 'token' }) }));
vi.mock('../lib/posthog', () => ({ phCapture: vi.fn() }));

const EMOJI = /\p{Extended_Pictographic}/u;

describe('Study Material page', () => {
  it('uses the shared page heading and no emoji', () => {
    const { container } = render(<StudyMaterialView user={null} setView={vi.fn()} onOpenAuth={vi.fn()} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Study Material' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: /Biology/ })).toBeInTheDocument();
    expect(container.textContent).not.toMatch(EMOJI);
    expect(screen.getAllByText('22 pages')).toHaveLength(2);
  });

  it('asks a visitor to sign in, and switches notes from the shelf', async () => {
    const onOpenAuth = vi.fn();
    const user = userEvent.setup();
    render(<StudyMaterialView user={null} setView={vi.fn()} onOpenAuth={onOpenAuth} />);
    await user.click(screen.getByRole('button', { name: /Sign in to download/ }));
    expect(onOpenAuth).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('tab', { name: /Telangana/ }));
    expect(screen.getByRole('heading', { level: 2, name: /Telangana Movement/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Coming soon/ })).toBeDisabled();
    expect(screen.queryByRole('button', { name: /See sample pages/ })).toBeNull();
  });

  it('offers the download and sample pages to a signed-in student', async () => {
    const user = userEvent.setup();
    render(<StudyMaterialView user={{ uid: 'u1' } as AppUser} setView={vi.fn()} onOpenAuth={vi.fn()} />);
    expect(screen.getByRole('button', { name: /Download free PDF/ })).toBeEnabled();
    expect(screen.getByText('Printable PDF · 7.2 MB')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /See sample pages/ }));
    expect(screen.getByRole('dialog', { name: /Sample pages of Biology/ })).toBeInTheDocument();
  });
});
