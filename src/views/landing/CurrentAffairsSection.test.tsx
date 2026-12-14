import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { CurrentAffairsSection, LATEST_URL } from './CurrentAffairsSection';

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

/** The build's headline file: answers `file` for LATEST_URL, or 404 when null. */
const fetchMock = vi.fn();
function serveLatestFile(file: unknown) {
  fetchMock.mockImplementation((url: string) =>
    Promise.resolve(url === LATEST_URL && file
      ? { ok: true, json: () => Promise.resolve(file) }
      : { ok: false, json: () => Promise.resolve(null) }));
}

beforeEach(() => {
  serveLatestFile(null);
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  fetchCaEdition.mockReset();
  peekCaEdition.mockReset();
  peekCaEdition.mockReturnValue(null);
  fetchMock.mockReset();
  vi.unstubAllGlobals();
});

const FILE = {
  date: '2026-12-13',
  items: EDITION.items.slice(0, 3),
  mcqs: [],
  quiz: 5,
};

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

  it('shows the build’s headlines at once, without waiting for the API', async () => {
    serveLatestFile(FILE);
    fetchCaEdition.mockReturnValue(new Promise(() => { /* the API server is still waking up */ }));
    render(<CurrentAffairsSection />);
    expect(await screen.findByText('Solar plant opens in Kuppam')).toBeInTheDocument();
    expect(screen.getByText(/3 stories · 5-question quiz/)).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(LATEST_URL, expect.anything());
  });

  it('replaces the build’s headlines with a newer edition from the API', async () => {
    serveLatestFile(FILE);
    let answer: (value: unknown) => void = () => {};
    fetchCaEdition.mockReturnValue(new Promise(resolve => { answer = resolve; }));
    render(<CurrentAffairsSection />);
    await screen.findByText('Solar plant opens in Kuppam');
    answer({ ...EDITION, date: '2026-12-14', items: [story(9, 'polity', 'Parliament passes the new bill', ['UPSC'])] });
    expect(await screen.findByText('Parliament passes the new bill')).toBeInTheDocument();
    expect(screen.queryByText('Solar plant opens in Kuppam')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Read today’s current affairs/ })).toHaveAttribute('href', '/current-affairs/2026-12-14');
  });

  it('keeps the build’s headlines when the API cannot be reached', async () => {
    serveLatestFile(FILE);
    fetchCaEdition.mockRejectedValue(new Error('offline'));
    render(<CurrentAffairsSection />);
    expect(await screen.findByText('Nipah watch in Telangana')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Read today’s current affairs/ })).toHaveAttribute('href', '/current-affairs/2026-12-13');
  });

  it('treats an empty edition like no edition', async () => {
    fetchCaEdition.mockResolvedValue({ date: null, items: [], mcqs: [], dates: [], next_at: '' });
    render(<CurrentAffairsSection />);
    expect(await screen.findByRole('link', { name: /Open current affairs/ })).toHaveAttribute('href', '/current-affairs');
  });
});
