import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { PremiumGateModal, topicOfferCopy } from './PremiumGateModal';

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ user: { uid: 'u1' }, getApiToken: async () => 'token', refreshSubscription: async () => {}, handleLogin: () => {} }),
}));
vi.mock('../lib/posthog', () => ({ phCapture: vi.fn() }));

describe('Premium popup for a student from a topic page', () => {
  it('names the topic, its size and the free sample they already had', () => {
    expect(topicOfferCopy({ topic: 'Telangana Movement', total: 276, free: 20 })).toEqual({
      title: 'Unlock all 276 Telangana Movement questions',
      line: 'The 20 questions on the topic page were the free sample. Premium opens all 276 Telangana Movement questions, plus every other topic and every paper, each with an explanation.',
    });
  });

  it('still reads well when the numbers are unknown', () => {
    expect(topicOfferCopy({ topic: 'Judiciary', total: null, free: null })).toEqual({
      title: 'Unlock every Judiciary question',
      line: 'Premium opens every Judiciary question, plus every other topic and every paper, each with an explanation.',
    });
  });

  it('shows the topic heading in place of the paper heading', () => {
    render(
      <PremiumGateModal
        freePaperLabel="one free paper per commission"
        topicOffer={{ topic: 'Telangana Movement', total: 276, free: 20 }}
        onClose={() => {}}
      />,
    );
    expect(screen.getByRole('heading', { name: 'Unlock all 276 Telangana Movement questions' })).toBeTruthy();
    expect(screen.queryByText(/one free paper per commission/)).toBeNull();
  });

  it('keeps the usual heading everywhere else', () => {
    render(<PremiumGateModal freePaperLabel="one free paper per commission" onClose={() => {}} />);
    expect(screen.getByRole('heading', { name: 'Unlock every paper' })).toBeTruthy();
  });
});
