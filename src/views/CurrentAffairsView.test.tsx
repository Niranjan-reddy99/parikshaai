import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Globe, MapPin } from 'lucide-react';
import { CurrentAffairsView, TopicMenu } from './CurrentAffairsView';

const { fetchCaEdition } = vi.hoisted(() => ({ fetchCaEdition: vi.fn() }));
vi.mock('../lib/caCache', () => ({
  fetchCaEdition,
  peekCaEdition: () => null,
  clearCaEditionCache: vi.fn(),
}));
vi.mock('../lib/posthog', () => ({ phCapture: vi.fn() }));
vi.mock('../lib/api', () => ({ API_BASE: '', apiFetch: vi.fn(async () => new Response('{}')) }));

const card = (headline: string, summary: string) => ({
  headline,
  summary,
  facts: [`${headline} fact`],
  key_fact: { label: 'Capacity', value: '4.90 MW' },
  exam_angle: 'Know the scheme.',
  context: null,
  syllabus: null,
});

const EDITION = {
  date: '2026-12-13',
  status: 'published',
  next_at: '',
  dates: ['2026-12-13', '2026-12-12'],
  items: [
    { id: 1, rank: 1, category: 'andhra-pradesh', tags: ['APPSC'], en: card('Solar plant opens in Kuppam', 'A 4.90 MW plant.'), te: null, source_names: ['PIB', 'The Hindu'] },
    { id: 2, rank: 2, category: 'telangana', tags: ['TGPSC'], en: card('Nipah watch in Telangana', 'Seventh case confirmed.'), te: null },
    { id: 3, rank: 3, category: 'international', tags: ['UPSC', 'APPSC'], en: card('India and Canada sign CEPA', 'Zero-duty access.'), te: null },
  ],
  mcqs: [
    {
      rank: 1, item_rank: 1, answer: 'A',
      en: { question: 'Which scheme funds the Kuppam plant?', options: { A: 'PM-KUSUM', B: 'PM-SURYA GHAR', C: 'NSM', D: 'None' }, explanation: 'PM-KUSUM.' },
      te: null,
    },
  ],
};

const rows = () => screen.getAllByRole('button').filter(b => b.hasAttribute('data-ca-row'));

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  window.history.replaceState(null, '', '/current-affairs');
  fetchCaEdition.mockResolvedValue(structuredClone(EDITION));
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.scrollTo = vi.fn() as unknown as typeof Element.prototype.scrollTo;
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Current affairs on a phone', () => {
  it('lists the day as compact rows with the page title and progress', async () => {
    render(<CurrentAffairsView signedIn={false} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Current Affairs' })).toBeInTheDocument();
    await screen.findByText('Solar plant opens in Kuppam');
    expect(rows()).toHaveLength(3);
    expect(screen.getByText('3 stories')).toBeInTheDocument();
    expect(screen.getByText('0 of 3 read')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /back/i })).toBeNull();
    await waitFor(() => expect(window.location.pathname).toBe('/current-affairs/2026-12-13'));
  });

  it('opens a story under its row, marks it read, and closes it again', async () => {
    const user = userEvent.setup();
    render(<CurrentAffairsView signedIn={false} />);
    await screen.findByText('Solar plant opens in Kuppam');
    const first = rows()[0];
    expect(first).toHaveAttribute('aria-expanded', 'false');
    await user.click(first);
    expect(first).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('A 4.90 MW plant.')).toBeInTheDocument();
    expect(screen.getByText(/PIB, The Hindu/)).toBeInTheDocument();
    expect(screen.getByText('4.90 MW')).toBeInTheDocument();
    expect(screen.getByText('1 of 3 read')).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem('pg_ca_read_2026-12-13') ?? '[]')).toEqual([1]);

    await user.click(screen.getByRole('button', { name: /Next story/ }));
    expect(rows()[1]).toHaveAttribute('aria-expanded', 'true');
    expect(first).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByText('2 of 3 read')).toBeInTheDocument();

    await user.click(rows()[1]);
    expect(rows().every(r => r.getAttribute('aria-expanded') === 'false')).toBe(true);
  });

  it('opens the story a story page address points at, and shares that page', async () => {
    const user = userEvent.setup();
    sessionStorage.setItem('pg_ca_slug', 'india-and-canada-sign-cepa');
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
    render(<CurrentAffairsView signedIn={false} />);
    await screen.findByText('Zero-duty access.');
    expect(rows()[2]).toHaveAttribute('aria-expanded', 'true');
    expect(sessionStorage.getItem('pg_ca_slug')).toBeNull();
    await user.click(screen.getByRole('button', { name: /Share/ }));
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('/current-affairs/2026-12-13/india-and-canada-sign-cepa'));
  });

  it('links signed-out readers to the month archive', async () => {
    render(<CurrentAffairsView signedIn={false} />);
    const link = await screen.findByRole('link', { name: /All stories from December 2026/ });
    expect(link).toHaveAttribute('href', '/current-affairs/2026-12');
  });

  it('keeps signed-in students inside the app (no archive link)', async () => {
    render(<CurrentAffairsView signedIn />);
    await screen.findByText('Solar plant opens in Kuppam');
    expect(screen.queryByRole('link', { name: /All stories from/ })).toBeNull();
  });

  it('filters by exam with the segmented buttons', async () => {
    const user = userEvent.setup();
    render(<CurrentAffairsView signedIn={false} />);
    await screen.findByText('Solar plant opens in Kuppam');
    const exams = screen.getByRole('group', { name: 'Exam' });
    expect(within(exams).getByRole('button', { name: /All/ })).toHaveAttribute('aria-pressed', 'true');
    expect(within(exams).queryByRole('button', { name: /Police/ })).toBeNull();
    await user.click(within(exams).getByRole('button', { name: /APPSC/ }));
    expect(rows().map(r => r.textContent)).toEqual([
      expect.stringContaining('Solar plant'),
      expect.stringContaining('India and Canada'),
    ]);
  });

  it('filters by topic from the menu and can show everything again', async () => {
    const user = userEvent.setup();
    render(<CurrentAffairsView signedIn={false} />);
    await screen.findByText('Solar plant opens in Kuppam');
    await user.click(screen.getByRole('button', { name: 'Topic: All topics' }));
    await user.click(screen.getByRole('option', { name: /Telangana/ }));
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toHaveTextContent('Nipah watch in Telangana');
    expect(screen.getByRole('button', { name: 'Topic: Telangana' })).toBeInTheDocument();

    const exams = screen.getByRole('group', { name: 'Exam' });
    await user.click(within(exams).getByRole('button', { name: /UPSC/ }));
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toHaveTextContent('India and Canada');
  });

  it('opens the quiz below the list and scores an answer', async () => {
    const user = userEvent.setup();
    render(<CurrentAffairsView signedIn={false} />);
    await screen.findByText('Solar plant opens in Kuppam');
    await user.click(screen.getByRole('button', { name: /Start quiz/ }));
    expect(screen.getByText('Which scheme funds the Kuppam plant?')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /PM-KUSUM/ }));
    await user.click(screen.getByRole('button', { name: /See my score/ }));
    expect(screen.getByText('You got 1 of 1 right')).toBeInTheDocument();
  });

  it('switches to Telugu and keeps English cards readable', async () => {
    const user = userEvent.setup();
    render(<CurrentAffairsView signedIn={false} />);
    await screen.findByText('Solar plant opens in Kuppam');
    await user.click(screen.getByRole('button', { name: 'తెలుగు' }));
    expect(screen.getByRole('button', { name: 'తెలుగు' })).toHaveAttribute('aria-pressed', 'true');
    expect(localStorage.getItem('pg_ca_lang')).toBe('te');
    await user.click(rows()[0]);
    expect(screen.getByText(/తెలుగు అనువాదం సిద్ధంగా లేదు/)).toBeInTheDocument();
    expect(screen.getByText('A 4.90 MW plant.')).toBeInTheDocument();
  });

  it('offers a retry when the day fails to load', async () => {
    fetchCaEdition.mockRejectedValueOnce(new Error('offline'));
    const user = userEvent.setup();
    render(<CurrentAffairsView signedIn={false} />);
    await user.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Solar plant opens in Kuppam')).toBeInTheDocument();
  });
});

describe('Current affairs on a laptop', () => {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
      { width: 1180, height: 800, top: 0, left: 0, right: 1180, bottom: 800, x: 0, y: 0, toJSON: () => ({}) } as DOMRect,
    );
  });

  it('shows the first story in the reading pane and swaps it when a row is picked', async () => {
    const user = userEvent.setup();
    render(<CurrentAffairsView signedIn={false} />);
    await screen.findByRole('heading', { level: 2, name: 'Solar plant opens in Kuppam' });
    expect(rows()[0]).toHaveAttribute('aria-current', 'true');
    expect(rows()[0]).not.toHaveAttribute('aria-expanded');
    expect(screen.getByText('Story 1 of 3')).toBeInTheDocument();

    await user.click(rows()[2]);
    expect(screen.getByRole('heading', { level: 2, name: 'India and Canada sign CEPA' })).toBeInTheDocument();
    expect(rows()[2]).toHaveAttribute('aria-current', 'true');
    expect(screen.getByText('Story 3 of 3')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Previous$/ }));
    expect(screen.getByRole('heading', { level: 2, name: 'Nipah watch in Telangana' })).toBeInTheDocument();
  });

  it('opens the quiz in the pane from the last story', async () => {
    const user = userEvent.setup();
    render(<CurrentAffairsView signedIn={false} />);
    await screen.findByRole('heading', { level: 2, name: 'Solar plant opens in Kuppam' });
    await user.click(rows()[2]);
    await user.click(screen.getByRole('button', { name: /Take the quiz/ }));
    expect(screen.getByRole('button', { name: /Start quiz/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Which scheme funds the Kuppam plant?')).toBeInTheDocument();
    expect(rows().some(r => r.hasAttribute('aria-current'))).toBe(false);
  });
});

describe('TopicMenu', () => {
  const options = [
    { key: 'andhra-pradesh', label: 'Andhra Pradesh', count: 2, Icon: MapPin, tone: 'teal' },
    { key: 'international', label: 'International', count: 1, Icon: Globe, tone: 'sky' },
  ];
  const setup = (value = 'all') => {
    const onPick = vi.fn();
    render(<TopicMenu options={options} value={value} allLabel="All topics" allCount={3} label="Topic" onPick={onPick} />);
    return { onPick, user: userEvent.setup() };
  };

  it('lists topics with counts and picks one', async () => {
    const { onPick, user } = setup();
    const trigger = screen.getByRole('button', { name: 'Topic: All topics' });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await user.click(trigger);
    const list = screen.getByRole('listbox', { name: 'Topic' });
    expect(within(list).getAllByRole('option')).toHaveLength(3);
    expect(within(list).getByRole('option', { name: /All topics/ })).toHaveAttribute('aria-selected', 'true');
    expect(within(list).getByRole('option', { name: /International/ })).toHaveTextContent('1');
    await user.click(within(list).getByRole('option', { name: /International/ }));
    expect(onPick).toHaveBeenCalledWith('international');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(trigger).toHaveFocus();
  });

  it('works with the keyboard and closes on Escape without picking', async () => {
    const { onPick, user } = setup('andhra-pradesh');
    const trigger = screen.getByRole('button', { name: 'Topic: Andhra Pradesh' });
    trigger.focus();
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('option', { name: /Andhra Pradesh/ })).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('option', { name: /International/ })).toHaveFocus();
    await user.keyboard('{Home}');
    expect(screen.getByRole('option', { name: /All topics/ })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(trigger).toHaveFocus();
    expect(onPick).not.toHaveBeenCalled();
  });

  it('closes when the student taps outside', async () => {
    const { user } = setup();
    await user.click(screen.getByRole('button', { name: 'Topic: All topics' }));
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    await user.click(document.body);
    expect(screen.queryByRole('listbox')).toBeNull();
  });
});
