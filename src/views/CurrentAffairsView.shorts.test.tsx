import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CurrentAffairsView } from './CurrentAffairsView';
import { runBack } from '../lib/backHandlers';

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
  facts: [`${headline} **fact**`],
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
    {
      id: 1, rank: 1, category: 'andhra-pradesh', tags: ['APPSC'], te: null, source_names: ['PIB', 'The Hindu'],
      en: { ...card('Solar plant opens in Kuppam', 'A 4.90 MW plant.'), context: { why: 'Cheaper **power** for farmers.' } },
    },
    {
      id: 2, rank: 2, category: 'telangana', tags: ['TGPSC'], te: null,
      en: { ...card('Nipah watch in Telangana', 'Seventh case confirmed.'), syllabus: { subject: 'Polity', topic: 'Health Policy', pyqs: 12 } },
    },
    {
      id: 3, rank: 3, category: 'international', tags: ['UPSC', 'APPSC'],
      en: card('India and Canada sign CEPA', 'Zero-duty access.'),
      te: { ...card('భారత్-కెనడా సెపా ఒప్పందం', 'సుంకం లేని ప్రవేశం.'), key_fact: { label: 'లక్ష్యం', value: '4.6 లక్షల కోట్లు' } },
    },
  ],
  mcqs: [
    {
      rank: 1, item_rank: 2, answer: 'B',
      en: { question: 'Where was the seventh Nipah case found?', options: { A: 'Kerala', B: 'Telangana', C: 'Goa', D: 'Assam' }, explanation: 'Telangana.' },
      te: null,
    },
  ],
};

/** A phone-sized screen: the page opens the swipe reader. */
function phoneScreen(matches = true) {
  window.matchMedia = vi.fn((query: string) => ({
    matches: matches && query.includes('max-width'),
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })) as unknown as typeof window.matchMedia;
}

const reader = () => screen.getByRole('dialog', { name: /^(Current Affairs|కరెంట్ అఫైర్స్)$/ });
const slides = () => Array.from(reader().querySelectorAll('.cs-slide'));
const nowSegment = () => Array.from(reader().querySelectorAll('.cs-progress i')).findIndex(i => i.getAttribute('data-state') === 'now');

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  window.history.replaceState(null, '', '/current-affairs');
  fetchCaEdition.mockResolvedValue(structuredClone(EDITION));
  phoneScreen();
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.scrollTo = vi.fn() as unknown as typeof Element.prototype.scrollTo;
});

afterEach(() => {
  vi.restoreAllMocks();
  // @ts-expect-error jsdom has no matchMedia of its own
  delete window.matchMedia;
});

describe('Current affairs swipe reader (phone)', () => {
  it('opens on a phone with one screen per story and a last screen', async () => {
    render(<CurrentAffairsView signedIn={false} />);
    await screen.findByRole('dialog', { name: 'Current Affairs' });
    expect(slides()).toHaveLength(4);
    const first = within(slides()[0] as HTMLElement);
    expect(first.getByRole('heading', { name: 'Solar plant opens in Kuppam' })).toBeInTheDocument();
    // The facts carry the card, so the summary paragraph is left out.
    expect(first.queryByText('A 4.90 MW plant.')).not.toBeInTheDocument();
    expect(first.getByText('APPSC Gr-I & II Mains')).toBeInTheDocument();
    expect(first.getByText('4.90 MW')).toBeInTheDocument();
    expect(first.getByText(/PIB, The Hindu/)).toBeInTheDocument();
    expect(first.getByText('1 / 3')).toBeInTheDocument();
    expect(first.getByText('fact').tagName).toBe('STRONG');
    expect(first.getByText('For the exam')).toBeInTheDocument();
    expect(first.getByText('Know the scheme.')).toBeInTheDocument();
    expect(first.getByText('Swipe up for the next story')).toBeInTheDocument();
    expect(within(slides()[3] as HTMLElement).getByRole('heading', { name: /That’s all for/ })).toBeInTheDocument();
    // The story on screen counts as read after a moment.
    await waitFor(() => expect(JSON.parse(localStorage.getItem('pg_ca_read_2026-12-13') ?? '[]')).toEqual([1]));
  });

  it('keeps the list on laptops and tablets', async () => {
    phoneScreen(false);
    render(<CurrentAffairsView signedIn={false} />);
    await screen.findByText('Solar plant opens in Kuppam');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByRole('button', { name: /Swipe through the stories/ })).toBeNull();
  });

  it('starts at the first story not read yet', async () => {
    localStorage.setItem('pg_ca_read_2026-12-13', JSON.stringify([1]));
    render(<CurrentAffairsView signedIn={false} />);
    await screen.findByRole('dialog', { name: 'Current Affairs' });
    await waitFor(() => expect(nowSegment()).toBe(1));
  });

  it('opens the full story in a sheet and moves on to the next story', async () => {
    const user = userEvent.setup();
    render(<CurrentAffairsView signedIn={false} />);
    await screen.findByRole('dialog', { name: 'Current Affairs' });
    await user.click(within(slides()[0] as HTMLElement).getByRole('button', { name: /Read full story/ }));
    const sheet = await screen.findByRole('dialog', { name: 'Solar plant opens in Kuppam' });
    expect(within(sheet).getByText('Key facts')).toBeInTheDocument();
    expect(within(sheet).getByText(/Know the scheme/)).toBeInTheDocument();
    await user.click(within(sheet).getByRole('button', { name: /Next story/ }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Solar plant opens in Kuppam' })).toBeNull());
    await waitFor(() => expect(nowSegment()).toBe(1));
  });

  it('opens the quiz at the story’s own question', async () => {
    const user = userEvent.setup();
    render(<CurrentAffairsView signedIn={false} />);
    await screen.findByRole('dialog', { name: 'Current Affairs' });
    await user.click(within(slides()[1] as HTMLElement).getByRole('button', { name: /^Quiz$/ }));
    const quiz = await screen.findByRole('dialog', { name: /Test yourself/ });
    expect(within(quiz).getByText('Where was the seventh Nipah case found?')).toBeInTheDocument();
    await user.click(within(quiz).getByRole('button', { name: /Telangana/ }));
    expect(within(quiz).getByText('Telangana.')).toBeInTheDocument();
    await user.click(within(quiz).getByRole('button', { name: /See my score/ }));
    expect(within(quiz).getByText('You got 1 of 1 right')).toBeInTheDocument();
  });

  it('opens past questions on the story’s topic, or sign-in when signed out', async () => {
    const user = userEvent.setup();
    const onPractiseTopic = vi.fn();
    const { unmount } = render(<CurrentAffairsView signedIn onPractiseTopic={onPractiseTopic} />);
    await screen.findByRole('dialog', { name: 'Current Affairs' });
    // Only the story with a syllabus topic and past questions gets the button.
    expect(within(slides()[0] as HTMLElement).queryByRole('button', { name: /past questions/ })).toBeNull();
    await user.click(within(slides()[1] as HTMLElement).getByRole('button', { name: 'Practise 12 past questions' }));
    expect(onPractiseTopic).toHaveBeenCalledWith('Polity', 'Health Policy');
    unmount();

    const onSignIn = vi.fn();
    render(<CurrentAffairsView signedIn={false} onSignIn={onSignIn} onPractiseTopic={onPractiseTopic} />);
    await screen.findByRole('dialog', { name: 'Current Affairs' });
    await user.click(within(slides()[1] as HTMLElement).getByRole('button', { name: 'Practise 12 past questions' }));
    expect(onSignIn).toHaveBeenCalledTimes(1);
    expect(onPractiseTopic).toHaveBeenCalledTimes(1);
  });

  it('closes to the list, remembers it, and opens again from the list', async () => {
    const user = userEvent.setup();
    const { unmount } = render(<CurrentAffairsView signedIn={false} />);
    await screen.findByRole('dialog', { name: 'Current Affairs' });
    await user.click(screen.getByRole('button', { name: 'Close and show the list' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(localStorage.getItem('pg_ca_mode')).toBe('list');
    unmount();

    render(<CurrentAffairsView signedIn={false} />);
    await screen.findByText('Solar plant opens in Kuppam');
    expect(screen.queryByRole('dialog')).toBeNull();
    await user.click(screen.getByRole('button', { name: /Swipe through the stories/ }));
    await screen.findByRole('dialog', { name: 'Current Affairs' });
    expect(localStorage.getItem('pg_ca_mode')).toBe('shorts');
  });

  it('closes on the phone’s back button', async () => {
    render(<CurrentAffairsView signedIn={false} />);
    await screen.findByRole('dialog', { name: 'Current Affairs' });
    let handled = false;
    act(() => { handled = runBack(); });
    expect(handled).toBe(true);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(runBack()).toBe(false);
  });

  it('switches to Telugu inside the reader', async () => {
    const user = userEvent.setup();
    render(<CurrentAffairsView signedIn={false} />);
    await screen.findByRole('dialog', { name: 'Current Affairs' });
    await user.click(within(reader()).getByRole('button', { name: 'తెలుగు' }));
    const third = within(slides()[2] as HTMLElement);
    expect(third.getByRole('heading', { name: 'భారత్-కెనడా సెపా ఒప్పందం' })).toBeInTheDocument();
    expect(third.getByText('4.6 లక్షల కోట్లు')).toBeInTheDocument();
    // A card without Telugu stays readable in English.
    expect(within(slides()[0] as HTMLElement).getByRole('heading', { name: 'Solar plant opens in Kuppam' })).toBeInTheDocument();
    expect(within(reader()).getByText('కరెంట్ అఫైర్స్')).toBeInTheDocument();
    expect(localStorage.getItem('pg_ca_lang')).toBe('te');
  });

  it('opens a shared story inside the reader', async () => {
    sessionStorage.setItem('pg_ca_slug', 'india-and-canada-sign-cepa');
    render(<CurrentAffairsView signedIn={false} />);
    await screen.findByRole('dialog', { name: 'Current Affairs' });
    await waitFor(() => expect(nowSegment()).toBe(2));
  });

  it('closes the reader before asking a signed-out student to sign in', async () => {
    const user = userEvent.setup();
    const onSignIn = vi.fn();
    render(<CurrentAffairsView signedIn={false} onSignIn={onSignIn} />);
    await screen.findByRole('dialog', { name: 'Current Affairs' });
    await user.click(within(slides()[3] as HTMLElement).getByRole('button', { name: /Take the quiz/ }));
    const quiz = await screen.findByRole('dialog', { name: /Test yourself/ });
    await user.click(within(quiz).getByRole('button', { name: /Kerala/ }));
    await user.click(within(quiz).getByRole('button', { name: /See my score/ }));
    await user.click(within(quiz).getByRole('button', { name: 'Sign in to practise' }));
    expect(onSignIn).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    // Not a choice of the list: the reader opens again next time.
    expect(localStorage.getItem('pg_ca_mode')).toBeNull();
  });
});
