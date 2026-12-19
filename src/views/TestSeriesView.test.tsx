import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TestSeriesView } from './TestSeriesView';
import { testSeriesApi, type StartResponse, type TestListItem } from '../lib/testSeries';

vi.mock('../lib/posthog', () => ({ phCapture: vi.fn() }));

const NOW = Date.parse('2027-01-03T04:00:00Z');   // Sunday 9:30 AM IST

function test(overrides: Partial<TestListItem> = {}): TestListItem {
  return {
    slug: 'appsc-group-2-mock-1', series: 'appsc-group-2', title: 'APPSC Group 2 Open Mock 1',
    exam_name: 'APPSC Group 2 Prelims pattern', description: '',
    start_opens_at: '2027-01-03T03:30:00Z', start_closes_at: '2027-01-03T04:30:00Z',
    duration_minutes: 150, results_at: '2027-01-03T15:30:00Z', question_count: 3,
    marking: { correct: 1, wrong: 0.33 }, phase: 'live', ends_by: '2027-01-03T07:00:00Z',
    pdf_url: null, pdf_url_te: null,
    me: { registered: false, attempt: null, deadline_at: null },
    ...overrides,
  };
}

const PAPER: StartResponse = {
  test: test(),
  attempt: {
    status: 'in_progress', started_at: '2027-01-03T04:00:00Z', deadline_at: '2027-01-03T06:30:00Z',
    submitted_at: null, ranked: true, server_now: '2027-01-03T04:00:00Z',
  },
  answers: {},
  marked: [],
  questions: [
    { id: 'q1', number: 1, question: 'Which article abolishes untouchability?', passage: null,
      options: { A: 'Article 14', B: 'Article 17', C: 'Article 21', D: 'Article 32' }, subject: 'Polity', image_url: null },
    { id: 'q2', number: 2, question: 'Second question text here?', passage: null,
      options: { A: 'a', B: 'b', C: 'c', D: 'd' }, subject: 'History', image_url: null },
  ],
};

describe('Test Series page', () => {
  beforeEach(() => {
    vi.spyOn(Date, 'now').mockReturnValue(NOW);
    window.history.replaceState({}, '', '/test-series');
    localStorage.clear();
  });
  afterEach(() => { vi.restoreAllMocks(); sessionStorage.clear(); });

  it('lists tests with series tabs and opens on the live tab', async () => {
    vi.spyOn(testSeriesApi, 'list').mockResolvedValue({
      server_now: new Date(NOW).toISOString(),
      tests: [test(), test({ slug: 'appsc-group-1-mock-1', series: 'appsc-group-1', title: 'APPSC Group 1 Open Mock 1', phase: 'upcoming' })],
    });
    vi.spyOn(testSeriesApi, 'mine').mockResolvedValue({ tests: [] });
    const user = userEvent.setup();
    render(<TestSeriesView signedIn onSignIn={vi.fn()} />);

    expect(await screen.findByText('APPSC Group 2 Open Mock 1')).toBeInTheDocument();
    expect(await screen.findByRole('tab', { name: /Live now/, selected: true })).toBeInTheDocument();
    expect(screen.queryByText('APPSC Group 1 Open Mock 1')).toBeNull();

    await user.click(screen.getByRole('tab', { name: /Upcoming/ }));
    expect(screen.getByText('APPSC Group 1 Open Mock 1')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'APPSC Group 2' }));
    expect(screen.getByText(/next APPSC Group 2 mock will be announced/)).toBeInTheDocument();
  });

  it('shows an honest empty state when no test is listed', async () => {
    vi.spyOn(testSeriesApi, 'list').mockResolvedValue({ server_now: new Date(NOW).toISOString(), tests: [] });
    render(<TestSeriesView signedIn={false} onSignIn={vi.fn()} />);
    expect(await screen.findByText(/next APPSC Group 1 & 2 mock will be announced/)).toBeInTheDocument();
  });

  it('asks a signed-out visitor to sign in before registering', async () => {
    window.history.replaceState({}, '', '/test-series/appsc-group-2-mock-1');
    vi.spyOn(testSeriesApi, 'detail').mockResolvedValue({
      ...test({ phase: 'upcoming', start_opens_at: '2027-01-10T03:30:00Z', start_closes_at: '2027-01-10T04:30:00Z' }),
      server_now: new Date(NOW).toISOString(), registered_count: 12, me: null,
    });
    const onSignIn = vi.fn();
    const user = userEvent.setup();
    render(<TestSeriesView signedIn={false} onSignIn={onSignIn} />);
    await user.click((await screen.findAllByRole('button', { name: 'Register free' }))[0]);
    expect(onSignIn).toHaveBeenCalledTimes(1);
    expect(screen.getByText('12 registered')).toBeInTheDocument();
    expect(screen.getByText(/−0.33 wrong/)).toBeInTheDocument();
  });

  it('writes the test: answers, keeps them on the phone, and submits', async () => {
    window.history.replaceState({}, '', '/test-series/appsc-group-2-mock-1');
    vi.spyOn(testSeriesApi, 'detail').mockResolvedValue({
      ...test(), server_now: new Date(NOW).toISOString(), registered_count: 3,
      me: { registered: true, registration: null, attempt: null },
    });
    vi.spyOn(testSeriesApi, 'start').mockResolvedValue(PAPER);
    const submit = vi.spyOn(testSeriesApi, 'submit').mockResolvedValue({ submitted: true, already: false, results_at: PAPER.test.results_at });
    const user = userEvent.setup();
    render(<TestSeriesView signedIn onSignIn={vi.fn()} />);

    await user.click(await screen.findByRole('button', { name: /Start test/ }));
    expect(await screen.findByText('Which article abolishes untouchability?')).toBeInTheDocument();
    expect(screen.getByRole('timer')).toHaveTextContent('2:30:00');

    await user.click(screen.getByRole('radio', { name: /Article 17/ }));
    expect(screen.getByRole('radio', { name: /Article 17/ })).toHaveAttribute('aria-checked', 'true');
    expect(JSON.parse(localStorage.getItem('pg_ts_answers_appsc-group-2-mock-1') || '{}').answers).toEqual({ q1: 'B' });

    await user.click(screen.getByRole('button', { name: /Next question/ }));
    await user.click(screen.getByRole('button', { name: 'Submit' }));
    expect(await screen.findByText(/1 answered · 1 not answered/)).toBeInTheDocument();
    await act(async () => {
      await user.click(screen.getAllByRole('button', { name: 'Submit' }).at(-1)!);
    });
    await waitFor(() => expect(submit).toHaveBeenCalledWith('appsc-group-2-mock-1', { answers: { q1: 'B' }, marked: [], tab_switches: 0 }));
    expect(localStorage.getItem('pg_ts_answers_appsc-group-2-mock-1')).toBeNull();
  });
});
