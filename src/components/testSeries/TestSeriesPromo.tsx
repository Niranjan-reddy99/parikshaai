import { useEffect, useState, type CSSProperties } from 'react';
import { ArrowRight, CalendarClock, CheckCircle2, Clock3, FileText, Medal, Play, Radio, Trophy } from 'lucide-react';
import {
  cachedList, clockOffset, formatCountdownLong, formatDay, formatDuration, formatTime, formatWhen,
  seriesLabel, spotlight, SERIES, type Spotlight, type TestListItem,
} from '../../lib/testSeries';
import { phCapture } from '../../lib/posthog';
import '../../styles/play/ts-promo.css';

/* Where students meet the Test Series outside its own page:
   - NextTestCard     signed-in home: one card that turns from "Register" to "Live now" to "Result out"
   - LandingTopBar    thin strip at the top of the public home page
   - LandingMocks     "Free All-AP Mock Tests" block on the public home page
   - ExamMockCard     on an APPSC Group 1 / Group 2 paper page
   Every one of them shows only real, scheduled tests and renders nothing when there are none. */

interface Loaded { tests: TestListItem[]; offset: number }

function useTests(signedIn: boolean): Loaded | null {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  useEffect(() => {
    let cancelled = false;
    cachedList(signedIn)
      .then(res => { if (!cancelled) setLoaded({ tests: res.tests, offset: clockOffset(res.server_now) }); })
      .catch(() => { if (!cancelled) setLoaded({ tests: [], offset: 0 }); });
    return () => { cancelled = true; };
  }, [signedIn]);
  return loaded;
}

/** Server-clock "now", ticking every 30 seconds (enough for minute countdowns). */
function useNow(offset: number): number {
  const [now, setNow] = useState(() => Date.now() + offset);
  useEffect(() => {
    setNow(Date.now() + offset);
    const timer = window.setInterval(() => setNow(Date.now() + offset), 30_000);
    return () => window.clearInterval(timer);
  }, [offset]);
  return now;
}

function seriesTe(key: string): string {
  return SERIES.find(s => s.key === key)?.te ?? '';
}

function facts(t: TestListItem): string {
  return [
    t.question_count > 0 ? `${t.question_count} Qs` : null,
    formatDuration(t.duration_minutes),
    'English · తెలుగు',
  ].filter(Boolean).join(' · ');
}

// ── Signed-in home ───────────────────────────────────────────────────────────

interface CardProps {
  onOpen: (slug: string) => void;
  onAll: () => void;
  /** Only this series (the student's target exam), when it has a test; otherwise any. */
  preferSeries?: string | null;
  place: string;
}

export function NextTestCard({ onOpen, onAll, preferSeries, place }: CardProps) {
  const loaded = useTests(true);
  const now = useNow(loaded?.offset ?? 0);
  if (!loaded) return null;
  const spot: Spotlight | null = (preferSeries && spotlight(loaded.tests, now, preferSeries)) || spotlight(loaded.tests, now);
  if (!spot) return null;
  const t = spot.test;
  const open = () => { phCapture('test_series_promo_clicked', { place, kind: spot.kind, slug: t.slug }); onOpen(t.slug); };

  if (spot.kind === 'live') {
    const writing = t.me.attempt === 'in_progress';
    return (
      <section className="tsp-card tsp-card-live" aria-label="Live mock test">
        <div className="tsp-card-top">
          <span className="tsp-pill tsp-pill-live"><Radio size={12} aria-hidden="true" /> LIVE NOW</span>
          <button type="button" className="tsp-link" onClick={onAll}>All tests</button>
        </div>
        <strong className="tsp-card-title">{t.title}</strong>
        <p className="tsp-card-sub">
          {writing ? 'Your test is still running. Your answers are saved.' : `You can start till ${formatTime(t.start_closes_at)}. Full ${formatDuration(t.duration_minutes)} from your start.`}
        </p>
        <button type="button" className="tsp-btn tsp-btn-live" onClick={open}>
          <Play size={16} fill="currentColor" /> {writing ? 'Resume test' : 'Start test'}
        </button>
      </section>
    );
  }

  if (spot.kind === 'result') {
    return (
      <section className="tsp-card" aria-label="Mock test result">
        <div className="tsp-card-top">
          <span className="tsp-pill tsp-pill-done"><Trophy size={12} aria-hidden="true" /> RESULT OUT</span>
          <button type="button" className="tsp-link" onClick={onAll}>All tests</button>
        </div>
        <strong className="tsp-card-title">{t.title}</strong>
        <p className="tsp-card-sub">Your marks, rank across AP, district rank and every explanation are ready.</p>
        <button type="button" className="tsp-btn" onClick={open}><Medal size={16} /> See result + answers</button>
      </section>
    );
  }

  const registered = t.me.registered;
  return (
    <section className="tsp-card tsp-card-dark" aria-label="Next free mock test">
      <div className="tsp-card-top">
        <span className="tsp-kicker">FREE ALL-AP MOCK · ఉచిత మాక్ టెస్ట్</span>
        <button type="button" className="tsp-link tsp-link-light" onClick={onAll}>All tests</button>
      </div>
      <strong className="tsp-card-title">{t.title}</strong>
      <p className="tsp-card-sub">{formatWhen(t.start_opens_at)} · {facts(t)}</p>
      <div className="tsp-count" aria-label="Time left until the test opens">
        <span>{registered ? 'Opens in' : 'Starts in'}</span>
        <strong>{formatCountdownLong(Date.parse(t.start_opens_at) - now)}</strong>
      </div>
      <button type="button" className="tsp-btn tsp-btn-light" onClick={open}>
        {registered ? <><CheckCircle2 size={16} /> Registered · see hall ticket</> : <>Register free <ArrowRight size={16} /></>}
      </button>
    </section>
  );
}

// ── Public home page ─────────────────────────────────────────────────────────

function useLandingTests(): { list: TestListItem[]; now: number } | null {
  const loaded = useTests(false);
  const now = useNow(loaded?.offset ?? 0);
  if (!loaded) return null;
  const list = loaded.tests
    .filter(t => t.phase === 'live' || t.phase === 'upcoming')
    .sort((a, b) => (a.phase === b.phase ? a.start_opens_at.localeCompare(b.start_opens_at) : a.phase === 'live' ? -1 : 1));
  return { list, now };
}

export function LandingTopBar() {
  const data = useLandingTests();
  const t = data?.list[0];
  if (!t) return null;
  const live = t.phase === 'live';
  return (
    <a
      className="tsp-bar"
      href={`/test-series/${t.slug}`}
      onClick={() => phCapture('test_series_promo_clicked', { place: 'landing_bar', slug: t.slug, phase: t.phase })}
    >
      <span className={`tsp-pill ${live ? 'tsp-pill-live' : 'tsp-pill-free'}`}>{live ? '● LIVE NOW' : 'FREE MOCK'}</span>
      <span className="tsp-bar-text">
        {t.title} — <b>{live ? `start till ${formatTime(t.start_closes_at)}` : formatWhen(t.start_opens_at)}</b>
        <span className="tsp-bar-te"> · రిజిస్ట్రేషన్ ఉచితం</span>
      </span>
      <span className="tsp-bar-go">{live ? 'Start' : 'Register free'} <ArrowRight size={14} aria-hidden="true" /></span>
    </a>
  );
}

export function LandingMocks() {
  const data = useLandingTests();
  if (!data || !data.list.length) return null;
  const shown = data.list.slice(0, 2);
  return (
    <section className="ln-section tsp-landing" id="mock-tests" aria-labelledby="tsp-landing-title">
      <div className="ln-inner">
        <div className="tsp-landing-head">
          <div>
            <h2 id="tsp-landing-title">Free All-AP Mock Tests <span className="tsp-te">· ఉచిత మాక్ టెస్టులు</span></h2>
            <p>Same time for everyone · real exam pattern · your rank across Andhra Pradesh and in your district · every answer explained.</p>
          </div>
          <a className="tsp-ghost" href="/test-series">See full schedule <ArrowRight size={15} aria-hidden="true" /></a>
        </div>
        <div className="tsp-landing-grid">
          {shown.map((t, i) => (
            <a
              key={t.slug}
              className="tsp-mock"
              href={`/test-series/${t.slug}`}
              style={{ '--i': i } as CSSProperties}
              onClick={() => phCapture('test_series_promo_clicked', { place: 'landing_section', slug: t.slug })}
            >
              <span className={`tsp-pill ${t.phase === 'live' ? 'tsp-pill-live' : 'tsp-pill-soon'}`}>
                {t.phase === 'live' ? '● LIVE NOW' : i === 0 ? 'REGISTRATION OPEN' : 'NEXT'}
              </span>
              <strong>{t.title}</strong>
              {t.series && <small className="tsp-te">{seriesTe(t.series)} · {seriesLabel(t.series)}</small>}
              <span className="tsp-mock-meta"><CalendarClock size={14} aria-hidden="true" /> {formatDay(t.start_opens_at)}, {formatTime(t.start_opens_at)}</span>
              <span className="tsp-mock-meta"><FileText size={14} aria-hidden="true" /> {facts(t)}</span>
              <span className="tsp-mock-foot">
                <em>{t.phase === 'live' ? `Start till ${formatTime(t.start_closes_at)}` : `Starts in ${formatCountdownLong(Date.parse(t.start_opens_at) - data.now)}`}</em>
                <span className="tsp-btn tsp-btn-sm">{t.phase === 'live' ? 'Start' : 'Register free'}</span>
              </span>
            </a>
          ))}
          <div className="tsp-how">
            <strong>How it works</strong>
            <ol>
              <li>Register free with Google (30 seconds)</li>
              <li>Write the test in the start window</li>
              <li>Rank + answers the same evening</li>
              <li>Missed it? Write it later as practice</li>
            </ol>
          </div>
        </div>
      </div>
    </section>
  );
}

// ── Paper page ───────────────────────────────────────────────────────────────

export function ExamMockCard({ series, signedIn, onOpen }: { series: string; signedIn: boolean; onOpen: (slug: string) => void }) {
  const loaded = useTests(signedIn);
  const now = useNow(loaded?.offset ?? 0);
  if (!loaded) return null;
  const spot = spotlight(loaded.tests, now, series);
  if (!spot || spot.kind === 'result') return null;
  const t = spot.test;
  const live = spot.kind === 'live';
  return (
    <button
      type="button"
      className="tsp-strip"
      onClick={() => { phCapture('test_series_promo_clicked', { place: 'paper_page', slug: t.slug }); onOpen(t.slug); }}
    >
      <span className="tsp-strip-icon" aria-hidden="true">{live ? <Radio size={18} /> : <Clock3 size={18} />}</span>
      <span className="tsp-strip-copy">
        <b>{live ? 'Live now: ' : 'Free mock: '}{t.title}</b>
        <small>{live ? `Start till ${formatTime(t.start_closes_at)}` : `${formatWhen(t.start_opens_at)} · rank across AP`}</small>
      </span>
      <span className="tsp-strip-go">{live ? 'Start' : t.me.registered ? 'Registered ✓' : 'Register'} <ArrowRight size={14} aria-hidden="true" /></span>
    </button>
  );
}
