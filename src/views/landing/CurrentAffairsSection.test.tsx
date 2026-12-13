import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { CurrentAffairsSection } from './CurrentAffairsSection';

const { fetchCaEdition, peekCaEdition } = vi.hoisted(() => ({
  fetchCaEdition: vi.fn(),
  peekCaEdition: vi.fn((): { data: unknown; fresh: boolean } | null => null),
}));
vi.mock('../../lib/caCache', () => ({ fetchCaEdition, peekCaEdition }));

const story = (id: number, category: string, headline: string, tags: string[]) => ({
  id, rank: id, category, tags, en: { headline },
});

const EDITION = {
  date: '2026-12-13',
  items: [
    story(1, 'andhra-pradesh', 'Solar plant opens in **Kuppam**', ['APPSC']),
    story(2, 'telangana', 'Nipah watch in Telangana', ['TGPSC']),
    story(3, 'international', 'India and Canada sign CEPA', ['UPSC', 'APPSC']),
    story(4, 'economy', 'ECLGS 5.0 for small firms', ['UPSC']),
    story(5, 'science', 'ISRO opens START 2027', ['UPSC']),
    story(6, 'reports', 'OECD raises India growth', ['UPSC']),
    story(7, 'schemes', 'Sagarmala 2.0 approved', ['UPSC']),
  ],
  mcqs: [{}, {}, {}, {}, {}],
};

afterEach(() => {
  fetchCaEdition.mockReset();
  peekCaEdition.mockReset();
  peekCaEdition.mockReturnValue(null);
});

describe('CurrentAffairsSection (public website)', () => {
  it('lists the latest stories, each linking to that story on the free page', async () => {
    fetchCaEdition.mockResolvedValue(EDITION);
    render(<CurrentAffairsSection />);

    const first = await screen.findByText('Solar plant opens in Kuppam');
    const links = within(first.closest('ol') as HTMLElement).getAllByRole('link');
    expect(links).toHaveLength(6);
    expect(links[0]).toHaveAttribute('href', '/current-affairs/2026-12-13#ca-1');
    expect(links[0]).toHaveTextContent('Andhra Pradesh');
    expect(links[0]).toHaveTextContent('APPSC');
    expect(screen.queryByText('Sagarmala 2.0 approved')).not.toBeInTheDocument();
    expect(screen.getByText(/7 stories · 5-question quiz/)).toBeInTheDocument();
    expect(screen.getByText(/1 more story inside/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Read today’s current affairs/ })).toHaveAttribute('href', '/current-affairs/2026-12-13');
    expect(fetchCaEdition).toHaveBeenCalledWith(null, false);
  });

  it('shows a fresh copy already on the device without fetching again', () => {
    peekCaEdition.mockReturnValue({ data: EDITION, fresh: true });
    render(<CurrentAffairsSection />);
    expect(screen.getByText('Solar plant opens in Kuppam')).toBeInTheDocument();
    expect(fetchCaEdition).not.toHaveBeenCalled();
  });

  it('still offers the page when no edition can be loaded', async () => {
    fetchCaEdition.mockRejectedValue(new Error('offline'));
    render(<CurrentAffairsSection />);
    const cta = await screen.findByRole('link', { name: /Open current affairs/ });
    expect(cta).toHaveAttribute('href', '/current-affairs');
    expect(screen.getByText('New every evening at 6 PM')).toBeInTheDocument();
  });

  it('treats an empty edition like no edition', async () => {
    fetchCaEdition.mockResolvedValue({ date: null, items: [], mcqs: [], dates: [], next_at: '' });
    render(<CurrentAffairsSection />);
    expect(await screen.findByRole('link', { name: /Open current affairs/ })).toHaveAttribute('href', '/current-affairs');
  });
});
