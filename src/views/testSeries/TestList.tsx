import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { ArrowLeft, ArrowRight, CalendarClock, ChevronRight, Clock3, FileText, Radio, Send, Trophy, Users } from 'lucide-react';
import {
  SERIES, clockOffset, formatCountdownLong, formatDuration, formatMarks, formatTime, formatWhen, seriesLabel, spotlight,
  telegramLink, testSeriesApi, whatsappLink, type MyTest, type TestListItem,
} from '../../lib/testSeries';
import { phCapture } from '../../lib/posthog';
import { ReminderButton } from './ReminderButton';

type Tab = 'upcoming' | 'live' | 'results' | 'mine';

const TABS: { key: Tab; label: string }[] = [
  { key: 'upcoming', label: 'Upcoming' },
  { key: 'live', label: 'Live now' },
  { key: 'results', label: 'Results' },
  { key: 'mine', label: 'My tests' },
];

interface Props {
  signedIn: boolean;
  onOpen: (slug: string) => void;
  onBack?: () => void;
}

function statusChip(t: TestListItem): { text: string; tone: string } {
  if (t.phase === 'live') {
    if (t.me.attempt === 'in_progress') return { text: 'Resume', tone: 'live' };
    if (t.me.attempt) return { text: 'Submitted', tone: 'done' };
    return { text: 'Live now', tone: 'live' };
  }
  if (t.phase === 'upcoming') return t.me.registered ? { text: 'Registered ✓', tone: 'done' } : { text: 'Register free', tone: 'open' };
  if (t.phase === 'closed') return { text: `Results at ${formatTime(t.results_at)}`, tone: 'wait' };
  return t.me.attempt ? { text: 'See result', tone: 'done' } : { text: 'Practise', tone: 'open' };
}

export function TestList({ signedIn, onOpen, onBack }: Props) {
  const [series, setSeries] = useState<string>(() => {
    try { return sessionStorage.getItem('pg_ts_series') || ''; } catch { return ''; }
  });
  const [tab, setTab] = useState<Tab>('upcoming');
  const [tests, setTests] = useState<TestListItem[] | null>(null);
  const [offset, setOffset] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [mine, setMine] = useState<MyTest[] | null>(null);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setError('');
    testSeriesApi.list()
      .then(res => { if (!cancelled) { setTests(res.tests); setOffset(clockOffset(res.server_now)); } })
      .catch(err => { if (!cancelled) { setTests([]); setError(err.message); } });
    if (signedIn) {
      testSeriesApi.mine()
        .then(res => { if (!cancelled) setMine(res.tests); })
        .catch(() => { if (!cancelled) setMine([]); });
    }
    return () => { cancelled = true; };
  }, [signedIn, reload]);

  useEffect(() => { phCapture('test_series_list_viewed', { signed_in: signedIn }); }, [signedIn]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const chooseSeries = (key: string) => {
    setSeries(key);
    try { sessionStorage.setItem('pg_ts_series', key); } catch { /* storage blocked */ }
  };

  const inSeries = useMemo(
    () => (tests ?? []).filter(t => !series || t.series === series),
    [tests, series],
  );
  const groups = useMemo(() => ({
    upcoming: inSeries.filter(t => t.phase === 'upcoming')
      .sort((a, b) => a.start_opens_at.localeCompare(b.start_opens_at)),
    live: inSeries.filter(t => t.phase === 'live'),
    results: inSeries.filter(t => t.phase === 'results' || t.phase === 'closed'),
  }), [inSeries]);
  const myTests = useMemo(() => (mine ?? []).filter(t => !series || t.series === series), [mine, series]);

  // Open on the tab that has something: a live test first, then upcoming.
  const [tabChosen, setTabChosen] = useState(false);
  useEffect(() => {
    if (tabChosen || !tests) return;
    if (groups.live.length) setTab('live');
    else if (!groups.upcoming.length && groups.results.length) setTab('results');
  }, [tests, groups, tabChosen]);

  const counts: Record<Tab, number | null> = {
    upcoming: groups.upcoming.length,
    live: groups.live.length,
    results: null,
    mine: null,
  };
  const shown = tab === 'mine' ? [] : groups[tab];
  const label = series ? seriesLabel(series) : 'APPSC Group 1 & 2';

  return (
    <div className="ts ts-wide">
      <div className="ts-top">
        {onBack && (
          <button type="button" className="ts-back" onClick={onBack} aria-label="Back to home"><ArrowLeft size={18} /></button>
        )}
        <h1>Test Series</h1>
        <span className="ts-free-chip">FREE</span>
      </div>

      <section className="ts-hero ph-rise" style={{ '--i': 0 } as CSSProperties}>
        <div className="ts-hero-icon" aria-hidden="true"><Trophy size={22} /></div>
        <div>
          <strong>Free All-AP mock tests with a state rank</strong>
          <span className="ts-hero-te" lang="te">ఉచిత ఆల్-ఏపీ మాక్ టెస్టులు · రాష్ట్ర ర్యాంక్ · జిల్లా ర్యాంక్</span>
          <p>Register, write the test in the start window, and see your score, state rank, district rank and every explanation the same evening.</p>
        </div>
      </section>

      <div className="ts-series" role="tablist" aria-label="Exam">
        <button type="button" role="tab" aria-selected={!series} data-active={!series || undefined} onClick={() => chooseSeries('')}>All</button>
        {SERIES.map(s => (
          <button key={s.key} type="button" role="tab" aria-selected={series === s.key} data-active={series === s.key || undefined} onClick={() => chooseSeries(s.key)}>
            {s.label}
          </button>
        ))}
      </div>

      <div className="ts-layout">
      <div className="ts-main">
      <div className="ts-tabs" role="tablist" aria-label="Tests">
        {TABS.map(t => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            data-active={tab === t.key || undefined}
            onClick={() => { setTab(t.key); setTabChosen(true); }}
          >
            {t.key === 'live' && counts.live ? <span className="ts-live-dot" aria-hidden="true" /> : null}
            {t.label}
            {counts[t.key] ? <span className="ts-tab-count">{counts[t.key]}</span> : null}
          </button>
        ))}
      </div>

      {error && (
        <div className="ts-card ts-error" role="alert">
          <p>{error}</p>
          <button type="button" className="ts-btn ts-btn-ghost" onClick={() => setReload(n => n + 1)}>Try again</button>
        </div>
      )}

      {tests === null && !error && (
        <div className="ts-list" aria-busy="true">
          {[0, 1].map(i => <div key={i} className="ts-card ts-skeleton" />)}
        </div>
      )}

      {tests !== null && tab !== 'mine' && (
        <div className="ts-list">
          {shown.map((t, i) => <TestCard key={t.slug} test={t} index={i} onOpen={onOpen} />)}
          {!shown.length && !error && <EmptyState tab={tab} label={label} />}
        </div>
      )}

      {tab === 'mine' && (
        <div className="ts-list">
          {!signedIn && (
            <div className="ts-card ts-empty">
              <strong>Sign in to see your tests</strong>
              <p>Your scores, ranks and reviews for every test you write are kept here.</p>
            </div>
          )}
          {signedIn && mine === null && <div className="ts-card ts-skeleton" />}
          {signedIn && mine !== null && myTests.map((t, i) => <MyTestRow key={t.slug} test={t} index={i} onOpen={onOpen} />)}
          {signedIn && mine !== null && !myTests.length && (
            <div className="ts-card ts-empty">
              <strong>No tests yet</strong>
              <p>Register for the next {label} mock from the Upcoming tab.</p>
            </div>
          )}
        </div>
      )}

      <section className="ts-how ph-rise" style={{ '--i': 2 } as CSSProperties} aria-labelledby="ts-how-title">
        <h2 id="ts-how-title">How it works</h2>
        <ol>
          <li><CalendarClock size={16} aria-hidden="true" /><span><b>Register</b> with one tap. It's free.</span></li>
          <li><Clock3 size={16} aria-hidden="true" /><span><b>Start any time in the start window</b>. You get the full time from when you start.</span></li>
          <li><Trophy size={16} aria-hidden="true" /><span><b>Results the same evening</b>: score, rank, subject marks and every explanation.</span></li>
          <li><FileText size={16} aria-hidden="true" /><span><b>After results</b>, the paper stays here to practise.</span></li>
        </ol>
      </section>
      </div>

      <aside className="ts-aside" aria-label="Your next test">
        {tests && <NextBox tests={tests} now={now + offset} series={series} onOpen={onOpen} />}
        {signedIn && (
          <section className="ts-card ts-aside-card">
            <strong>Get a reminder</strong>
            <p>A notification one day before and 30 minutes before each test, and when results are out.</p>
            <ReminderButton place="list" compact />
          </section>
        )}
        <section className="ts-card ts-aside-card">
          <strong>Warm up with real papers</strong>
          <p>Solve the official previous papers before the mock.</p>
          <div className="ts-aside-links">
            {SERIES.filter(x => !series || x.key === series).map(x => (
              <a key={x.key} href={`/papers/${x.key}-previous-year-question-papers`}
                onClick={() => phCapture('test_series_warmup_clicked', { series: x.key })}>
                {x.label} previous papers <ArrowRight size={15} aria-hidden="true" />
              </a>
            ))}
          </div>
        </section>
      </aside>
      </div>
    </div>
  );
}

/* The one test to act on next, with a countdown and share buttons. */
function NextBox({ tests, now, series, onOpen }: { tests: TestListItem[]; now: number; series: string; onOpen: (slug: string) => void }) {
  const spot = spotlight(tests, now, series || null);
  if (!spot || spot.kind === 'result') return null;
  const t = spot.test;
  const live = spot.kind === 'live';
  const label = live
    ? (t.me.attempt === 'in_progress' ? 'Resume test' : 'Start test')
    : t.me.registered ? 'See hall ticket' : 'Register free';
  return (
    <section className="ts-card ts-next">
      <span className="ts-next-kicker">{live ? 'LIVE NOW' : t.me.registered ? 'YOUR NEXT TEST · REGISTERED ✓' : 'NEXT TEST'}</span>
      <strong className="ts-next-title">{t.title}</strong>
      <span className="ts-next-count">
        {live ? `Till ${formatTime(t.start_closes_at)}` : formatCountdownLong(Date.parse(t.start_opens_at) - now)}
      </span>
      <p className="ts-next-when">{formatWhen(t.start_opens_at)} · {formatDuration(t.duration_minutes)}</p>
      <button type="button" className="ts-btn" onClick={() => { phCapture('test_series_next_box_clicked', { slug: t.slug, live }); onOpen(t.slug); }}>
        {label}
      </button>
      <div className="ts-share-row">
        <a className="ts-btn ts-btn-ghost ts-btn-small ts-btn-wa" href={whatsappLink(t)} target="_blank" rel="noopener noreferrer"
          onClick={() => phCapture('test_series_shared', { slug: t.slug, to: 'whatsapp', place: 'list' })}>WhatsApp</a>
        <a className="ts-btn ts-btn-ghost ts-btn-small" href={telegramLink(t)} target="_blank" rel="noopener noreferrer"
          onClick={() => phCapture('test_series_shared', { slug: t.slug, to: 'telegram', place: 'list' })}><Send size={14} aria-hidden="true" /> Telegram</a>
      </div>
    </section>
  );
}

function TestCard({ test, index, onOpen }: { test: TestListItem; index: number; onOpen: (slug: string) => void }) {
  const chip = statusChip(test);
  return (
    <button
      type="button"
      className="ts-card ts-test ph-rise"
      style={{ '--i': index + 1 } as CSSProperties}
      onClick={() => { phCapture('test_series_test_opened', { slug: test.slug, phase: test.phase }); onOpen(test.slug); }}
    >
      <div className="ts-test-head">
        {test.series && <span className="ts-series-tag">{seriesLabel(test.series)}</span>}
        <span className="ts-chip" data-tone={chip.tone}>
          {chip.tone === 'live' && <Radio size={12} aria-hidden="true" />}
          {chip.text}
        </span>
      </div>
      <strong className="ts-test-title">{test.title}</strong>
      <div className="ts-test-meta">
        <span><CalendarClock size={14} aria-hidden="true" />{formatWhen(test.start_opens_at)}</span>
        <span><Clock3 size={14} aria-hidden="true" />{formatDuration(test.duration_minutes)}</span>
        {test.question_count > 0 && <span><FileText size={14} aria-hidden="true" />{test.question_count} Qs</span>}
        <span>+{formatMarks(test.marking.correct)}{test.marking.wrong ? ` / −${formatMarks(test.marking.wrong)}` : ''}</span>
      </div>
      <ChevronRight className="ts-test-go" size={18} aria-hidden="true" />
    </button>
  );
}

function MyTestRow({ test, index, onOpen }: { test: MyTest; index: number; onOpen: (slug: string) => void }) {
  const r = test.result;
  const waiting = test.phase !== 'results';
  return (
    <button type="button" className="ts-card ts-test ph-rise" style={{ '--i': index } as CSSProperties} onClick={() => onOpen(test.slug)}>
      <div className="ts-test-head">
        {test.series && <span className="ts-series-tag">{seriesLabel(test.series)}</span>}
        {!test.ranked && <span className="ts-chip" data-tone="wait">Practice</span>}
        {test.attempt === 'in_progress' && test.phase !== 'results' && <span className="ts-chip" data-tone="live">In progress</span>}
      </div>
      <strong className="ts-test-title">{test.title}</strong>
      {r ? (
        <div className="ts-mine-score">
          <span><b>{formatMarks(r.score)}</b> marks</span>
          {r.rank != null && <span><b>#{r.rank}</b> rank</span>}
          {r.percentile != null && <span><b>{Math.round(r.percentile)}</b> percentile</span>}
        </div>
      ) : (
        <div className="ts-test-meta">
          <span><Users size={14} aria-hidden="true" />
            {waiting ? `Results ${formatWhen(test.results_at)}` : test.attempt === 'in_progress' ? 'Not submitted yet' : 'Result not available'}
          </span>
        </div>
      )}
      <ChevronRight className="ts-test-go" size={18} aria-hidden="true" />
    </button>
  );
}

function EmptyState({ tab, label }: { tab: Tab; label: string }) {
  const text: Record<Exclude<Tab, 'mine'>, { title: string; body: string }> = {
    upcoming: {
      title: `The next ${label} mock will be announced here`,
      body: 'Each test is listed with its date, timing and marking as soon as the paper is ready.',
    },
    live: { title: 'No test is open right now', body: 'When a test opens, it shows here with a Start button.' },
    results: { title: 'No results yet', body: 'After each test, results and the full paper stay here for practice.' },
  };
  const t = text[tab as Exclude<Tab, 'mine'>];
  return (
    <div className="ts-card ts-empty">
      <strong>{t.title}</strong>
      <p>{t.body}</p>
    </div>
  );
}
